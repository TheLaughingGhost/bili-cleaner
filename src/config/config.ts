import { isFirefox } from "../utils/";
import { SERVER_ROUTER_STORAGE_KEY } from "./serverConfig";
import { logLocalStorageError } from "../utils/storage";
import { isCloudBackupStorageKey, LOCAL_MERGE_BASE_KEY } from "../utils/settingsBackupCore";
import {
    createInitialLiveSyncStatus,
    LiveSyncEvent,
    LiveSyncStatusSnapshot,
    transitionLiveSyncStatus,
} from "../utils/syncStatusCore";

export interface SyncStorage {
    invidiousInstances: string[];
}

export interface LocalStorage {
    navigationApiAvailable: boolean;
}

interface StorageObjects<T, U> {
    sync: T;
    local: U;
}

export type StorageChangesObject = { [key: string]: chrome.storage.StorageChange };

export type Keybind = {
    key: string | null;
    code?: string | null;
    ctrl?: boolean | null;
    alt?: boolean | null;
    shift?: boolean | null;
};

export class ProtoConfig<T extends SyncStorage, U extends LocalStorage> {
    configLocalListeners: Array<(changes: StorageChangesObject) => unknown> = [];
    configSyncListeners: Array<(changes: StorageChangesObject) => unknown> = [];
    syncStatusListeners: Array<(status: LiveSyncStatusSnapshot) => unknown> = [];
    syncDefaults: T;
    localDefaults: U;
    cachedSyncConfig: T | null = null;
    cachedLocalStorage: U | null = null;
    config: T | null = null;
    local: U | null = null;
    readonly ready: Promise<void>;
    inDeArrow = false;
    private pendingSync = new Map<string, { value: unknown }>();
    private nextToUpdate = new Map<string, { value: unknown }>();
    private recentLocalWriteExpiry = new Map<string, number>();
    private liveSyncStatus: LiveSyncStatusSnapshot = createInitialLiveSyncStatus(
        typeof navigator !== "undefined" && typeof navigator.onLine === "boolean" ? navigator.onLine : true
    );

    constructor(
        syncDefaults: T,
        localDefaults: U,
        migrateOldSyncFormats: (config: T, initialSyncKeys: ReadonlySet<string>) => void,
        inDeArrow = false
    ) {
        this.syncDefaults = syncDefaults;
        this.localDefaults = localDefaults;
        this.inDeArrow = inDeArrow;

        this.ready = this.setupConfig(migrateOldSyncFormats).then((result) => {
            this.config = result?.sync;
            this.local = result?.local;
        });
    }

    getLiveSyncStatus(): LiveSyncStatusSnapshot {
        return this.liveSyncStatus;
    }

    reportExternalSyncEvent(event: LiveSyncEvent): void {
        this.emitSyncEvent(event);
    }

    private emitSyncEvent(event: LiveSyncEvent): void {
        const next = transitionLiveSyncStatus(this.liveSyncStatus, event);
        if (next === this.liveSyncStatus) {
            return;
        }
        this.liveSyncStatus = next;
        for (let i = 0; i < this.syncStatusListeners.length; i++) {
            try {
                this.syncStatusListeners[i](next);
            } catch (err) {
                console.warn("[BSB] syncStatusListener error", err);
            }
        }
    }

    private markLocalWriteKeys(keys: Iterable<string>): void {
        const now = Date.now();
        const expiry = now + 2500;
        for (const [k, exp] of this.recentLocalWriteExpiry) {
            if (exp < now) {
                this.recentLocalWriteExpiry.delete(k);
            }
        }
        for (const key of keys) {
            this.recentLocalWriteExpiry.set(key, expiry);
        }
    }

    private isRecentLocalWrite(key: string): boolean {
        const exp = this.recentLocalWriteExpiry.get(key);
        if (exp === undefined) {
            return false;
        }
        if (exp < Date.now()) {
            this.recentLocalWriteExpiry.delete(key);
            return false;
        }
        return true;
    }

    configProxy(): StorageObjects<T, U> {
        const pendingSync = this.pendingSync;
        const nextToUpdate = this.nextToUpdate;
        const writeSync = (items: Map<string, { value: unknown }>) => {
            const values = Object.fromEntries([...items].map(([key, entry]) => [key, this.serializeSyncValue(key, entry.value)]));
            this.markLocalWriteKeys(items.keys());
            this.emitSyncEvent({ type: "write-start", count: 1 });
            chrome.storage.sync.set(values, () => {
                const error = chrome.runtime.lastError;
                this.markLocalWriteKeys(items.keys());
                for (const [key, entry] of items) {
                    if (pendingSync.get(key) === entry) {
                        pendingSync.delete(key);
                    }
                }
                if (error) {
                    console.error("Could not save settings:", error.message);
                    this.emitSyncEvent({
                        type: "write-error",
                        count: 1,
                        error: error.message || "Could not save settings to Chrome Sync",
                    });
                } else {
                    this.emitSyncEvent({
                        type: "write-success",
                        count: 1,
                        timestamp: new Date().toISOString(),
                        source: "local",
                    });
                }
            });
        };
        chrome.storage.onChanged.addListener((changes: { [key: string]: chrome.storage.StorageChange }, areaName) => {
            if (areaName === "sync") {
                const currentChanges: StorageChangesObject = {};
                let hasRemoteChange = false;
                for (const key in changes) {
                    if (isCloudBackupStorageKey(key)) {
                        continue;
                    }
                    const pending = pendingSync.get(key);
                    const newValue = this.normalizeSyncValue(key, changes[key].newValue);
                    // An older write may finish while a newer local edit is queued or in flight.
                    if (pending && JSON.stringify(pending.value) !== JSON.stringify(newValue)) {
                        continue;
                    }
                    if (!pending && !this.isRecentLocalWrite(key)) {
                        hasRemoteChange = true;
                    }
                    this.cachedSyncConfig![key] = newValue;
                    currentChanges[key] = { ...changes[key], newValue };
                }

                if (hasRemoteChange) {
                    this.emitSyncEvent({
                        type: "remote-change",
                        timestamp: new Date().toISOString(),
                    });
                }

                if (Object.keys(currentChanges).length) {
                    for (const callback of this.configSyncListeners) {
                        callback(currentChanges);
                    }
                }
            } else if (areaName === "local") {
                for (const key in changes) {
                    // skip bsb_cache and internal metadata keys
                    if (key.startsWith("bsb_cache") || key === SERVER_ROUTER_STORAGE_KEY || key === LOCAL_MERGE_BASE_KEY) {
                        continue;
                    }
                    this.cachedLocalStorage![key] = changes[key].newValue;
                }

                for (const callback of this.configLocalListeners) {
                    callback(changes);
                }
            }
        });

        let lastSet = 0;
        let activeTimeout: NodeJS.Timeout | null = null;

        const self = this;
        const syncHandler: ProxyHandler<SyncStorage> = {
            set<K extends keyof SyncStorage>(obj: SyncStorage, prop: K, value: SyncStorage[K]) {
                value = self.normalizeSyncValue(prop, value) as SyncStorage[K];
                self.cachedSyncConfig![prop] = value;
                const entry = { value };
                pendingSync.set(prop, entry);

                if (Date.now() - lastSet < 100) {
                    nextToUpdate.set(prop, entry);
                    if (!activeTimeout) {
                        const delayUpdate = () => {
                            const items = new Map(nextToUpdate);
                            nextToUpdate.clear();
                            if (items.size) {
                                writeSync(items);
                            }

                            activeTimeout = null;
                        };

                        activeTimeout = setTimeout(delayUpdate, 20);
                    }

                    return true;
                }

                nextToUpdate.delete(prop);
                writeSync(new Map([[prop, entry]]));

                lastSet = Date.now();

                return true;
            },

            get<K extends keyof SyncStorage>(obj: SyncStorage, prop: K): SyncStorage[K] {
                const data = self.cachedSyncConfig![prop];

                return obj[prop] || data;
            },

            deleteProperty(obj: SyncStorage, prop: keyof SyncStorage) {
                const key = String(prop);
                nextToUpdate.delete(key);
                pendingSync.delete(key);
                self.markLocalWriteKeys([key]);
                self.emitSyncEvent({ type: "write-start", count: 1 });
                chrome.storage.sync.remove(key, () => {
                    const error = chrome.runtime.lastError;
                    self.markLocalWriteKeys([key]);
                    if (error) {
                        console.error("Could not remove setting:", error.message);
                        self.emitSyncEvent({
                            type: "write-error",
                            count: 1,
                            error: error.message || "Could not remove setting from Chrome Sync",
                        });
                    } else {
                        self.emitSyncEvent({
                            type: "write-success",
                            count: 1,
                            timestamp: new Date().toISOString(),
                            source: "local",
                        });
                    }
                });

                return true;
            },
        };

        const localHandler: ProxyHandler<LocalStorage> = {
            set<K extends keyof LocalStorage>(obj: LocalStorage, prop: K, value: LocalStorage[K]) {
                self.cachedLocalStorage![prop] = value;

                self.writeLocal(prop, value, ["unsubmittedSegments", "customSkipSound"].includes(prop));

                return true;
            },

            get<K extends keyof LocalStorage>(obj: LocalStorage, prop: K): LocalStorage[K] {
                const data = self.cachedLocalStorage![prop];

                return obj[prop] || data;
            },

            deleteProperty(obj: LocalStorage, prop: keyof LocalStorage) {
                chrome.storage.local.remove(<string>prop, () => {
                    const error = chrome.runtime.lastError;
                    if (error) {
                        logLocalStorageError("remove", prop, error);
                    }
                });

                return true;
            },
        };

        return {
            sync: new Proxy<T>({ handler: syncHandler } as unknown as T, syncHandler),
            local: new Proxy<U>({ handler: localHandler } as unknown as U, localHandler),
        };
    }

    forceSyncUpdate(prop: string): void {
        this.config![prop] = this.cachedSyncConfig![prop];
    }

    /**
     * Atomically apply multiple sync-storage settings in a single chrome.storage.sync.set()
     * call, returning a Promise that resolves after Chrome commits or rejects on quota errors.
     */
    applySyncBatch(patch: Record<string, unknown>): Promise<void> {
        const entries = Object.entries(patch);
        if (entries.length === 0) {
            return Promise.resolve();
        }
        const pendingItems = new Map<string, { value: unknown }>();
        const serialized: Record<string, unknown> = {};
        const previousValues = new Map<string, unknown>();

        for (let i = 0; i < entries.length; i++) {
            const [key, rawValue] = entries[i];
            const normalized = this.normalizeSyncValue(key, rawValue);
            if (this.cachedSyncConfig) {
                previousValues.set(key, Reflect.get(this.cachedSyncConfig, key));
                Reflect.set(this.cachedSyncConfig, key, normalized);
            }
            const pendingEntry = { value: normalized };
            this.nextToUpdate.delete(key);
            this.pendingSync.set(key, pendingEntry);
            pendingItems.set(key, pendingEntry);
            serialized[key] = this.serializeSyncValue(key, normalized);
        }

        this.markLocalWriteKeys(pendingItems.keys());
        this.emitSyncEvent({ type: "write-start", count: 1 });

        return new Promise<void>((resolve, reject) => {
            chrome.storage.sync.set(serialized, () => {
                const error = chrome.runtime.lastError;
                this.markLocalWriteKeys(pendingItems.keys());
                for (const [key, entry] of pendingItems) {
                    if (this.pendingSync.get(key) === entry) {
                        this.pendingSync.delete(key);
                    }
                }
                if (error) {
                    // Roll back in-memory cache if chrome.storage.sync rejected the batch write.
                    if (this.cachedSyncConfig) {
                        for (const [key, prev] of previousValues) {
                            Reflect.set(this.cachedSyncConfig, key, prev);
                        }
                    }
                    const message = error.message || "Failed to save settings to chrome.storage.sync";
                    this.emitSyncEvent({
                        type: "write-error",
                        count: 1,
                        error: message,
                    });
                    reject(new Error(message));
                    return;
                }
                this.emitSyncEvent({
                    type: "write-success",
                    count: 1,
                    timestamp: new Date().toISOString(),
                    source: "batch",
                });
                resolve();
            });
        });
    }

    protected normalizeSyncValue(_key: string, value: unknown): unknown {
        return value;
    }

    protected serializeSyncValue(_key: string, value: unknown): unknown {
        return value;
    }

    syncStorageValues(values: Partial<T>): Record<string, unknown> {
        return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, this.serializeSyncValue(key, value)]));
    }

    forceLocalUpdate(prop: string): void {
        const value = this.cachedLocalStorage![prop];
        // These records are best-effort bookkeeping and should not interrupt browsing.
        this.writeLocal(prop, value, prop !== "navigationApiAvailable" && prop !== "downvotedSegments");
    }

    private writeLocal(prop: string, value: unknown, notify: boolean): void {
        chrome.storage.local.set({ [prop]: value }, () => {
            const error = chrome.runtime.lastError;
            if (!error) {
                return;
            }

            logLocalStorageError("set", prop, error);
            if (notify) {
                alert(`${chrome.i18n.getMessage("storageWriteFailed")}\n\n${error.message}`);
            }
        });
    }

    async fetchConfig(): Promise<void> {
        await Promise.all([
            new Promise<void>((resolve) => {
                chrome.storage.sync.get(null, (items) => {
                    this.cachedSyncConfig = <T>(<unknown>items);

                    if (this.cachedSyncConfig === undefined) {
                        this.cachedSyncConfig = {} as T;

                        if (this.inDeArrow || window.location.href.includes("options.html")) {
                            alert(
                                `${chrome.i18n.getMessage("syncDisabledWarning")}${
                                    this.inDeArrow ? `\n\n${chrome.i18n.getMessage("syncDisabledWarningDeArrow")}` : ``
                                }${
                                    isFirefox() ? `\n\n${chrome.i18n.getMessage("syncDisabledFirefoxSuggestions")}` : ``
                                }`
                            );
                        }
                    } else {
                        for (const key of Object.keys(this.cachedSyncConfig)) {
                            if (isCloudBackupStorageKey(key)) {
                                Reflect.deleteProperty(this.cachedSyncConfig, key);
                            }
                        }
                    }

                    resolve();
                });
            }),
            new Promise<void>((resolve) => {
                chrome.storage.local.get(null, (items) => {
                    const error = chrome.runtime.lastError;
                    if (error) {
                        logLocalStorageError("get", "*", error);
                    }
                    this.cachedLocalStorage = <U>(<unknown>(items ?? {}));
                    resolve();
                });
            }),
        ]);
    }

    async setupConfig(
        migrateOldSyncFormats: (config: T, initialSyncKeys: ReadonlySet<string>) => void
    ): Promise<StorageObjects<T, U>> {
        if (typeof chrome === "undefined") return null as unknown as StorageObjects<T, U>;

        await this.fetchConfig();
        const initialSyncKeys = new Set(Object.keys(this.cachedSyncConfig ?? {}));
        this.addDefaults();
        const result = this.configProxy();
        for (const key of Object.keys(this.cachedSyncConfig!)) {
            const stored = this.cachedSyncConfig![key];
            const normalized = this.normalizeSyncValue(key, stored);
            if (normalized === stored) continue;
            this.cachedSyncConfig![key] = normalized;
            if (initialSyncKeys.has(key) && JSON.stringify(this.serializeSyncValue(key, normalized)) !== JSON.stringify(stored)) {
                result.sync[key] = normalized;
            }
        }
        migrateOldSyncFormats(result.sync, initialSyncKeys);

        return result;
    }

    // Add defaults
    addDefaults() {
        for (const key in this.syncDefaults) {
            if (!Object.prototype.hasOwnProperty.call(this.cachedSyncConfig, key)) {
                this.cachedSyncConfig![key] = this.syncDefaults[key];
            }
        }

        for (const key in this.localDefaults) {
            if (!Object.prototype.hasOwnProperty.call(this.cachedLocalStorage, key)) {
                this.cachedLocalStorage![key] = this.localDefaults[key];
            }
        }
    }

    isReady(): boolean {
        return this.config !== null;
    }
}

export function keybindEquals(first: Keybind, second: Keybind): boolean {
    if (
        first == null ||
        second == null ||
        Boolean(first.alt) != Boolean(second.alt) ||
        Boolean(first.ctrl) != Boolean(second.ctrl) ||
        Boolean(first.shift) != Boolean(second.shift) ||
        (first.key == null && first.code == null) ||
        (second.key == null && second.code == null)
    )
        return false;
    if (first.code != null && second.code != null) return first.code === second.code;
    if (first.key != null && second.key != null) return first.key.toUpperCase() === second.key.toUpperCase();
    return false;
}

export function formatKey(key: string): string {
    if (key == null) return "";
    else if (key == " ") return "Space";
    else if (key.length == 1) return key.toUpperCase();
    else return key;
}

export function keybindToString(keybind: Keybind): string {
    if (keybind == null || keybind.key == null) return "";

    let ret = "";
    if (keybind.ctrl) ret += "Ctrl + ";
    if (keybind.alt) ret += "Alt + ";
    if (keybind.shift) ret += "Shift + ";

    return (ret += formatKey(keybind.key));
}
