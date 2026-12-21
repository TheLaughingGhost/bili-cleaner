export type ChargingListMode = "blocklist" | "allowlist";

export interface ChargingUpEntry {
    id: string;
    name: string;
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
    cleanerFrameStepper: boolean;
    cleanerFrameStepFps: number;
    cleanerDebugLog: boolean;
}

export type PatternGroupKey = "common" | "status" | "comment" | "video" | "up";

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

export function shouldHideChargingForUploader(
    uploader: { id?: string | null; name?: string | null },
    cfg: Partial<CleanerFilterConfig>
): boolean {
    if (cfg.cleanerHideChargingVideos === false) {
        return false;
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
    if (!uid && !name) return { list: normalized, added: false };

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
    if (!trimmed) return null;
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
    if (!text) return null;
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
    cfg: Partial<CleanerFilterConfig>
): FilterDecision {
    if (status.isCharging && cfg.cleanerHideChargingVideos !== false) {
        const outerAuthor = { id: status.upId, name: status.upName };
        const hasOrigAuthor = Boolean(status.origUpId?.trim() || status.origUpName?.trim());
        const origAuthor = { id: status.origUpId, name: status.origUpName };
        const mode = normalizeChargingListMode(cfg.cleanerChargingListMode);

        if (status.isRepost && hasOrigAuthor) {
            switch (mode) {
                case "blocklist":
                    if (shouldHideChargingForUploader(origAuthor, cfg)) {
                        return {
                            shouldRemove: true,
                            reason: "charging",
                            detail: status.origUpId || status.origUpName || "charging",
                            chargingMode: mode,
                            isRepostOrigin: true,
                        };
                    }
                    if (shouldHideChargingForUploader(outerAuthor, cfg)) {
                        return {
                            shouldRemove: true,
                            reason: "charging",
                            detail: status.upId || status.upName || "charging",
                            chargingMode: mode,
                            isRepostOrigin: false,
                        };
                    }
                    break;
                case "allowlist":
                    if (shouldHideChargingForUploader(origAuthor, cfg)) {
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
        } else if (shouldHideChargingForUploader(outerAuthor, cfg)) {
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
    cfg: Partial<CleanerFilterConfig>
): FilterDecision {
    if (card.isCharging && shouldHideChargingForUploader({ id: card.upId, name: card.upName }, cfg)) {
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

export type HiddenCleanerGroup = "ui" | "content" | "video";

export const HIDDEN_CLEANER_GROUPS: readonly HiddenCleanerGroup[] = ["ui", "content", "video"];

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
    | "content-duration"
    | "content-title"
    | "content-uploader"
    | "content-status"
    | "content-comment"
    | "sponsor-dynamic"
    | "sponsor-comment"
    | "video-segment";

export interface HiddenPageItem {
    id: string;
    kind: HiddenItemKind;
    reason: HiddenItemReason;
    label: string;
    detail?: string;
    ruleSource?: HiddenRuleSource;
    matchField?: HiddenMatchField;
    rulePattern?: string;
    chargingMode?: ChargingListMode;
    creatorName?: string;
    creatorId?: string;
    isRepostOrigin?: boolean;
    durationText?: string;
    minDurationText?: string;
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

        const detail = readOptionalTrimmedString(entry, "detail", 80);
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

        if ("isRepostOrigin" in entry && typeof entry.isRepostOrigin === "boolean" && entry.isRepostOrigin) {
            item.isRepostOrigin = true;
        }
        const durationText = readOptionalTrimmedString(entry, "durationText", 16);
        if (durationText) item.durationText = durationText;

        const minDurationText = readOptionalTrimmedString(entry, "minDurationText", 16);
        if (minDurationText) item.minDurationText = minDurationText;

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

