export interface PaidChargingUpEntry {
    id: string;
    name: string;
    expiresAt: number;
    tierName?: string;
    autoRenew?: boolean;
    detectedAt?: number;
}

export type PaidChargingSyncStatus = "idle" | "ok" | "not-logged-in" | "error";

export interface PaidChargingSyncState {
    status: PaidChargingSyncStatus;
    lastSyncedAt: number | null;
    error: string | null;
    totalCount: number;
}

export type ParsedUpowerPageResult =
    | {
          ok: true;
          entries: PaidChargingUpEntry[];
          hasMore: boolean;
          nextPage: number;
          totalNum: number;
      }
    | {
          ok: false;
          reason: "not-logged-in" | "api-error" | "invalid-payload";
          code?: number;
          message: string;
      };

export const PAID_CHARGING_API_BASE =
    "https://api.live.bilibili.com/xlive/revenue/v1/guard/getChargeRecord";
export const PAID_CHARGING_AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;
export const PAID_CHARGING_MAX_PAGES = 20;

const MAX_PAID_ID_LENGTH = 32;
const MAX_PAID_NAME_LENGTH = 100;
const MAX_PAID_TIER_LENGTH = 60;
const MILLISECONDS_THRESHOLD = 1_000_000_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readStringField(record: Record<string, unknown>, keys: readonly string[]): string {
    for (let i = 0; i < keys.length; i++) {
        const raw = record[keys[i]];
        if (typeof raw === "string") {
            const trimmed = raw.trim();
            if (trimmed) {
                return trimmed;
            }
        }
    }
    return "";
}

function readIdField(record: Record<string, unknown>, keys: readonly string[]): string {
    for (let i = 0; i < keys.length; i++) {
        const raw = record[keys[i]];
        if (typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0) {
            return String(raw).slice(0, MAX_PAID_ID_LENGTH);
        }
        if (typeof raw === "string") {
            const trimmed = raw.trim();
            if (/^[1-9]\d*$/.test(trimmed)) {
                return trimmed.slice(0, MAX_PAID_ID_LENGTH);
            }
        }
    }
    return "";
}

function readFiniteNumber(value: unknown): number | null {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (!trimmed) {
            return null;
        }
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }
    return null;
}

export function normalizeEpochMs(raw: unknown): number | null {
    const num = readFiniteNumber(raw);
    if (num === null || num <= 0) {
        return null;
    }
    if (num < MILLISECONDS_THRESHOLD) {
        return Math.round(num * 1000);
    }
    return Math.round(num);
}

export function createInitialPaidChargingSyncState(): PaidChargingSyncState {
    return {
        status: "idle",
        lastSyncedAt: null,
        error: null,
        totalCount: 0,
    };
}

export function normalizePaidChargingSyncState(raw: unknown): PaidChargingSyncState {
    if (!isRecord(raw)) {
        return createInitialPaidChargingSyncState();
    }
    const rawStatus = raw.status;
    let status: PaidChargingSyncStatus = "idle";
    if (
        rawStatus === "idle" ||
        rawStatus === "ok" ||
        rawStatus === "not-logged-in" ||
        rawStatus === "error"
    ) {
        status = rawStatus;
    }
    const lastSyncedAt = normalizeEpochMs(raw.lastSyncedAt);
    const error = typeof raw.error === "string" && raw.error.trim() ? raw.error.trim().slice(0, 240) : null;
    const rawTotal = readFiniteNumber(raw.totalCount);
    const totalCount = rawTotal !== null && rawTotal >= 0 ? Math.floor(rawTotal) : 0;
    return {
        status,
        lastSyncedAt,
        error,
        totalCount,
    };
}

export function isPaidChargingEntryActive(
    entry: PaidChargingUpEntry | null | undefined,
    nowMs = Date.now()
): boolean {
    if (!entry) {
        return false;
    }
    return Number.isFinite(entry.expiresAt) && entry.expiresAt > nowMs;
}

function mergeTwoPaidEntries(existing: PaidChargingUpEntry, incoming: PaidChargingUpEntry): PaidChargingUpEntry {
    const pickIncoming = incoming.expiresAt >= existing.expiresAt;
    const primary = pickIncoming ? incoming : existing;
    const secondary = pickIncoming ? existing : incoming;
    const merged: PaidChargingUpEntry = {
        id: primary.id || secondary.id,
        name:
            primary.name && primary.name !== `UID ${primary.id}`
                ? primary.name
                : secondary.name || primary.name || `UID ${primary.id || secondary.id}`,
        expiresAt: Math.max(existing.expiresAt, incoming.expiresAt),
    };
    const tierName = primary.tierName || secondary.tierName;
    if (tierName) {
        merged.tierName = tierName;
    }
    if (existing.autoRenew === true || incoming.autoRenew === true) {
        merged.autoRenew = true;
    }
    const detectedCandidates = [existing.detectedAt, incoming.detectedAt].filter(
        (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
    );
    if (detectedCandidates.length > 0) {
        merged.detectedAt = Math.max(...detectedCandidates);
    }
    return merged;
}

export function normalizePaidChargingList(raw: unknown, nowMs = Date.now()): PaidChargingUpEntry[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const byKey = new Map<string, PaidChargingUpEntry>();
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!isRecord(item)) {
            continue;
        }
        const id = typeof item.id === "string" ? item.id.trim().slice(0, MAX_PAID_ID_LENGTH) : readIdField(item, ["id"]);
        const name = typeof item.name === "string" ? item.name.trim().slice(0, MAX_PAID_NAME_LENGTH) : "";
        const expiresAt = normalizeEpochMs(item.expiresAt);
        if ((!id && !name) || expiresAt === null) {
            continue;
        }
        const entry: PaidChargingUpEntry = {
            id,
            name: name || `UID ${id}`,
            expiresAt,
        };
        if (typeof item.tierName === "string" && item.tierName.trim()) {
            entry.tierName = item.tierName.trim().slice(0, MAX_PAID_TIER_LENGTH);
        }
        if (item.autoRenew === true) {
            entry.autoRenew = true;
        }
        const detectedAt = normalizeEpochMs(item.detectedAt);
        if (detectedAt !== null) {
            entry.detectedAt = detectedAt;
        }
        const key = id ? `id:${id}` : `name:${entry.name.toLowerCase()}`;
        const prev = byKey.get(key);
        if (prev) {
            byKey.set(key, mergeTwoPaidEntries(prev, entry));
        } else {
            byKey.set(key, entry);
        }
    }

    const entries = Array.from(byKey.values());
    entries.sort((a, b) => {
        const aActive = a.expiresAt > nowMs;
        const bActive = b.expiresAt > nowMs;
        if (aActive !== bActive) {
            return aActive ? -1 : 1;
        }
        if (aActive) {
            if (a.expiresAt !== b.expiresAt) {
                return a.expiresAt - b.expiresAt;
            }
        } else {
            if (a.expiresAt !== b.expiresAt) {
                return b.expiresAt - a.expiresAt;
            }
        }
        return a.name.localeCompare(b.name);
    });
    return entries;
}

export function partitionPaidChargingEntries(
    entries: readonly PaidChargingUpEntry[],
    nowMs = Date.now()
): { active: PaidChargingUpEntry[]; expired: PaidChargingUpEntry[] } {
    const normalized = normalizePaidChargingList(entries, nowMs);
    const active: PaidChargingUpEntry[] = [];
    const expired: PaidChargingUpEntry[] = [];
    for (let i = 0; i < normalized.length; i++) {
        const entry = normalized[i];
        if (isPaidChargingEntryActive(entry, nowMs)) {
            active.push(entry);
        } else {
            expired.push(entry);
        }
    }
    return { active, expired };
}

function isRenewObjectActive(raw: unknown): boolean {
    if (!isRecord(raw)) {
        return false;
    }
    const status = readFiniteNumber(raw.status);
    if (status !== null) {
        return status === 1;
    }
    const nextExec = normalizeEpochMs(raw.next_execute_time);
    return nextExec !== null;
}

function parseSingleChargeRecordRow(row: unknown, nowMs: number): PaidChargingUpEntry | null {
    if (!isRecord(row)) {
        return null;
    }
    const id = readIdField(row, ["up_uid", "up_mid", "mid", "ruid", "uid"]);
    const name = readStringField(row, ["user_name", "uname", "nickname", "up_name"]).slice(0, MAX_PAID_NAME_LENGTH);
    if (!id && !name) {
        return null;
    }

    let bestExpireMs: number | null = null;
    let bestTierName = "";
    let bestPrivilege = -1;
    let hasAutoRenew = false;

    const rawItems = row.item;
    if (Array.isArray(rawItems)) {
        for (let i = 0; i < rawItems.length; i++) {
            const tier = rawItems[i];
            if (!isRecord(tier)) {
                continue;
            }
            const tierExpireMs = normalizeEpochMs(tier.expire_time ?? tier.expire_at);
            const privilege = readFiniteNumber(tier.privilege_type) ?? 0;
            const tierName = readStringField(tier, ["name", "tier_name"]).slice(0, MAX_PAID_TIER_LENGTH);

            if (isRenewObjectActive(tier.renew)) {
                hasAutoRenew = true;
            }
            if (Array.isArray(tier.renew_list)) {
                for (let j = 0; j < tier.renew_list.length; j++) {
                    if (isRenewObjectActive(tier.renew_list[j])) {
                        hasAutoRenew = true;
                    }
                }
            }

            if (tierExpireMs !== null) {
                if (
                    bestExpireMs === null ||
                    tierExpireMs > bestExpireMs ||
                    (tierExpireMs === bestExpireMs && privilege > bestPrivilege)
                ) {
                    bestExpireMs = tierExpireMs;
                    bestPrivilege = privilege;
                    bestTierName = tierName;
                }
            }
        }
    }

    if (bestExpireMs === null) {
        bestExpireMs = normalizeEpochMs(row.expire_time ?? row.expire_at);
        if (!bestTierName) {
            bestTierName = readStringField(row, ["tier_name", "name"]).slice(0, MAX_PAID_TIER_LENGTH);
        }
        if (isRenewObjectActive(row.renew)) {
            hasAutoRenew = true;
        }
    }

    if (bestExpireMs === null) {
        return null;
    }

    const entry: PaidChargingUpEntry = {
        id,
        name: name || `UID ${id}`,
        expiresAt: bestExpireMs,
        detectedAt: nowMs,
    };
    if (bestTierName) {
        entry.tierName = bestTierName;
    }
    if (hasAutoRenew) {
        entry.autoRenew = true;
    }
    return entry;
}

export function parseBilibiliChargeRecordPage(
    payload: unknown,
    currentPage: number,
    nowMs = Date.now()
): ParsedUpowerPageResult {
    if (!isRecord(payload)) {
        return {
            ok: false,
            reason: "invalid-payload",
            message: "Response is not a JSON object.",
        };
    }

    const code = readFiniteNumber(payload.code);
    if (code === null) {
        return {
            ok: false,
            reason: "invalid-payload",
            message: "Missing response code.",
        };
    }

    const apiMessage = readStringField(payload, ["message", "msg"]);

    if (code === -101) {
        return {
            ok: false,
            reason: "not-logged-in",
            code,
            message: apiMessage || "Not signed in to Bilibili.",
        };
    }

    if (code !== 0) {
        return {
            ok: false,
            reason: "api-error",
            code,
            message: apiMessage || `Bilibili API returned code ${code}.`,
        };
    }

    const data = payload.data;
    if (!isRecord(data)) {
        return {
            ok: false,
            reason: "invalid-payload",
            code,
            message: "Missing data payload.",
        };
    }

    const rawList = data.list;
    const entries: PaidChargingUpEntry[] = [];
    if (Array.isArray(rawList)) {
        for (let i = 0; i < rawList.length; i++) {
            const parsed = parseSingleChargeRecordRow(rawList[i], nowMs);
            if (parsed) {
                entries.push(parsed);
            }
        }
    } else if (rawList !== null && rawList !== undefined) {
        return {
            ok: false,
            reason: "invalid-payload",
            code,
            message: "Unexpected list type.",
        };
    }

    const isMoreNum = readFiniteNumber(data.is_more);
    const totalPage = readFiniteNumber(data.total_page) ?? currentPage;
    const totalNum = readFiniteNumber(data.total_num) ?? entries.length;
    const rawLength = Array.isArray(rawList) ? rawList.length : 0;
    const hasMore =
        rawLength > 0 &&
        currentPage < PAID_CHARGING_MAX_PAGES &&
        (isMoreNum === 1 || totalPage > currentPage);

    return {
        ok: true,
        entries: normalizePaidChargingList(entries, nowMs),
        hasMore,
        nextPage: currentPage + 1,
        totalNum: Math.max(0, Math.floor(totalNum)),
    };
}

export function mergePaidChargingPages(
    pages: readonly (readonly PaidChargingUpEntry[])[],
    nowMs = Date.now()
): PaidChargingUpEntry[] {
    const combined: PaidChargingUpEntry[] = [];
    for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        if (!Array.isArray(page)) {
            continue;
        }
        for (let j = 0; j < page.length; j++) {
            combined.push(page[j]);
        }
    }
    return normalizePaidChargingList(combined, nowMs);
}

export function shouldAutoSyncPaidCharging(
    state: PaidChargingSyncState | null | undefined,
    entries: readonly PaidChargingUpEntry[] | null | undefined,
    nowMs = Date.now(),
    intervalMs = PAID_CHARGING_AUTO_SYNC_INTERVAL_MS
): boolean {
    if (!state || state.lastSyncedAt === null) {
        return true;
    }
    if (nowMs - state.lastSyncedAt >= intervalMs) {
        return true;
    }
    if (Array.isArray(entries)) {
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            if (
                entry &&
                Number.isFinite(entry.expiresAt) &&
                entry.expiresAt <= nowMs &&
                entry.expiresAt > state.lastSyncedAt
            ) {
                return true;
            }
        }
    }
    return false;
}

export function buildChargeRecordUrl(page: number): string {
    const safePage = Math.max(1, Math.min(PAID_CHARGING_MAX_PAGES, Math.floor(page)));
    return `${PAID_CHARGING_API_BASE}?page=${safePage}&type=1`;
}

export function formatExpiryDateIso(expiresAtMs: number): string {
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= 0) {
        return "";
    }
    const date = new Date(expiresAtMs);
    if (Number.isNaN(date.getTime())) {
        return "";
    }
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

export interface RemainingExpiryParts {
    expired: boolean;
    days: number;
    hours: number;
    minutes: number;
}

export function getRemainingExpiryParts(expiresAtMs: number, nowMs = Date.now()): RemainingExpiryParts {
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
        return { expired: true, days: 0, hours: 0, minutes: 0 };
    }
    const remainingMs = expiresAtMs - nowMs;
    const totalMinutes = Math.max(1, Math.ceil(remainingMs / 60_000));
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const minutes = totalMinutes % 60;
    return {
        expired: false,
        days,
        hours,
        minutes,
    };
}
