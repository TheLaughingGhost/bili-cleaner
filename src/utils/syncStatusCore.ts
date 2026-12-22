function assertNever(value: never): never {
    throw new Error(`Unexpected value: ${String(value)}`);
}

export type LiveSyncPhase = "idle" | "syncing" | "synced" | "offline" | "error";

export type LiveSyncSource =
    | "initial"
    | "local"
    | "remote"
    | "batch"
    | "cloud-upload"
    | "cloud-clear";

export type CloudRelationHint =
    | "none"
    | "synced"
    | "local-ahead"
    | "cloud-ahead"
    | "diverged"
    | "corrupted";

export interface LiveSyncStatusSnapshot {
    phase: LiveSyncPhase;
    pendingWrites: number;
    lastSyncedAt: string | null;
    lastSource: LiveSyncSource;
    lastError: string | null;
    online: boolean;
}

export type LiveSyncEvent =
    | { type: "write-start"; count: number }
    | {
          type: "write-success";
          count: number;
          timestamp: string;
          source: Exclude<LiveSyncSource, "initial" | "remote">;
      }
    | { type: "write-error"; count: number; error: string }
    | { type: "remote-change"; timestamp: string }
    | { type: "connectivity"; online: boolean };

export type DisplaySyncState =
    | "syncing"
    | "error"
    | "offline"
    | "diverged"
    | "cloud-update"
    | "remote-synced"
    | "synced"
    | "idle";

export type DisplaySyncTone = "ok" | "syncing" | "info" | "warn" | "err";

export interface DisplaySyncSummary {
    state: DisplaySyncState;
    tone: DisplaySyncTone;
    spinning: boolean;
    needsAttention: boolean;
    pendingWrites: number;
    lastSyncedAt: string | null;
    lastSource: LiveSyncSource;
    errorMessage: string | null;
}

function normalizeCount(count: number): number {
    if (!Number.isFinite(count) || count < 1) {
        return 1;
    }
    return Math.floor(count);
}

export function createInitialLiveSyncStatus(online = true): LiveSyncStatusSnapshot {
    return {
        phase: online ? "idle" : "offline",
        pendingWrites: 0,
        lastSyncedAt: null,
        lastSource: "initial",
        lastError: null,
        online,
    };
}

export function transitionLiveSyncStatus(
    prev: LiveSyncStatusSnapshot,
    event: LiveSyncEvent
): LiveSyncStatusSnapshot {
    switch (event.type) {
        case "write-start": {
            const delta = normalizeCount(event.count);
            return {
                ...prev,
                phase: "syncing",
                pendingWrites: prev.pendingWrites + delta,
                lastError: null,
            };
        }
        case "write-success": {
            const delta = normalizeCount(event.count);
            const remaining = Math.max(0, prev.pendingWrites - delta);
            const nextPhase: LiveSyncPhase = remaining > 0 ? "syncing" : prev.online ? "synced" : "offline";
            return {
                ...prev,
                phase: nextPhase,
                pendingWrites: remaining,
                lastSyncedAt: event.timestamp,
                lastSource: event.source,
                lastError: null,
            };
        }
        case "write-error": {
            const delta = normalizeCount(event.count);
            const remaining = Math.max(0, prev.pendingWrites - delta);
            return {
                ...prev,
                phase: remaining > 0 ? "syncing" : "error",
                pendingWrites: remaining,
                lastError: event.error || "Chrome Sync write failed",
            };
        }
        case "remote-change": {
            const nextPhase: LiveSyncPhase = prev.pendingWrites > 0 ? "syncing" : "synced";
            return {
                ...prev,
                phase: nextPhase,
                lastSyncedAt: event.timestamp,
                lastSource: "remote",
                lastError: null,
            };
        }
        case "connectivity": {
            const online = Boolean(event.online);
            if (online === prev.online) {
                return prev;
            }
            if (prev.pendingWrites > 0 || prev.phase === "error") {
                return { ...prev, online };
            }
            const nextPhase: LiveSyncPhase = online ? (prev.lastSyncedAt ? "synced" : "idle") : "offline";
            return {
                ...prev,
                online,
                phase: nextPhase,
            };
        }
        default:
            return assertNever(event);
    }
}

export function resolveDisplaySyncStatus(
    live: LiveSyncStatusSnapshot,
    cloudRelation: CloudRelationHint | null,
    cloudError: string | null
): DisplaySyncSummary {
    if (live.phase === "syncing" || live.pendingWrites > 0) {
        return {
            state: "syncing",
            tone: "syncing",
            spinning: true,
            needsAttention: false,
            pendingWrites: Math.max(1, live.pendingWrites),
            lastSyncedAt: live.lastSyncedAt,
            lastSource: live.lastSource,
            errorMessage: null,
        };
    }

    if (live.phase === "error" || cloudRelation === "corrupted") {
        return {
            state: "error",
            tone: "err",
            spinning: false,
            needsAttention: true,
            pendingWrites: 0,
            lastSyncedAt: live.lastSyncedAt,
            lastSource: live.lastSource,
            errorMessage: live.lastError ?? cloudError ?? null,
        };
    }

    if (!live.online || live.phase === "offline") {
        return {
            state: "offline",
            tone: "warn",
            spinning: false,
            needsAttention: false,
            pendingWrites: 0,
            lastSyncedAt: live.lastSyncedAt,
            lastSource: live.lastSource,
            errorMessage: null,
        };
    }

    if (cloudRelation === "diverged") {
        return {
            state: "diverged",
            tone: "warn",
            spinning: false,
            needsAttention: true,
            pendingWrites: 0,
            lastSyncedAt: live.lastSyncedAt,
            lastSource: live.lastSource,
            errorMessage: null,
        };
    }

    if (cloudRelation === "cloud-ahead") {
        return {
            state: "cloud-update",
            tone: "info",
            spinning: false,
            needsAttention: true,
            pendingWrites: 0,
            lastSyncedAt: live.lastSyncedAt,
            lastSource: live.lastSource,
            errorMessage: null,
        };
    }

    if (live.phase === "synced" && live.lastSource === "remote") {
        return {
            state: "remote-synced",
            tone: "info",
            spinning: false,
            needsAttention: false,
            pendingWrites: 0,
            lastSyncedAt: live.lastSyncedAt,
            lastSource: live.lastSource,
            errorMessage: null,
        };
    }

    if (live.phase === "synced") {
        return {
            state: "synced",
            tone: "ok",
            spinning: false,
            needsAttention: false,
            pendingWrites: 0,
            lastSyncedAt: live.lastSyncedAt,
            lastSource: live.lastSource,
            errorMessage: null,
        };
    }

    return {
        state: "idle",
        tone: "ok",
        spinning: false,
        needsAttention: false,
        pendingWrites: 0,
        lastSyncedAt: live.lastSyncedAt,
        lastSource: live.lastSource,
        errorMessage: null,
    };
}

export function formatSyncClock(isoString: string | null, includeSeconds = false): string {
    if (!isoString) {
        return "";
    }
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
        return "";
    }
    try {
        return new Intl.DateTimeFormat(undefined, {
            hour: "2-digit",
            minute: "2-digit",
            ...(includeSeconds ? { second: "2-digit" } : {}),
            hour12: false,
        }).format(date);
    } catch {
        const iso = date.toISOString();
        return includeSeconds ? iso.slice(11, 19) : iso.slice(11, 16);
    }
}
