export interface CleanerFilterConfig {
    enableUiCleaner: boolean;
    cleanerHideNavApp: boolean;
    cleanerHideNavMatch: boolean;
    cleanerHideNavShow: boolean;
    cleanerHideNavGame: boolean;
    cleanerHideNavLocation: boolean;
    cleanerHideSearchPlaceholder: boolean;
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

export interface VideoCardSnapshot {
    durationStr?: string | null;
    title?: string | null;
    tagsText?: string | null;
    upName?: string | null;
}

export interface FilterDecision {
    shouldRemove: boolean;
    reason?: "duration" | "title" | "uploader";
    detail?: string;
}

export function evaluateVideoCard(
    card: VideoCardSnapshot,
    compiled: CompiledCleanerPatterns,
    cfg: Partial<CleanerFilterConfig>
): FilterDecision {
    if (cfg.cleanerFilterShortVideos !== false) {
        const minSec = Number.isFinite(Number(cfg.cleanerMinVideoDuration))
            ? Math.max(0, Number(cfg.cleanerMinVideoDuration))
            : 30;
        const duration = parseDurationSeconds(card.durationStr);
        if (duration !== null && duration < minSec) {
            return { shouldRemove: true, reason: "duration", detail: `${duration}s < ${minSec}s` };
        }
    }

    if (cfg.cleanerFilterVideoTitles !== false) {
        if (card.title) {
            const hit = findMatchingPattern(card.title.trim(), compiled.video);
            if (hit) {
                return { shouldRemove: true, reason: "title", detail: hit.source };
            }
        }
        if (card.tagsText) {
            const hit = findMatchingPattern(card.tagsText.trim(), compiled.video);
            if (hit) {
                return { shouldRemove: true, reason: "title", detail: hit.source };
            }
        }
    }

    if (cfg.cleanerFilterUploaders !== false && card.upName) {
        const hit = findMatchingPattern(card.upName.trim(), compiled.up);
        if (hit) {
            return { shouldRemove: true, reason: "uploader", detail: hit.source };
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
