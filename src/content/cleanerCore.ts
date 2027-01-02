export type ChargingListMode = "blocklist" | "allowlist";

export interface ChargingUpEntry {
    id: string;
    name: string;
}

export interface PaidChargingUpEntry {
    id: string;
    name: string;
    expiresAt: number;
    tierName?: string;
    autoRenew?: boolean;
    detectedAt?: number;
}

export interface CleanerFilterConfig {
    enableUiCleaner: boolean;
    enableContentCleaner: boolean;
    cleanerHideNavApp: boolean;
    cleanerHideNavMatch: boolean;
    cleanerHideNavShow: boolean;
    cleanerHideNavGame: boolean;
    cleanerHideNavLocation: boolean;
    cleanerHideSearchPlaceholder: boolean;
    cleanerHideSearchTrending: boolean;
    cleanerHideFeedAd: boolean;
    cleanerHideFeedCheese: boolean;
    cleanerHideFeedAdCreative: boolean;
    cleanerHideVideoAdSmall: boolean;
    cleanerHideVideoGameSmall: boolean;
    cleanerHideVideoResourceList: boolean;
    cleanerHideVideoCopyright: boolean;
    cleanerHideVideoVipEntry: boolean;
    cleanerHideVideoNote: boolean;
    cleanerHideVideoPortButton: boolean;
    cleanerDynamicCompactWidth: boolean;
    cleanerDynamicHideTrending: boolean;
    cleanerSpaceExpandMoreFilter: boolean;
    cleanerHideChargingVideos: boolean;
    cleanerChargingListMode: ChargingListMode;
    cleanerChargingUpList: ChargingUpEntry[];
    cleanerChargingPaidAutoAllow: boolean;
    cleanerChargingPaidUpList?: PaidChargingUpEntry[];
    cleanerFilterComments: boolean;
    cleanerFilterStatuses: boolean;
    cleanerFilterShortVideos: boolean;
    cleanerMinVideoDuration: number;
    cleanerFilterVideoTitles: boolean;
    cleanerFilterUploaders: boolean;
    cleanerCustomCommonPatterns: string[];
    cleanerCustomStatusPatterns: string[];
    cleanerCustomCommentPatterns: string[];
    cleanerCustomVideoPatterns: string[];
    cleanerCustomUpPatterns: string[];
    cleanerTextRulesViewMode?: TextRulesViewMode;
    cleanerFrameStepper: boolean;
    cleanerFrameStepFps: number;
    cleanerDebugLog: boolean;
}

export type PatternGroupKey = "common" | "status" | "comment" | "video" | "up";
export type TextRulesViewMode = "list" | "cards";

export function normalizeTextRulesViewMode(raw: unknown): TextRulesViewMode {
    if (raw === "cards") {
        return "cards";
    }
    if (raw === "list") {
        return "list";
    }
    return "list";
}

export interface CompiledCleanerPatterns {
    common: RegExp[];
    status: RegExp[];
    comment: RegExp[];
    video: RegExp[];
    up: RegExp[];
}

export function validateRegexPattern(source: string): { ok: true } | { ok: false; error: string } {
    const trimmed = source.trim();
    if (!trimmed) {
        return { ok: false, error: "Pattern cannot be empty" };
    }
    try {
        new RegExp(trimmed, "u");
        return { ok: true };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Invalid regular expression" };
    }
}

export function compilePatternList(sources: readonly string[]): RegExp[] {
    const seen = new Set<string>();
    const compiled: RegExp[] = [];
    for (const raw of sources) {
        if (typeof raw !== "string") continue;
        const trimmed = raw.trim();
        if (!trimmed || seen.has(trimmed)) continue;
        seen.add(trimmed);
        try {
            compiled.push(new RegExp(trimmed, "u"));
        } catch {
            // Skip malformed user pattern without breaking the cleaner loop
        }
    }
    return compiled;
}

export function compileAllCleanerPatterns(cfg: Partial<CleanerFilterConfig>): CompiledCleanerPatterns {
    const commonSources = Array.isArray(cfg.cleanerCustomCommonPatterns) ? cfg.cleanerCustomCommonPatterns : [];

    return {
        common: compilePatternList(commonSources),
        status: compilePatternList([
            ...commonSources,
            ...(Array.isArray(cfg.cleanerCustomStatusPatterns) ? cfg.cleanerCustomStatusPatterns : []),
        ]),
        comment: compilePatternList([
            ...commonSources,
            ...(Array.isArray(cfg.cleanerCustomCommentPatterns) ? cfg.cleanerCustomCommentPatterns : []),
        ]),
        video: compilePatternList([
            ...commonSources,
            ...(Array.isArray(cfg.cleanerCustomVideoPatterns) ? cfg.cleanerCustomVideoPatterns : []),
        ]),
        up: compilePatternList(Array.isArray(cfg.cleanerCustomUpPatterns) ? cfg.cleanerCustomUpPatterns : []),
    };
}

export interface MovePatternResult {
    moved: boolean;
    alreadyInTarget: boolean;
    sourceList: string[];
    targetList: string[];
}

/**
 * Move a single text rule from one rule group to another, removing it from
 * sourceList and deduplicating into targetList without mutating inputs.
 */
export function movePatternBetweenGroups(
    fromGroup: PatternGroupKey,
    toGroup: PatternGroupKey,
    sourceList: readonly string[],
    targetList: readonly string[],
    pattern: string
): MovePatternResult {
    const cleanSource = Array.isArray(sourceList) ? sourceList : [];
    const cleanTarget = Array.isArray(targetList) ? targetList : [];
    const trimmed = typeof pattern === "string" ? pattern.trim() : "";

    if (fromGroup === toGroup || !trimmed || !cleanSource.includes(pattern)) {
        return {
            moved: false,
            alreadyInTarget: false,
            sourceList: [...cleanSource],
            targetList: [...cleanTarget],
        };
    }

    const nextSource = cleanSource.filter((item) => item !== pattern);
    const alreadyInTarget = cleanTarget.some((item) => typeof item === "string" && item.trim() === trimmed);
    const nextTarget = alreadyInTarget ? [...cleanTarget] : [...cleanTarget, trimmed];

    return {
        moved: true,
        alreadyInTarget,
        sourceList: nextSource,
        targetList: nextTarget,
    };
}

/**
 * Parse video duration text ("0:25", "12:34", "1:02:03") into total seconds.
 * Returns null for non-duration badges (e.g. "LIVE" or empty text).
 */
export function parseDurationSeconds(durationStr: string | null | undefined): number | null {
    if (!durationStr) return null;
    const trimmed = durationStr.trim();
    if (!/^\d{1,3}(?::\d{1,2}){1,2}$/.test(trimmed)) return null;

    const parts = trimmed.split(":").map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return null;

    if (parts.length === 2) {
        return parts[0] * 60 + parts[1];
    }
    if (parts.length === 3) {
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    return null;
}

export function extractDurationFromCandidates(candidates: readonly (string | null | undefined)[]): string | null {
    for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i]?.trim();
        if (candidate && parseDurationSeconds(candidate) !== null) {
            return candidate;
        }
    }
    return null;
}

export function findMatchingPattern(text: string, patterns: readonly RegExp[]): RegExp | null {
    if (!text) return null;
    for (let i = 0; i < patterns.length; i++) {
        if (patterns[i].test(text)) return patterns[i];
    }
    return null;
}

export function extractSpaceUidFromUrl(urlOrPath: string | null | undefined): string | null {
    if (!urlOrPath) return null;
    const raw = String(urlOrPath).trim();
    if (!raw) return null;
    const hostMatch = raw.match(/space\.bilibili\.com\/(?:[a-zA-Z-]+\/)?(\d+)(?:[/?#]|$)/);
    if (hostMatch) return hostMatch[1];
    const pathMatch = raw.match(/^\/(?:[a-zA-Z-]+\/)?(\d+)(?:[/?#]|$)/);
    if (pathMatch) return pathMatch[1];
    return null;
}

export function normalizeChargingListMode(value: unknown): ChargingListMode {
    return value === "allowlist" ? "allowlist" : "blocklist";
}

const MAX_CHARGING_ID_LENGTH = 32;
const MAX_CHARGING_NAME_LENGTH = 100;

export function getChargingEntryKey(entry: ChargingUpEntry): string {
    return entry.id ? `id:${entry.id}` : `name:${entry.name.toLowerCase()}`;
}

export function normalizeChargingUpList(raw: unknown): ChargingUpEntry[] {
    if (!Array.isArray(raw)) return [];
    const result: ChargingUpEntry[] = [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();

    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!item || typeof item !== "object") continue;
        const id =
            "id" in item && typeof item.id === "string"
                ? item.id.trim().slice(0, MAX_CHARGING_ID_LENGTH)
                : "";
        const name =
            "name" in item && typeof item.name === "string"
                ? item.name.trim().slice(0, MAX_CHARGING_NAME_LENGTH)
                : "";
        if (!id && !name) continue;
        if (id && seenIds.has(id)) continue;
        const nameKey = name.toLowerCase();
        if (!id && nameKey && seenNames.has(nameKey)) continue;
        if (id) seenIds.add(id);
        if (nameKey) seenNames.add(nameKey);
        result.push({ id, name: name || `UID ${id}` });
    }
    return result;
}

function entriesMatchUploader(
    entry: ChargingUpEntry,
    uid: string,
    nameLower: string
): boolean {
    const entryId = entry.id?.trim() || "";
    const entryName = entry.name?.trim().toLowerCase() || "";
    if (uid && entryId) {
        return uid === entryId;
    }
    if (nameLower && entryName && nameLower === entryName) return true;
    if (uid && !entryId && entryName === uid) return true;
    if (nameLower && !entryName && entryId.toLowerCase() === nameLower) return true;
    return false;
}

export function isUploaderInChargingList(
    uploader: { id?: string | null; name?: string | null },
    list: readonly ChargingUpEntry[]
): boolean {
    const uid = uploader.id?.trim() || "";
    const nameLower = uploader.name?.trim().toLowerCase() || "";
    if (!uid && !nameLower) return false;

    for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        if (entry && entriesMatchUploader(entry, uid, nameLower)) {
            return true;
        }
    }
    return false;
}

export function assertNever(value: never): never {
    throw new Error(`Unexpected value: ${String(value)}`);
}

const MAX_PAID_TIER_LENGTH = 60;
const PAID_EPOCH_MS_THRESHOLD = 1_000_000_000_000;

function normalizePaidEpochMs(raw: unknown): number | null {
    if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
        return null;
    }
    if (raw < PAID_EPOCH_MS_THRESHOLD) {
        return Math.round(raw * 1000);
    }
    return Math.round(raw);
}

export function normalizePaidChargingUpList(raw: unknown): PaidChargingUpEntry[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const byKey = new Map<string, PaidChargingUpEntry>();
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!item || typeof item !== "object") {
            continue;
        }
        const id =
            "id" in item && typeof item.id === "string"
                ? item.id.trim().slice(0, MAX_CHARGING_ID_LENGTH)
                : "";
        const name =
            "name" in item && typeof item.name === "string"
                ? item.name.trim().slice(0, MAX_CHARGING_NAME_LENGTH)
                : "";
        const expiresAt = "expiresAt" in item ? normalizePaidEpochMs(item.expiresAt) : null;
        if ((!id && !name) || expiresAt === null) {
            continue;
        }
        const entry: PaidChargingUpEntry = {
            id,
            name: name || `UID ${id}`,
            expiresAt,
        };
        if ("tierName" in item && typeof item.tierName === "string" && item.tierName.trim()) {
            entry.tierName = item.tierName.trim().slice(0, MAX_PAID_TIER_LENGTH);
        }
        if ("autoRenew" in item && item.autoRenew === true) {
            entry.autoRenew = true;
        }
        const detectedAt = "detectedAt" in item ? normalizePaidEpochMs(item.detectedAt) : null;
        if (detectedAt !== null) {
            entry.detectedAt = detectedAt;
        }
        const key = id ? `id:${id}` : `name:${entry.name.toLowerCase()}`;
        const existing = byKey.get(key);
        if (!existing || entry.expiresAt > existing.expiresAt) {
            byKey.set(key, entry);
        }
    }
    return Array.from(byKey.values());
}

export function findActivePaidChargingEntry(
    uploader: { id?: string | null; name?: string | null },
    paidList: readonly PaidChargingUpEntry[],
    nowMs = Date.now()
): PaidChargingUpEntry | null {
    const uid = uploader.id?.trim() || "";
    const nameLower = uploader.name?.trim().toLowerCase() || "";
    if (!uid && !nameLower) {
        return null;
    }

    let bestMatch: PaidChargingUpEntry | null = null;
    for (let i = 0; i < paidList.length; i++) {
        const entry = paidList[i];
        if (!entry || !Number.isFinite(entry.expiresAt) || entry.expiresAt <= nowMs) {
            continue;
        }
        if (entriesMatchUploader(entry, uid, nameLower)) {
            if (!bestMatch || entry.expiresAt > bestMatch.expiresAt) {
                bestMatch = entry;
            }
        }
    }
    return bestMatch;
}

export function getNextPaidChargingExpiryMs(
    paidList: readonly PaidChargingUpEntry[] | null | undefined,
    nowMs = Date.now()
): number | null {
    if (!Array.isArray(paidList) || paidList.length === 0) {
        return null;
    }
    let earliest: number | null = null;
    for (let i = 0; i < paidList.length; i++) {
        const entry = paidList[i];
        if (!entry || !Number.isFinite(entry.expiresAt) || entry.expiresAt <= nowMs) {
            continue;
        }
        if (earliest === null || entry.expiresAt < earliest) {
            earliest = entry.expiresAt;
        }
    }
    return earliest;
}

export function shouldHideChargingForUploader(
    uploader: { id?: string | null; name?: string | null },
    cfg: Partial<CleanerFilterConfig>,
    nowMs = Date.now()
): boolean {
    if (cfg.cleanerHideChargingVideos === false) {
        return false;
    }
    if (cfg.cleanerChargingPaidAutoAllow !== false) {
        const paidList = normalizePaidChargingUpList(cfg.cleanerChargingPaidUpList);
        if (findActivePaidChargingEntry(uploader, paidList, nowMs) !== null) {
            return false;
        }
    }
    const mode = normalizeChargingListMode(cfg.cleanerChargingListMode);
    const list = normalizeChargingUpList(cfg.cleanerChargingUpList);
    const inList = isUploaderInChargingList(uploader, list);
    switch (mode) {
        case "blocklist":
            return inList;
        case "allowlist":
            return !inList;
        default:
            return assertNever(mode);
    }
}

export function toggleUploaderInChargingList(
    current: readonly ChargingUpEntry[],
    uploader: { id?: string | null; name?: string | null }
): { list: ChargingUpEntry[]; added: boolean } {
    const normalized = normalizeChargingUpList(current);
    const uid = (uploader.id?.trim() || "").slice(0, MAX_CHARGING_ID_LENGTH);
    const name = (uploader.name?.trim() || "").slice(0, MAX_CHARGING_NAME_LENGTH);
    if (!uid && !name) {
        return { list: normalized, added: false };
    }

    const nameLower = name.toLowerCase();
    const exists = normalized.some((entry) => entriesMatchUploader(entry, uid, nameLower));
    if (exists) {
        const filtered = normalized.filter((entry) => !entriesMatchUploader(entry, uid, nameLower));
        return { list: filtered, added: false };
    }

    return {
        list: [...normalized, { id: uid, name: name || `UID ${uid}` }],
        added: true,
    };
}

export function parseManualChargingEntry(input: string): ChargingUpEntry | null {
    const trimmed = input.trim();
    if (!trimmed) {
        return null;
    }
    const urlUid = extractSpaceUidFromUrl(trimmed);
    if (urlUid) {
        return { id: urlUid, name: `UID ${urlUid}` };
    }
    const prefixedUid = trimmed.match(/^(?:uid\s*:?\s*|#)(\d{1,20})$/i);
    if (prefixedUid) {
        return { id: prefixedUid[1], name: `UID ${prefixedUid[1]}` };
    }
    if (/^\d{1,20}$/.test(trimmed)) {
        return { id: trimmed, name: `UID ${trimmed}` };
    }
    return { id: "", name: trimmed.slice(0, MAX_CHARGING_NAME_LENGTH) };
}

export interface VideoCardSnapshot {
    durationStr?: string | null;
    title?: string | null;
    tagsText?: string | null;
    upId?: string | null;
    upName?: string | null;
    isCharging?: boolean;
}

export interface StatusCardSnapshot {
    text?: string | null;
    upId?: string | null;
    upName?: string | null;
    origUpId?: string | null;
    origUpName?: string | null;
    isCharging?: boolean;
    isRepost?: boolean;
}

export type HiddenRuleSource = "common" | "custom";
export type HiddenMatchField = "title" | "tag" | "uploader" | "status" | "comment";

export function findMatchingPatternWithSource(
    text: string,
    groupPatterns: readonly RegExp[],
    commonPatterns?: readonly RegExp[]
): { pattern: RegExp; ruleSource: HiddenRuleSource } | null {
    if (!text) {
        return null;
    }
    if (commonPatterns && commonPatterns.length > 0) {
        const commonHit = findMatchingPattern(text, commonPatterns);
        if (commonHit) {
            return { pattern: commonHit, ruleSource: "common" };
        }
    }
    const groupHit = findMatchingPattern(text, groupPatterns);
    return groupHit ? { pattern: groupHit, ruleSource: "custom" } : null;
}

export interface FilterDecision {
    shouldRemove: boolean;
    reason?: "duration" | "title" | "uploader" | "charging" | "status";
    detail?: string;
    ruleSource?: HiddenRuleSource;
    matchField?: HiddenMatchField;
    chargingMode?: ChargingListMode;
    isRepostOrigin?: boolean;
    durationSeconds?: number;
    minDurationSeconds?: number;
}

export function evaluateStatusCard(
    status: StatusCardSnapshot,
    compiled: CompiledCleanerPatterns,
    cfg: Partial<CleanerFilterConfig>,
    nowMs = Date.now()
): FilterDecision {
    if (status.isCharging && cfg.cleanerHideChargingVideos !== false) {
        const outerAuthor = { id: status.upId, name: status.upName };
        const hasOrigAuthor = Boolean(status.origUpId?.trim() || status.origUpName?.trim());
        const origAuthor = { id: status.origUpId, name: status.origUpName };
        const mode = normalizeChargingListMode(cfg.cleanerChargingListMode);
        const paidList =
            cfg.cleanerChargingPaidAutoAllow !== false
                ? normalizePaidChargingUpList(cfg.cleanerChargingPaidUpList)
                : [];

        if (status.isRepost && hasOrigAuthor) {
            const origActivelyPaid = findActivePaidChargingEntry(origAuthor, paidList, nowMs) !== null;
            switch (mode) {
                case "blocklist":
                    if (!origActivelyPaid) {
                        if (shouldHideChargingForUploader(origAuthor, cfg, nowMs)) {
                            return {
                                shouldRemove: true,
                                reason: "charging",
                                detail: status.origUpId || status.origUpName || "charging",
                                chargingMode: mode,
                                isRepostOrigin: true,
                            };
                        }
                        if (shouldHideChargingForUploader(outerAuthor, cfg, nowMs)) {
                            return {
                                shouldRemove: true,
                                reason: "charging",
                                detail: status.upId || status.upName || "charging",
                                chargingMode: mode,
                                isRepostOrigin: false,
                            };
                        }
                    }
                    break;
                case "allowlist":
                    if (shouldHideChargingForUploader(origAuthor, cfg, nowMs)) {
                        return {
                            shouldRemove: true,
                            reason: "charging",
                            detail: status.origUpId || status.origUpName || "charging",
                            chargingMode: mode,
                            isRepostOrigin: true,
                        };
                    }
                    break;
                default:
                    assertNever(mode);
            }
        } else if (shouldHideChargingForUploader(outerAuthor, cfg, nowMs)) {
            return {
                shouldRemove: true,
                reason: "charging",
                detail: status.upId || status.upName || "charging",
                chargingMode: mode,
                isRepostOrigin: false,
            };
        }
    }

    if (cfg.cleanerFilterStatuses !== false) {
        const trimmed = status.text?.trim() ?? "";
        if (trimmed) {
            const hit = findMatchingPatternWithSource(trimmed, compiled.status, compiled.common);
            if (hit) {
                return {
                    shouldRemove: true,
                    reason: "status",
                    detail: hit.pattern.source,
                    ruleSource: hit.ruleSource,
                    matchField: "status",
                };
            }
        }
    }

    return { shouldRemove: false };
}

export function evaluateVideoCard(
    card: VideoCardSnapshot,
    compiled: CompiledCleanerPatterns,
    cfg: Partial<CleanerFilterConfig>,
    nowMs = Date.now()
): FilterDecision {
    if (card.isCharging && shouldHideChargingForUploader({ id: card.upId, name: card.upName }, cfg, nowMs)) {
        return {
            shouldRemove: true,
            reason: "charging",
            detail: card.upId || card.upName || "charging",
            chargingMode: normalizeChargingListMode(cfg.cleanerChargingListMode),
        };
    }

    if (cfg.cleanerFilterShortVideos !== false) {
        const minSec = Number.isFinite(Number(cfg.cleanerMinVideoDuration))
            ? Math.max(0, Number(cfg.cleanerMinVideoDuration))
            : 30;
        const duration = parseDurationSeconds(card.durationStr);
        if (duration !== null && duration < minSec) {
            return {
                shouldRemove: true,
                reason: "duration",
                detail: `${duration}s < ${minSec}s`,
                durationSeconds: duration,
                minDurationSeconds: minSec,
            };
        }
    }

    if (cfg.cleanerFilterVideoTitles !== false) {
        if (card.title) {
            const hit = findMatchingPatternWithSource(card.title.trim(), compiled.video, compiled.common);
            if (hit) {
                return {
                    shouldRemove: true,
                    reason: "title",
                    detail: hit.pattern.source,
                    ruleSource: hit.ruleSource,
                    matchField: "title",
                };
            }
        }
        if (card.tagsText) {
            const hit = findMatchingPatternWithSource(card.tagsText.trim(), compiled.video, compiled.common);
            if (hit) {
                return {
                    shouldRemove: true,
                    reason: "title",
                    detail: hit.pattern.source,
                    ruleSource: hit.ruleSource,
                    matchField: "tag",
                };
            }
        }
    }

    if (cfg.cleanerFilterUploaders !== false && card.upName) {
        const hit = findMatchingPattern(card.upName.trim(), compiled.up);
        if (hit) {
            return {
                shouldRemove: true,
                reason: "uploader",
                detail: hit.source,
                ruleSource: "custom",
                matchField: "uploader",
            };
        }
    }

    return { shouldRemove: false };
}

/**
 * Format seconds as a compact label for sliders and duration presets.
 */
export function formatDurationLabel(seconds: number): string {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
    if (safe === 0) return "Off";
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export interface PatternTestMatch {
    matched: boolean;
    origin?: "custom" | "common-custom";
    pattern?: string;
}

/**
 * Test a sample string against a specific user pattern group (including Common
 * patterns for groups that inherit them), returning the exact triggering rule.
 */
export function testSampleAgainstGroup(
    sample: string,
    group: PatternGroupKey,
    cfg: Partial<CleanerFilterConfig>
): PatternTestMatch {
    if (!sample) return { matched: false };

    const customMap: Record<PatternGroupKey, string[] | undefined> = {
        common: cfg.cleanerCustomCommonPatterns,
        status: cfg.cleanerCustomStatusPatterns,
        comment: cfg.cleanerCustomCommentPatterns,
        video: cfg.cleanerCustomVideoPatterns,
        up: cfg.cleanerCustomUpPatterns,
    };

    const buckets: Array<{ origin: PatternTestMatch["origin"]; sources: readonly string[] }> = [];

    if (group === "common") {
        buckets.push({ origin: "custom", sources: customMap.common ?? [] });
    } else {
        buckets.push({ origin: "custom", sources: customMap[group] ?? [] });
        if (group !== "up") {
            buckets.push({ origin: "common-custom", sources: customMap.common ?? [] });
        }
    }

    for (const bucket of buckets) {
        const compiled = compilePatternList(bucket.sources);
        const hit = findMatchingPattern(sample, compiled);
        if (hit) {
            return {
                matched: true,
                origin: bucket.origin,
                pattern: hit.source,
            };
        }
    }

    return { matched: false };
}

export type HiddenCleanerGroup = "ui" | "content" | "charging" | "creator-types" | "video";

export const HIDDEN_CLEANER_GROUPS: readonly HiddenCleanerGroup[] = [
    "ui",
    "content",
    "charging",
    "creator-types",
    "video",
];

export type HiddenItemKind = "ui" | "video" | "status" | "comment" | "selector" | "sponsor" | "segment";

export type VideoSegmentAction =
    | "auto-skip"
    | "manual-skip"
    | "mute"
    | "poi-auto"
    | "poi-manual"
    | "full"
    | "overlay";

export type HiddenItemReason =
    | "ui-nav-app"
    | "ui-nav-match"
    | "ui-nav-show"
    | "ui-nav-game"
    | "ui-nav-location"
    | "ui-search-placeholder"
    | "ui-search-trending"
    | "ui-feed-ad"
    | "ui-feed-cheese"
    | "ui-feed-ad-creative"
    | "ui-video-ad-small"
    | "ui-video-game-small"
    | "ui-video-resource-list"
    | "ui-video-copyright"
    | "ui-video-vip-entry"
    | "ui-video-note"
    | "ui-video-port-button"
    | "ui-dynamic-trending"
    | "content-charging"
    | "content-charging-selector"
    | "content-creator-type"
    | "content-duration"
    | "content-title"
    | "content-uploader"
    | "content-status"
    | "content-comment"
    | "sponsor-dynamic"
    | "sponsor-comment"
    | "video-segment";

export type OriginSvgShapeTag = "path" | "circle" | "rect" | "line" | "polyline" | "polygon" | "ellipse";

export interface OriginSvgShape {
    tag: OriginSvgShapeTag;
    d?: string;
    cx?: string;
    cy?: string;
    r?: string;
    rx?: string;
    ry?: string;
    x?: string;
    y?: string;
    width?: string;
    height?: string;
    x1?: string;
    y1?: string;
    x2?: string;
    y2?: string;
    points?: string;
    fill?: string;
    stroke?: string;
    strokeWidth?: string;
    fillRule?: "nonzero" | "evenodd";
    clipRule?: "nonzero" | "evenodd";
    strokeLinecap?: "butt" | "round" | "square";
    strokeLinejoin?: "miter" | "round" | "bevel";
}

export interface OriginSvgIcon {
    viewBox: string;
    shapes: OriginSvgShape[];
}

export interface HiddenPageItem {
    id: string;
    kind: HiddenItemKind;
    reason: HiddenItemReason;
    label: string;
    url?: string;
    detail?: string;
    ruleSource?: HiddenRuleSource;
    matchField?: HiddenMatchField;
    rulePattern?: string;
    chargingMode?: ChargingListMode;
    creatorName?: string;
    creatorId?: string;
    creatorType?: string;
    creatorTypeVotes?: number;
    isRepostOrigin?: boolean;
    durationText?: string;
    minDurationText?: string;
    viewsText?: string;
    publishText?: string;
    originIconUrl?: string;
    originSvg?: OriginSvgIcon;
    originBadge?: string;
    originCount?: number;
    sponsorCategory?: string;
    sponsorMatches?: string;
    segmentCategory?: string;
    segmentAction?: VideoSegmentAction;
    segmentTimeRange?: string;
}

const VALID_HIDDEN_ITEM_KINDS = new Set<string>([
    "ui",
    "video",
    "status",
    "comment",
    "selector",
    "sponsor",
    "segment",
]);
const VALID_RULE_SOURCES = new Set<string>(["common", "custom"]);
const VALID_MATCH_FIELDS = new Set<string>(["title", "tag", "uploader", "status", "comment"]);
const VALID_VIDEO_SEGMENT_ACTIONS = new Set<string>([
    "auto-skip",
    "manual-skip",
    "mute",
    "poi-auto",
    "poi-manual",
    "full",
    "overlay",
]);

const VALID_HIDDEN_ITEM_REASONS = new Set<string>([
    "ui-nav-app",
    "ui-nav-match",
    "ui-nav-show",
    "ui-nav-game",
    "ui-nav-location",
    "ui-search-placeholder",
    "ui-search-trending",
    "ui-feed-ad",
    "ui-feed-cheese",
    "ui-feed-ad-creative",
    "ui-video-ad-small",
    "ui-video-game-small",
    "ui-video-resource-list",
    "ui-video-copyright",
    "ui-video-vip-entry",
    "ui-video-note",
    "ui-video-port-button",
    "ui-dynamic-trending",
    "content-charging",
    "content-charging-selector",
    "content-creator-type",
    "content-duration",
    "content-title",
    "content-uploader",
    "content-status",
    "content-comment",
    "sponsor-dynamic",
    "sponsor-comment",
    "video-segment",
]);

export function isHiddenItemKind(value: unknown): value is HiddenItemKind {
    return typeof value === "string" && VALID_HIDDEN_ITEM_KINDS.has(value);
}

export function isHiddenItemReason(value: unknown): value is HiddenItemReason {
    return typeof value === "string" && VALID_HIDDEN_ITEM_REASONS.has(value);
}

export function isHiddenRuleSource(value: unknown): value is HiddenRuleSource {
    return typeof value === "string" && VALID_RULE_SOURCES.has(value);
}

export function isHiddenMatchField(value: unknown): value is HiddenMatchField {
    return typeof value === "string" && VALID_MATCH_FIELDS.has(value);
}

export function isVideoSegmentAction(value: unknown): value is VideoSegmentAction {
    return typeof value === "string" && VALID_VIDEO_SEGMENT_ACTIONS.has(value);
}

export function getHiddenItemCleanerGroup(reason: HiddenItemReason): HiddenCleanerGroup {
    switch (reason) {
        case "ui-nav-app":
        case "ui-nav-match":
        case "ui-nav-show":
        case "ui-nav-game":
        case "ui-nav-location":
        case "ui-search-placeholder":
        case "ui-search-trending":
        case "ui-feed-ad":
        case "ui-feed-cheese":
        case "ui-feed-ad-creative":
        case "ui-video-ad-small":
        case "ui-video-game-small":
        case "ui-video-resource-list":
        case "ui-video-copyright":
        case "ui-video-vip-entry":
        case "ui-video-note":
        case "ui-video-port-button":
        case "ui-dynamic-trending":
            return "ui";
        case "content-charging":
        case "content-charging-selector":
            return "charging";
        case "content-creator-type":
            return "creator-types";
        case "content-duration":
        case "content-title":
        case "content-uploader":
        case "content-status":
        case "content-comment":
        case "sponsor-dynamic":
        case "sponsor-comment":
            return "content";
        case "video-segment":
            return "video";
        default:
            return assertNever(reason);
    }
}

export function groupHiddenPageItems(
    items: readonly HiddenPageItem[]
): Record<HiddenCleanerGroup, HiddenPageItem[]> {
    const grouped: Record<HiddenCleanerGroup, HiddenPageItem[]> = {
        ui: [],
        content: [],
        charging: [],
        "creator-types": [],
        video: [],
    };
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const group = getHiddenItemCleanerGroup(item.reason);
        grouped[group].push(item);
    }
    return grouped;
}

function formatSegmentClockSeconds(seconds: number): string {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hours > 0) {
        return `${hours}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatVideoSegmentTimeRange(
    segment: readonly number[],
    action: VideoSegmentAction
): string {
    if (action === "full" || segment.length === 0) return "";
    const start = segment[0];
    if (!Number.isFinite(start)) return "";
    if (action === "poi-auto" || action === "poi-manual" || segment.length < 2 || !Number.isFinite(segment[1])) {
        return formatSegmentClockSeconds(start);
    }
    return `${formatSegmentClockSeconds(start)} \u2013 ${formatSegmentClockSeconds(segment[1])}`;
}

const ALLOWED_BILIBILI_VIDEO_HOSTS = new Set<string>([
    "www.bilibili.com",
    "bilibili.com",
    "m.bilibili.com",
    "space.bilibili.com",
    "search.bilibili.com",
    "t.bilibili.com",
]);

function readPositivePageParam(params: URLSearchParams): string {
    const rawPage = params.get("p")?.trim() ?? "";
    if (!/^[1-9]\d{0,4}$/.test(rawPage) || rawPage === "1") return "";
    return `?p=${rawPage}`;
}

const BILIBILI_LOCALE_PREFIX_RE = /^\/(?:zh-(?:hans|hant)|en)(?=\/)/i;

export function stripBilibiliLocalePrefix(pathname: string): string {
    return pathname.replace(BILIBILI_LOCALE_PREFIX_RE, "");
}

/**
 * Strictly normalize a Bilibili video link (BV/av, list bvid, bangumi, or cheese)
 * into a clean, canonical HTTPS URL with tracking parameters stripped.
 * Returns undefined for any non-Bilibili, non-video, or unsafe URL.
 */
export function normalizeBilibiliVideoUrl(rawHref: string | null | undefined): string | undefined {
    if (!rawHref || typeof rawHref !== "string") return undefined;
    const trimmed = rawHref.trim();
    if (!trimmed) return undefined;

    let parsed: URL;
    try {
        if (trimmed.startsWith("//")) {
            parsed = new URL(`https:${trimmed}`);
        } else if (trimmed.startsWith("/")) {
            parsed = new URL(trimmed, "https://www.bilibili.com");
        } else {
            parsed = new URL(trimmed);
        }
    } catch {
        return undefined;
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return undefined;
    }
    if (!ALLOWED_BILIBILI_VIDEO_HOSTS.has(parsed.hostname.toLowerCase())) {
        return undefined;
    }

    const videoMatch = parsed.pathname.match(/\/video\/(BV[0-9A-Za-z]{10,12}|av\d+)(?:\/|$)/i);
    if (videoMatch) {
        const rawId = videoMatch[1];
        const canonicalId = rawId.toLowerCase().startsWith("av") ? rawId.toLowerCase() : `BV${rawId.slice(2)}`;
        const pageSuffix = readPositivePageParam(parsed.searchParams);
        return `https://www.bilibili.com/video/${canonicalId}/${pageSuffix}`;
    }

    const queryBvid = parsed.searchParams.get("bvid")?.trim() ?? "";
    if (/^BV[0-9A-Za-z]{10,12}$/i.test(queryBvid)) {
        const canonicalId = `BV${queryBvid.slice(2)}`;
        const pageSuffix = readPositivePageParam(parsed.searchParams);
        return `https://www.bilibili.com/video/${canonicalId}/${pageSuffix}`;
    }

    const bangumiMatch = parsed.pathname.match(/\/(bangumi|cheese)\/play\/((?:ep|ss)\d+)(?:\/|$)/i);
    if (bangumiMatch) {
        return `https://www.bilibili.com/${bangumiMatch[1].toLowerCase()}/play/${bangumiMatch[2].toLowerCase()}`;
    }

    return undefined;
}

const TRACKING_QUERY_PARAMS = new Set<string>([
    "spm_id_from",
    "from_source",
    "msource",
    "vd_source",
    "buvid",
    "trackid",
    "from",
    "seid",
    "search_source",
    "broadcast_type",
    "is_room_feed",
    "csource",
    "bsource",
]);

function isAllowedHostSuffix(hostname: string, domain: string): boolean {
    const lower = hostname.toLowerCase();
    return lower === domain || lower.endsWith(`.${domain}`);
}

function parseRawHttpUrl(rawHref: string | null | undefined, baseOrigin: string): URL | null {
    if (!rawHref || typeof rawHref !== "string") return null;
    const trimmed = rawHref.trim();
    if (!trimmed) return null;
    try {
        if (trimmed.startsWith("//")) {
            return new URL(`https:${trimmed}`);
        }
        if (trimmed.startsWith("/")) {
            return new URL(trimmed, baseOrigin);
        }
        return new URL(trimmed);
    } catch {
        return null;
    }
}

/**
 * Strictly normalize any safe Bilibili destination URL (e.g. nav icon links like
 * app.bilibili.com, game.bilibili.com, show.bilibili.com, event entries) into HTTPS
 * with tracking parameters removed.
 */
export function normalizeBilibiliOriginUrl(rawHref: string | null | undefined): string | undefined {
    const parsed = parseRawHttpUrl(rawHref, "https://www.bilibili.com");
    if (!parsed) return undefined;
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    if (parsed.username || parsed.password) return undefined;
    if (!isAllowedHostSuffix(parsed.hostname, "bilibili.com")) return undefined;

    parsed.protocol = "https:";
    const keptParams = new URLSearchParams();
    parsed.searchParams.forEach((value, key) => {
        const lowerKey = key.toLowerCase();
        if (TRACKING_QUERY_PARAMS.has(lowerKey) || lowerKey.startsWith("utm_")) return;
        keptParams.append(key, value);
    });
    const query = keptParams.toString();
    const cleaned = `https://${parsed.hostname.toLowerCase()}${parsed.pathname}${query ? `?${query}` : ""}`;
    return cleaned.length <= 320 ? cleaned : undefined;
}

/**
 * Strictly normalize a Bilibili CDN image URL (hdslb.com / bilibili.com) for
 * displaying original UI icon graphics inside the popup overview.
 */
export function normalizeBilibiliImageUrl(rawSrc: string | null | undefined): string | undefined {
    const parsed = parseRawHttpUrl(rawSrc, "https://i0.hdslb.com");
    if (!parsed) return undefined;
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    if (parsed.username || parsed.password) return undefined;
    if (
        !isAllowedHostSuffix(parsed.hostname, "hdslb.com") &&
        !isAllowedHostSuffix(parsed.hostname, "bilibili.com")
    ) {
        return undefined;
    }
    parsed.protocol = "https:";
    const normalized = parsed.toString();
    return normalized.length <= 360 ? normalized : undefined;
}

export function buildBilibiliSpaceUrl(creatorId: string | null | undefined): string | undefined {
    const trimmed = creatorId?.trim() ?? "";
    if (!/^[1-9]\d{0,15}$/.test(trimmed)) return undefined;
    return `https://space.bilibili.com/${trimmed}`;
}

export function buildBilibiliDynamicUrl(dynamicId: string | null | undefined): string | undefined {
    const trimmed = dynamicId?.trim() ?? "";
    if (!/^[1-9]\d{4,24}$/.test(trimmed)) return undefined;
    return `https://t.bilibili.com/${trimmed}`;
}

/**
 * Strictly normalize a Bilibili dynamic / opus status detail page URL
 * (https://www.bilibili.com/opus/<id> or https://t.bilibili.com/<id>) with
 * locale prefixes and tracking parameters stripped.
 */
export function normalizeBilibiliStatusUrl(rawHref: string | null | undefined): string | undefined {
    const parsed = parseRawHttpUrl(rawHref, "https://t.bilibili.com");
    if (!parsed) return undefined;
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    if (parsed.username || parsed.password) return undefined;

    const host = parsed.hostname.toLowerCase();
    const cleanPath = stripBilibiliLocalePrefix(parsed.pathname);

    if (host === "www.bilibili.com" || host === "bilibili.com" || host === "m.bilibili.com") {
        const opusMatch = cleanPath.match(/^\/opus\/([1-9]\d{4,24})(?:\/|$)/i);
        if (opusMatch) {
            return `https://www.bilibili.com/opus/${opusMatch[1]}`;
        }
        const mDynMatch = cleanPath.match(/^\/dynamic\/([1-9]\d{4,24})(?:\/|$)/i);
        if (mDynMatch) {
            return `https://t.bilibili.com/${mDynMatch[1]}`;
        }
        return undefined;
    }

    if (host === "t.bilibili.com") {
        const tMatch = cleanPath.match(/^\/([1-9]\d{4,24})(?:\/|$)/);
        if (tMatch) {
            return `https://t.bilibili.com/${tMatch[1]}`;
        }
        return undefined;
    }

    return undefined;
}

const VALID_SVG_SHAPE_TAGS = new Set<string>(["path", "circle", "rect", "line", "polyline", "polygon", "ellipse"]);
const SVG_VIEWBOX_RE = /^-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?$/;
const SVG_NUM_RE = /^-?\d+(?:\.\d+)?$/;
const SVG_PATH_D_RE = /^[a-zA-Z0-9\s.,+\-eE]+$/;
const SVG_POINTS_RE = /^[0-9\s.,+-]+$/;
const SVG_HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const SVG_RGB_COLOR_RE = /^rgba?\(\s*\d{1,3}\s*[,\s]\s*\d{1,3}\s*[,\s]\s*\d{1,3}(?:\s*[,/]\s*(?:0|1|0?\.\d+))?\s*\)$/i;

function isOriginSvgShapeTag(value: unknown): value is OriginSvgShapeTag {
    return typeof value === "string" && VALID_SVG_SHAPE_TAGS.has(value);
}

function normalizeSvgPaint(raw: unknown): string | undefined {
    if (typeof raw !== "string") return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const lower = trimmed.toLowerCase();
    if (lower === "none" || lower === "transparent") return "none";
    if (lower === "currentcolor" || lower === "inherit") return "currentColor";
    if (lower === "black" || lower === "white") return "currentColor";
    if (SVG_HEX_COLOR_RE.test(lower)) {
        const hex = lower.slice(1);
        let r = 0;
        let g = 0;
        let b = 0;
        if (hex.length === 3 || hex.length === 4) {
            r = parseInt(hex[0] + hex[0], 16);
            g = parseInt(hex[1] + hex[1], 16);
            b = parseInt(hex[2] + hex[2], 16);
        } else {
            r = parseInt(hex.slice(0, 2), 16);
            g = parseInt(hex.slice(2, 4), 16);
            b = parseInt(hex.slice(4, 6), 16);
        }
        // Remap monochrome grays/black/white from the host page to currentColor so
        // extracted Bilibili icons stay crisp across both Light and Dark popover themes.
        const maxCh = Math.max(r, g, b);
        const minCh = Math.min(r, g, b);
        if (maxCh - minCh <= 18) {
            return "currentColor";
        }
        return lower;
    }
    if (SVG_RGB_COLOR_RE.test(lower)) {
        const nums = lower.match(/\d+/g);
        if (nums && nums.length >= 3) {
            const r = Number(nums[0]);
            const g = Number(nums[1]);
            const b = Number(nums[2]);
            if (Math.max(r, g, b) - Math.min(r, g, b) <= 18) {
                return "currentColor";
            }
        }
        return lower;
    }
    return undefined;
}

function readSafeSvgNum(record: Record<string, unknown>, key: string): string | undefined {
    const val = record[key];
    if (typeof val !== "string") return undefined;
    const trimmed = val.trim();
    return trimmed.length <= 16 && SVG_NUM_RE.test(trimmed) ? trimmed : undefined;
}

/**
 * Strictly validate a structured origin SVG icon payload so the popup renders
 * real Bilibili inline icons safely via React elements without raw HTML injection.
 */
export function normalizeOriginSvgIcon(raw: unknown): OriginSvgIcon | undefined {
    if (!raw || typeof raw !== "object") return undefined;
    const rawRec: Record<string, unknown> = Object(raw);
    const rawViewBox = typeof rawRec.viewBox === "string" ? rawRec.viewBox.trim().replace(/\s+/g, " ") : "";
    if (!rawViewBox || rawViewBox.length > 48 || !SVG_VIEWBOX_RE.test(rawViewBox)) {
        return undefined;
    }
    const rawShapes = rawRec.shapes;
    if (!Array.isArray(rawShapes) || rawShapes.length === 0) return undefined;

    const shapes: OriginSvgShape[] = [];
    for (let i = 0; i < rawShapes.length && shapes.length < 16; i++) {
        const entry: unknown = rawShapes[i];
        if (!entry || typeof entry !== "object") continue;
        const rec: Record<string, unknown> = Object(entry);
        if (!isOriginSvgShapeTag(rec.tag)) continue;

        const shape: OriginSvgShape = { tag: rec.tag };
        if (rec.tag === "path") {
            const d = typeof rec.d === "string" ? rec.d.trim() : "";
            if (!d || d.length > 1600 || !SVG_PATH_D_RE.test(d)) continue;
            shape.d = d;
        } else if (rec.tag === "polyline" || rec.tag === "polygon") {
            const pts = typeof rec.points === "string" ? rec.points.trim() : "";
            if (!pts || pts.length > 600 || !SVG_POINTS_RE.test(pts)) continue;
            shape.points = pts;
        } else {
            const cx = readSafeSvgNum(rec, "cx");
            const cy = readSafeSvgNum(rec, "cy");
            const r = readSafeSvgNum(rec, "r");
            const rx = readSafeSvgNum(rec, "rx");
            const ry = readSafeSvgNum(rec, "ry");
            const x = readSafeSvgNum(rec, "x");
            const y = readSafeSvgNum(rec, "y");
            const width = readSafeSvgNum(rec, "width");
            const height = readSafeSvgNum(rec, "height");
            const x1 = readSafeSvgNum(rec, "x1");
            const y1 = readSafeSvgNum(rec, "y1");
            const x2 = readSafeSvgNum(rec, "x2");
            const y2 = readSafeSvgNum(rec, "y2");
            if (rec.tag === "circle" && !r) continue;
            if (rec.tag === "rect" && (!width || !height)) continue;
            if (rec.tag === "ellipse" && (!rx || !ry)) continue;
            if (rec.tag === "line" && !x1 && !y1 && !x2 && !y2) continue;
            if (cx) shape.cx = cx;
            if (cy) shape.cy = cy;
            if (r) shape.r = r;
            if (rx) shape.rx = rx;
            if (ry) shape.ry = ry;
            if (x) shape.x = x;
            if (y) shape.y = y;
            if (width) shape.width = width;
            if (height) shape.height = height;
            if (x1) shape.x1 = x1;
            if (y1) shape.y1 = y1;
            if (x2) shape.x2 = x2;
            if (y2) shape.y2 = y2;
        }

        const fill = normalizeSvgPaint(rec.fill);
        if (fill) shape.fill = fill;
        const stroke = normalizeSvgPaint(rec.stroke);
        if (stroke) shape.stroke = stroke;
        // Standard SVG defaults omitted fill to black; map to currentColor so shapes remain visible under <svg fill="none">.
        if (!shape.fill && !shape.stroke) {
            shape.fill = "currentColor";
        }
        const strokeWidth = readSafeSvgNum(rec, "strokeWidth");
        if (strokeWidth) shape.strokeWidth = strokeWidth;

        if (rec.fillRule === "evenodd" || rec.fillRule === "nonzero") shape.fillRule = rec.fillRule;
        if (rec.clipRule === "evenodd" || rec.clipRule === "nonzero") shape.clipRule = rec.clipRule;
        if (rec.strokeLinecap === "butt" || rec.strokeLinecap === "round" || rec.strokeLinecap === "square") {
            shape.strokeLinecap = rec.strokeLinecap;
        }
        if (rec.strokeLinejoin === "miter" || rec.strokeLinejoin === "round" || rec.strokeLinejoin === "bevel") {
            shape.strokeLinejoin = rec.strokeLinejoin;
        }

        shapes.push(shape);
    }

    if (shapes.length === 0) return undefined;
    return { viewBox: rawViewBox, shapes };
}

export function formatBilibiliOriginHostPath(url: string | null | undefined): string {
    const parsed = parseRawHttpUrl(url, "https://www.bilibili.com");
    if (!parsed) return "";
    const host = parsed.hostname.toLowerCase();
    const trimmedPath = parsed.pathname.replace(/\/+$/, "");
    if (!trimmedPath || trimmedPath === "/") return host;
    const compact = `${host}${trimmedPath}`;
    return truncateHiddenLabel(compact, 42);
}

export function isCompactUiIconReason(reason: HiddenItemReason): boolean {
    switch (reason) {
        case "ui-nav-app":
        case "ui-nav-match":
        case "ui-nav-show":
        case "ui-nav-game":
        case "ui-nav-location":
        case "ui-video-copyright":
        case "ui-video-vip-entry":
        case "ui-video-note":
        case "ui-video-port-button":
            return true;
        case "ui-search-placeholder":
        case "ui-search-trending":
        case "ui-video-resource-list":
        case "ui-dynamic-trending":
        case "ui-feed-ad":
        case "ui-feed-cheese":
        case "ui-feed-ad-creative":
        case "ui-video-ad-small":
        case "ui-video-game-small":
        case "content-charging":
        case "content-charging-selector":
        case "content-creator-type":
        case "content-duration":
        case "content-title":
        case "content-uploader":
        case "content-status":
        case "content-comment":
        case "sponsor-dynamic":
        case "sponsor-comment":
        case "video-segment":
            return false;
        default:
            return assertNever(reason);
    }
}

export function isUiIconReason(reason: HiddenItemReason): boolean {
    switch (reason) {
        case "ui-nav-app":
        case "ui-nav-match":
        case "ui-nav-show":
        case "ui-nav-game":
        case "ui-nav-location":
        case "ui-search-placeholder":
        case "ui-search-trending":
        case "ui-video-resource-list":
        case "ui-video-copyright":
        case "ui-video-vip-entry":
        case "ui-video-note":
        case "ui-video-port-button":
        case "ui-dynamic-trending":
            return true;
        case "ui-feed-ad":
        case "ui-feed-cheese":
        case "ui-feed-ad-creative":
        case "ui-video-ad-small":
        case "ui-video-game-small":
        case "content-charging":
        case "content-charging-selector":
        case "content-creator-type":
        case "content-duration":
        case "content-title":
        case "content-uploader":
        case "content-status":
        case "content-comment":
        case "sponsor-dynamic":
        case "sponsor-comment":
        case "video-segment":
            return false;
        default:
            return assertNever(reason);
    }
}

export function truncateHiddenLabel(text: string | null | undefined, maxLen = 72): string {
    if (!text) return "";
    const compact = text.replace(/\s+/g, " ").trim();
    if (!compact) return "";
    const safeMax = Math.max(8, Math.floor(maxLen));
    if (compact.length <= safeMax) return compact;
    return `${compact.slice(0, safeMax - 1).trimEnd()}\u2026`;
}

function readOptionalTrimmedString(obj: object, key: string, maxLen: number): string | undefined {
    if (!(key in obj)) return undefined;
    const record: Record<string, unknown> = Object(obj);
    const val = record[key];
    if (typeof val !== "string") return undefined;
    const cleaned = truncateHiddenLabel(val, maxLen);
    return cleaned || undefined;
}

export function normalizeHiddenPageItems(raw: unknown): HiddenPageItem[] {
    if (!Array.isArray(raw)) return [];
    const items: HiddenPageItem[] = [];
    for (let i = 0; i < raw.length; i++) {
        const entry: unknown = raw[i];
        if (!entry || typeof entry !== "object") continue;
        const kind = "kind" in entry ? entry.kind : undefined;
        const reason = "reason" in entry ? entry.reason : undefined;
        if (!isHiddenItemKind(kind) || !isHiddenItemReason(reason)) continue;
        const id =
            "id" in entry && typeof entry.id === "string" && entry.id.trim()
                ? entry.id.trim()
                : `${kind}-${reason}-${i}`;
        const label =
            "label" in entry && typeof entry.label === "string"
                ? truncateHiddenLabel(entry.label, 80)
                : "";
        const item: HiddenPageItem = { id, kind, reason, label };

        const rawUrl = "url" in entry && typeof entry.url === "string" ? entry.url : undefined;
        let safeUrl: string | undefined;
        if (kind === "ui") {
            safeUrl = normalizeBilibiliVideoUrl(rawUrl) ?? normalizeBilibiliOriginUrl(rawUrl);
        } else if (kind === "status" || kind === "sponsor") {
            safeUrl = normalizeBilibiliStatusUrl(rawUrl) ?? normalizeBilibiliVideoUrl(rawUrl);
        } else {
            safeUrl = normalizeBilibiliVideoUrl(rawUrl);
        }
        if (safeUrl) item.url = safeUrl;

        const detail = readOptionalTrimmedString(entry, "detail", 96);
        if (detail) item.detail = detail;

        if ("ruleSource" in entry && isHiddenRuleSource(entry.ruleSource)) {
            item.ruleSource = entry.ruleSource;
        }
        if ("matchField" in entry && isHiddenMatchField(entry.matchField)) {
            item.matchField = entry.matchField;
        }
        const rulePattern = readOptionalTrimmedString(entry, "rulePattern", 80);
        if (rulePattern) item.rulePattern = rulePattern;

        if ("chargingMode" in entry && (entry.chargingMode === "blocklist" || entry.chargingMode === "allowlist")) {
            item.chargingMode = entry.chargingMode;
        }
        const creatorName = readOptionalTrimmedString(entry, "creatorName", 60);
        if (creatorName) item.creatorName = creatorName;

        const creatorId = readOptionalTrimmedString(entry, "creatorId", 32);
        if (creatorId) item.creatorId = creatorId;

        const creatorType = readOptionalTrimmedString(entry, "creatorType", 32);
        if (creatorType) {
            item.creatorType = creatorType;
        }
        if (
            "creatorTypeVotes" in entry &&
            typeof entry.creatorTypeVotes === "number" &&
            Number.isFinite(entry.creatorTypeVotes)
        ) {
            item.creatorTypeVotes = Math.round(entry.creatorTypeVotes);
        }

        if ("isRepostOrigin" in entry && typeof entry.isRepostOrigin === "boolean" && entry.isRepostOrigin) {
            item.isRepostOrigin = true;
        }
        const durationText = readOptionalTrimmedString(entry, "durationText", 16);
        if (durationText) item.durationText = durationText;

        const minDurationText = readOptionalTrimmedString(entry, "minDurationText", 16);
        if (minDurationText) item.minDurationText = minDurationText;

        const viewsText = readOptionalTrimmedString(entry, "viewsText", 24);
        if (viewsText) item.viewsText = viewsText;

        const publishText = readOptionalTrimmedString(entry, "publishText", 32);
        if (publishText) item.publishText = publishText;

        const rawIconUrl =
            "originIconUrl" in entry && typeof entry.originIconUrl === "string" ? entry.originIconUrl : undefined;
        const safeIconUrl = normalizeBilibiliImageUrl(rawIconUrl);
        if (safeIconUrl) item.originIconUrl = safeIconUrl;

        if ("originSvg" in entry) {
            const safeSvg = normalizeOriginSvgIcon(entry.originSvg);
            if (safeSvg) item.originSvg = safeSvg;
        }

        const originBadge = readOptionalTrimmedString(entry, "originBadge", 16);
        if (originBadge) item.originBadge = originBadge;

        if ("originCount" in entry && typeof entry.originCount === "number" && Number.isFinite(entry.originCount)) {
            const count = Math.floor(entry.originCount);
            if (count > 0 && count <= 999) {
                item.originCount = count;
            }
        }

        const sponsorCategory = readOptionalTrimmedString(entry, "sponsorCategory", 60);
        if (sponsorCategory) item.sponsorCategory = sponsorCategory;

        const sponsorMatches = readOptionalTrimmedString(entry, "sponsorMatches", 80);
        if (sponsorMatches) item.sponsorMatches = sponsorMatches;

        const segmentCategory = readOptionalTrimmedString(entry, "segmentCategory", 60);
        if (segmentCategory) item.segmentCategory = segmentCategory;

        if ("segmentAction" in entry && isVideoSegmentAction(entry.segmentAction)) {
            item.segmentAction = entry.segmentAction;
        }
        const segmentTimeRange = readOptionalTrimmedString(entry, "segmentTimeRange", 32);
        if (segmentTimeRange) item.segmentTimeRange = segmentTimeRange;

        items.push(item);
    }
    return items;
}

const COVER_CSS_URL_RE = /url\(\s*["']?([^"')]+)["']?\s*\)/i;
const BILIBILI_COVER_PATH_RE = /\/bfs\/(?:archive|face|new_dyn|bangumi|article|activity)\/[^\s@?#"'()]+/i;

export function extractCanonicalCoverKey(rawUrlOrCss: string | null | undefined): string | null {
    if (!rawUrlOrCss || typeof rawUrlOrCss !== "string") {
        return null;
    }
    const trimmed = rawUrlOrCss.trim();
    if (!trimmed) {
        return null;
    }
    const cssMatch = COVER_CSS_URL_RE.exec(trimmed);
    const candidate = (cssMatch ? cssMatch[1] : trimmed).trim();
    const firstToken = candidate.split(/[\s,]+/)[0]?.trim() ?? "";
    if (!firstToken || /^(?:data|blob|javascript):/i.test(firstToken)) {
        return null;
    }
    const bfsMatch = BILIBILI_COVER_PATH_RE.exec(firstToken);
    if (bfsMatch) {
        return bfsMatch[0].toLowerCase();
    }
    const stripped = firstToken
        .replace(/^https?:/i, "")
        .replace(/^\/\/[^/]+/, "")
        .split(/[?#@]/)[0]
        .trim()
        .toLowerCase();
    if (!stripped || stripped.length < 4 || !stripped.startsWith("/")) {
        return null;
    }
    return stripped;
}

export function normalizeComparableTitle(raw: string | null | undefined): string {
    if (!raw || typeof raw !== "string") {
        return "";
    }
    return raw.replace(/\s+/g, " ").trim().toLowerCase();
}
