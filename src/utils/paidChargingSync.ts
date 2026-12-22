import Config from "../config";
import {
    buildChargeRecordUrl,
    createInitialPaidChargingSyncState,
    isPaidChargingEntryActive,
    mergePaidChargingPages,
    normalizePaidChargingList,
    normalizePaidChargingSyncState,
    PAID_CHARGING_MAX_PAGES,
    PaidChargingSyncState,
    PaidChargingSyncStatus,
    PaidChargingUpEntry,
    parseBilibiliChargeRecordPage,
    shouldAutoSyncPaidCharging,
} from "./paidChargingCore";

export interface PaidChargingSyncResponse {
    ok: boolean;
    skipped: boolean;
    status: PaidChargingSyncStatus;
    entries: PaidChargingUpEntry[];
    syncState: PaidChargingSyncState;
    error: string | null;
}

const REQUEST_TIMEOUT_MS = 10_000;

let inFlightSyncPromise: Promise<PaidChargingSyncResponse> | null = null;

function isSyncResponseRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown> {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer =
        controller !== null
            ? setTimeout(() => {
                  controller.abort();
              }, timeoutMs)
            : null;

    try {
        const response = await fetch(url, {
            method: "GET",
            credentials: "include",
            headers: {
                Accept: "application/json, text/plain, */*",
            },
            signal: controller ? controller.signal : undefined,
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        return await response.json();
    } finally {
        if (timer !== null) {
            clearTimeout(timer);
        }
    }
}

function countActiveEntries(entries: readonly PaidChargingUpEntry[], nowMs: number): number {
    let count = 0;
    for (let i = 0; i < entries.length; i++) {
        if (isPaidChargingEntryActive(entries[i], nowMs)) {
            count++;
        }
    }
    return count;
}

async function runPaidChargingSync(force: boolean): Promise<PaidChargingSyncResponse> {
    await Config.ready;
    const nowMs = Date.now();
    const existingEntries = normalizePaidChargingList(Config.local?.cleanerChargingPaidUpList, nowMs);
    const existingState = normalizePaidChargingSyncState(Config.local?.cleanerChargingPaidSyncState);

    if (!force) {
        const autoAllowed = Config.config?.cleanerChargingPaidAutoAllow !== false;
        if (!autoAllowed) {
            return {
                ok: true,
                skipped: true,
                status: existingState.status,
                entries: existingEntries,
                syncState: existingState,
                error: existingState.error,
            };
        }
        if (!shouldAutoSyncPaidCharging(existingState, existingEntries, nowMs)) {
            return {
                ok: true,
                skipped: true,
                status: existingState.status,
                entries: existingEntries,
                syncState: existingState,
                error: existingState.error,
            };
        }
    }

    const collectedPages: PaidChargingUpEntry[][] = [];
    let page = 1;

    try {
        while (page <= PAID_CHARGING_MAX_PAGES) {
            const payload = await fetchJsonWithTimeout(buildChargeRecordUrl(page), REQUEST_TIMEOUT_MS);
            const parsed = parseBilibiliChargeRecordPage(payload, page, nowMs);

            if (parsed.ok === false) {
                const nextStatus: PaidChargingSyncStatus =
                    parsed.reason === "not-logged-in" ? "not-logged-in" : "error";
                const errorMessage = parsed.reason === "not-logged-in" ? null : parsed.message;
                const nextState: PaidChargingSyncState = {
                    status: nextStatus,
                    lastSyncedAt: nowMs,
                    error: errorMessage,
                    totalCount: countActiveEntries(existingEntries, nowMs),
                };
                if (Config.local) {
                    Config.local.cleanerChargingPaidSyncState = nextState;
                }
                return {
                    ok: false,
                    skipped: false,
                    status: nextStatus,
                    entries: existingEntries,
                    syncState: nextState,
                    error: errorMessage,
                };
            }

            collectedPages.push(parsed.entries);
            if (!parsed.hasMore) {
                break;
            }
            page = parsed.nextPage;
        }

        const mergedEntries = mergePaidChargingPages(collectedPages, nowMs);
        const nextState: PaidChargingSyncState = {
            status: "ok",
            lastSyncedAt: nowMs,
            error: null,
            totalCount: countActiveEntries(mergedEntries, nowMs),
        };
        if (Config.local) {
            Config.local.cleanerChargingPaidUpList = mergedEntries;
            Config.local.cleanerChargingPaidSyncState = nextState;
        }
        return {
            ok: true,
            skipped: false,
            status: "ok",
            entries: mergedEntries,
            syncState: nextState,
            error: null,
        };
    } catch (err) {
        const message =
            err instanceof Error && err.name === "AbortError"
                ? "Request timed out."
                : err instanceof Error && err.message
                  ? err.message
                  : "Network request failed.";
        const nextState: PaidChargingSyncState = {
            status: "error",
            lastSyncedAt: nowMs,
            error: message,
            totalCount: countActiveEntries(existingEntries, nowMs),
        };
        if (Config.local) {
            Config.local.cleanerChargingPaidSyncState = nextState;
        }
        return {
            ok: false,
            skipped: false,
            status: "error",
            entries: existingEntries,
            syncState: nextState,
            error: message,
        };
    }
}

export function syncPaidChargingUpsBackground(force = false): Promise<PaidChargingSyncResponse> {
    if (inFlightSyncPromise) {
        if (!force) {
            return inFlightSyncPromise;
        }
        return inFlightSyncPromise.then(() => syncPaidChargingUpsBackground(true));
    }

    const promise = runPaidChargingSync(force).finally(() => {
        if (inFlightSyncPromise === promise) {
            inFlightSyncPromise = null;
        }
    });
    inFlightSyncPromise = promise;
    return promise;
}

export function requestPaidChargingSync(force = false): Promise<PaidChargingSyncResponse> {
    const nowMs = Date.now();
    const fallbackEntries = normalizePaidChargingList(Config.local?.cleanerChargingPaidUpList, nowMs);
    const fallbackState = normalizePaidChargingSyncState(
        Config.local?.cleanerChargingPaidSyncState ?? createInitialPaidChargingSyncState()
    );

    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
        return Promise.resolve({
            ok: false,
            skipped: false,
            status: "error",
            entries: fallbackEntries,
            syncState: fallbackState,
            error: "Extension messaging unavailable.",
        });
    }

    return new Promise<PaidChargingSyncResponse>((resolve) => {
        try {
            chrome.runtime.sendMessage({ message: "syncPaidChargingUps", force }, (raw: unknown) => {
                const runtimeError = chrome.runtime.lastError;
                if (runtimeError) {
                    resolve({
                        ok: false,
                        skipped: false,
                        status: "error",
                        entries: fallbackEntries,
                        syncState: fallbackState,
                        error: runtimeError.message || "Failed to contact background worker.",
                    });
                    return;
                }
                if (!isSyncResponseRecord(raw)) {
                    resolve({
                        ok: false,
                        skipped: false,
                        status: "error",
                        entries: fallbackEntries,
                        syncState: fallbackState,
                        error: "Empty sync response.",
                    });
                    return;
                }
                const entries = normalizePaidChargingList(raw.entries, Date.now());
                const syncState = normalizePaidChargingSyncState(raw.syncState);
                resolve({
                    ok: raw.ok === true,
                    skipped: raw.skipped === true,
                    status: syncState.status,
                    entries,
                    syncState,
                    error: typeof raw.error === "string" ? raw.error : syncState.error,
                });
            });
        } catch (err) {
            resolve({
                ok: false,
                skipped: false,
                status: "error",
                entries: fallbackEntries,
                syncState: fallbackState,
                error: err instanceof Error ? err.message : "Failed to send sync message.",
            });
        }
    });
}
