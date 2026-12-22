import Config from "../config";
import {
    buildSettingsBackupEnvelope,
    canonicalJsonEqual,
    CHROME_SYNC_QUOTA_BYTES,
    chunkCloudBackupEnvelope,
    CLOUD_BACKUP_CHUNK_PREFIX,
    CLOUD_BACKUP_META_KEY,
    CloudBackupMeta,
    extractPortableSettings,
    getCloudChunkKey,
    isRecord,
    LOCAL_MERGE_BASE_KEY,
    MAX_CLOUD_CHUNKS,
    reassembleCloudBackup,
    SettingsBackupEnvelope,
    utf8ByteLength,
} from "./settingsBackupCore";

export interface LocalMergeBaseRecord {
    updatedAt: string;
    source: "chrome-cloud" | "json-import" | "json-export";
    cloudChecksum?: string;
    settings: Record<string, unknown>;
}

export type CloudSyncRelation = "none" | "synced" | "local-ahead" | "cloud-ahead" | "diverged" | "corrupted";

export interface CloudStorageSnapshotState {
    relation: CloudSyncRelation;
    cloudMeta: CloudBackupMeta | null;
    cloudEnvelope: SettingsBackupEnvelope | null;
    cloudError: string | null;
    localBase: LocalMergeBaseRecord | null;
    syncBytesInUse: number;
    syncQuotaBytes: number;
}

export function getExtensionVersionSafe(): string {
    try {
        if (typeof chrome !== "undefined" && chrome.runtime && typeof chrome.runtime.getManifest === "function") {
            const manifest = chrome.runtime.getManifest();
            if (manifest && typeof manifest.version === "string" && manifest.version.trim()) {
                return manifest.version.trim();
            }
        }
    } catch {
        // Ignore outside extension runtime
    }
    return "0.0.0";
}

export function readCurrentPortableSettings(options: { includeUserId?: boolean } = {}): Record<string, unknown> {
    if (!Config.config) {
        return {};
    }
    const cfg = Config.config;
    return extractPortableSettings((key) => Reflect.get(cfg, key), options);
}

export function readDefaultPortableSettings(options: { includeUserId?: boolean } = {}): Record<string, unknown> {
    const defaults = Config.syncDefaults;
    return extractPortableSettings((key) => Reflect.get(defaults, key), options);
}

function getAllSyncItems(): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
        chrome.storage.sync.get(null, (items) => {
            const error = chrome.runtime.lastError;
            if (error) {
                reject(new Error(error.message || "Failed to read Chrome Cloud storage"));
                return;
            }
            resolve(isRecord(items) ? items : {});
        });
    });
}

function setSyncItems(items: Record<string, unknown>): Promise<void> {
    return new Promise((resolve, reject) => {
        chrome.storage.sync.set(items, () => {
            const error = chrome.runtime.lastError;
            if (error) {
                reject(new Error(error.message || "Failed to write Chrome Cloud storage"));
                return;
            }
            resolve();
        });
    });
}

function removeSyncKeys(keys: string[]): Promise<void> {
    if (keys.length === 0) {
        return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
        chrome.storage.sync.remove(keys, () => {
            const error = chrome.runtime.lastError;
            if (error) {
                reject(new Error(error.message || "Failed to clean Chrome Cloud storage"));
                return;
            }
            resolve();
        });
    });
}

function estimateSyncBytes(items: Record<string, unknown>): number {
    let total = 0;
    for (const [key, value] of Object.entries(items)) {
        total += utf8ByteLength(key);
        try {
            total += utf8ByteLength(JSON.stringify(value));
        } catch {
            // Skip unserializable entries
        }
    }
    return total;
}

export async function readSyncBytesInUse(fallbackItems?: Record<string, unknown>): Promise<number> {
    try {
        if (typeof chrome !== "undefined" && chrome.storage?.sync && typeof chrome.storage.sync.getBytesInUse === "function") {
            const measured = await new Promise<number | null>((resolve) => {
                try {
                    chrome.storage.sync.getBytesInUse(null, (bytes) => {
                        if (chrome.runtime.lastError || typeof bytes !== "number" || !Number.isFinite(bytes)) {
                            resolve(null);
                            return;
                        }
                        resolve(bytes);
                    });
                } catch {
                    resolve(null);
                }
            });
            if (measured !== null) {
                return measured;
            }
        }
    } catch {
        // Fallback to manual estimation below
    }
    const items = fallbackItems ?? (await getAllSyncItems());
    return estimateSyncBytes(items);
}

export function readLocalMergeBase(): Promise<LocalMergeBaseRecord | null> {
    return new Promise((resolve) => {
        if (typeof chrome === "undefined" || !chrome.storage?.local) {
            resolve(null);
            return;
        }
        chrome.storage.local.get(LOCAL_MERGE_BASE_KEY, (items) => {
            if (chrome.runtime.lastError || !isRecord(items)) {
                resolve(null);
                return;
            }
            const raw = items[LOCAL_MERGE_BASE_KEY];
            if (!isRecord(raw) || !isRecord(raw.settings) || typeof raw.updatedAt !== "string") {
                resolve(null);
                return;
            }
            const source =
                raw.source === "chrome-cloud" || raw.source === "json-import" || raw.source === "json-export"
                    ? raw.source
                    : "chrome-cloud";
            const settings = extractPortableSettings((key) => raw.settings[key], { includeUserId: true });
            const cloudChecksum = typeof raw.cloudChecksum === "string" ? raw.cloudChecksum : undefined;
            resolve({
                updatedAt: raw.updatedAt,
                source,
                cloudChecksum,
                settings,
            });
        });
    });
}

export function saveLocalMergeBase(record: LocalMergeBaseRecord): Promise<void> {
    return new Promise((resolve) => {
        if (typeof chrome === "undefined" || !chrome.storage?.local) {
            resolve();
            return;
        }
        chrome.storage.local.set({ [LOCAL_MERGE_BASE_KEY]: record }, () => {
            resolve();
        });
    });
}

function areSettingsEqualOnKeys(
    left: Record<string, unknown>,
    right: Record<string, unknown>,
    keys: readonly string[]
): boolean {
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (!canonicalJsonEqual(left[key], right[key])) {
            return false;
        }
    }
    return true;
}

export async function inspectCloudStorageState(): Promise<CloudStorageSnapshotState> {
    const [syncItems, localBase] = await Promise.all([getAllSyncItems(), readLocalMergeBase()]);
    const syncBytesInUse = await readSyncBytesInUse(syncItems);
    const reassembled = reassembleCloudBackup(syncItems);

    if (reassembled.ok === false) {
        return {
            relation: reassembled.empty ? "none" : "corrupted",
            cloudMeta: null,
            cloudEnvelope: null,
            cloudError: reassembled.empty ? null : reassembled.error,
            localBase,
            syncBytesInUse,
            syncQuotaBytes: CHROME_SYNC_QUOTA_BYTES,
        };
    }

    const cloudSettings = reassembled.envelope.settings;
    const includeUserId = reassembled.envelope.includesUserId;
    const localSettings = readCurrentPortableSettings({ includeUserId });
    const compareKeys = Object.keys(cloudSettings);

    if (areSettingsEqualOnKeys(localSettings, cloudSettings, compareKeys)) {
        return {
            relation: "synced",
            cloudMeta: reassembled.meta,
            cloudEnvelope: reassembled.envelope,
            cloudError: null,
            localBase,
            syncBytesInUse,
            syncQuotaBytes: CHROME_SYNC_QUOTA_BYTES,
        };
    }

    let relation: CloudSyncRelation = "diverged";
    if (localBase) {
        const baseSettings = localBase.settings;
        const localMatchesBase = areSettingsEqualOnKeys(localSettings, baseSettings, compareKeys);
        const cloudMatchesBase =
            localBase.cloudChecksum === reassembled.meta.checksum ||
            areSettingsEqualOnKeys(cloudSettings, baseSettings, compareKeys);
        if (cloudMatchesBase && !localMatchesBase) {
            relation = "local-ahead";
        } else if (localMatchesBase && !cloudMatchesBase) {
            relation = "cloud-ahead";
        } else {
            relation = "diverged";
        }
    }

    return {
        relation,
        cloudMeta: reassembled.meta,
        cloudEnvelope: reassembled.envelope,
        cloudError: null,
        localBase,
        syncBytesInUse,
        syncQuotaBytes: CHROME_SYNC_QUOTA_BYTES,
    };
}

export async function uploadSettingsToCloud(params: {
    settings: Record<string, unknown>;
    includeUserId: boolean;
}): Promise<{ ok: true; meta: CloudBackupMeta } | { ok: false; error: string }> {
    const envelope = buildSettingsBackupEnvelope({
        settings: params.settings,
        extensionVersion: getExtensionVersionSafe(),
        source: "chrome-cloud",
        includesUserId: params.includeUserId,
    });

    const chunked = chunkCloudBackupEnvelope(envelope);
    if (chunked.ok === false) {
        return { ok: false, error: chunked.error };
    }

    const existingItems = await getAllSyncItems();
    const staleKeys: string[] = [];
    for (const key of Object.keys(existingItems)) {
        if (!key.startsWith(CLOUD_BACKUP_CHUNK_PREFIX)) {
            continue;
        }
        const suffix = key.slice(CLOUD_BACKUP_CHUNK_PREFIX.length);
        const index = Number(suffix);
        if (!Number.isInteger(index) || index < 0 || index >= chunked.meta.chunkCount) {
            staleKeys.push(key);
        }
    }

    Config.reportExternalSyncEvent({ type: "write-start", count: 1 });
    try {
        await setSyncItems(chunked.storageEntries);
        if (staleKeys.length > 0) {
            await removeSyncKeys(staleKeys);
        }
    } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to upload snapshot to Chrome Cloud.";
        Config.reportExternalSyncEvent({ type: "write-error", count: 1, error: message });
        return {
            ok: false,
            error: message,
        };
    }

    await saveLocalMergeBase({
        updatedAt: chunked.meta.updatedAt,
        source: "chrome-cloud",
        cloudChecksum: chunked.meta.checksum,
        settings: envelope.settings,
    });

    Config.reportExternalSyncEvent({
        type: "write-success",
        count: 1,
        timestamp: chunked.meta.updatedAt,
        source: "cloud-upload",
    });

    return { ok: true, meta: chunked.meta };
}

export async function clearCloudBackupSnapshot(): Promise<{ ok: true } | { ok: false; error: string }> {
    Config.reportExternalSyncEvent({ type: "write-start", count: 1 });
    try {
        const existingItems = await getAllSyncItems();
        const keysToRemove: string[] = [];
        if (CLOUD_BACKUP_META_KEY in existingItems) {
            keysToRemove.push(CLOUD_BACKUP_META_KEY);
        }
        for (const key of Object.keys(existingItems)) {
            if (key.startsWith(CLOUD_BACKUP_CHUNK_PREFIX)) {
                keysToRemove.push(key);
            }
        }
        for (let i = 0; i < MAX_CLOUD_CHUNKS; i++) {
            const candidate = getCloudChunkKey(i);
            if (!keysToRemove.includes(candidate) && candidate in existingItems) {
                keysToRemove.push(candidate);
            }
        }
        await removeSyncKeys(keysToRemove);
        Config.reportExternalSyncEvent({
            type: "write-success",
            count: 1,
            timestamp: new Date().toISOString(),
            source: "cloud-clear",
        });
        return { ok: true };
    } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to clear Chrome Cloud snapshot.";
        Config.reportExternalSyncEvent({ type: "write-error", count: 1, error: message });
        return {
            ok: false,
            error: message,
        };
    }
}
