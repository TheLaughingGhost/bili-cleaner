export const WHATS_NEW_MIN_VERSION = "1.3.0";

export const GITHUB_RELEASES_BASE_URL = "https://github.com/TheLaughingGhost/bili-cleaner/releases";

export interface ParsedSemver {
    major: number;
    minor: number;
    patch: number;
    normalized: string;
}

export type WhatsNewHighlightKind = "added" | "improved" | "fixed";

export interface WhatsNewHighlightItem {
    kind: WhatsNewHighlightKind;
    titleKey: string;
    descKey: string;
    optionsHash?: string;
    actionLabelKey?: string;
}

export interface WhatsNewReleaseEntry {
    version: string;
    date: string;
    summaryKey: string;
    highlights: readonly WhatsNewHighlightItem[];
}

export interface InstalledDetailsLike {
    reason?: string;
    previousVersion?: string;
}

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:\.\d+)?$/;

function assertNever(value: never): never {
    throw new Error(`Unexpected value: ${String(value)}`);
}

export function parseSemver(raw: string | null | undefined): ParsedSemver | null {
    if (typeof raw !== "string") return null;
    const match = SEMVER_RE.exec(raw.trim());
    if (!match) return null;
    const major = Number(match[1]);
    const minor = Number(match[2]);
    const patch = Number(match[3]);
    if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
        return null;
    }
    return {
        major,
        minor,
        patch,
        normalized: `${major}.${minor}.${patch}`,
    };
}

export function compareSemver(a: string, b: string): number {
    const pa = parseSemver(a);
    const pb = parseSemver(b);
    if (!pa || !pb) return 0;
    if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
    if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
    if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
    return 0;
}

export function maxSemver(a: string | null | undefined, b: string | null | undefined): string | null {
    const pa = parseSemver(a);
    const pb = parseSemver(b);
    if (pa && pb) {
        return compareSemver(pa.normalized, pb.normalized) >= 0 ? pa.normalized : pb.normalized;
    }
    return pa?.normalized ?? pb?.normalized ?? null;
}

/**
 * Returns true only when upgrading strictly forward to a higher major or minor version
 * that is at or above `minVersion` (default: next feature version `1.3.0`).
 * Patch-only updates (e.g. 1.3.0 -> 1.3.1), reloads, and downgrades return false.
 */
export function isFeatureOrMajorUpgrade(
    previousVersion: string | null | undefined,
    currentVersion: string | null | undefined,
    minVersion: string = WHATS_NEW_MIN_VERSION
): boolean {
    const prev = parseSemver(previousVersion);
    const curr = parseSemver(currentVersion);
    const min = parseSemver(minVersion);
    if (!prev || !curr || !min) return false;
    if (compareSemver(curr.normalized, min.normalized) < 0) return false;
    if (compareSemver(curr.normalized, prev.normalized) <= 0) return false;
    return curr.major > prev.major || curr.minor > prev.minor;
}

/**
 * Evaluates `chrome.runtime.onInstalled` details and returns the version string to surface
 * as an unread What's New notice, or `null` if no notice should be shown.
 */
export function shouldTriggerWhatsNew(
    details: InstalledDetailsLike | null | undefined,
    currentVersion: string | null | undefined,
    lastSeenVersion: string | null | undefined,
    minVersion: string = WHATS_NEW_MIN_VERSION
): string | null {
    if (!details || details.reason !== "update") return null;
    const curr = parseSemver(currentVersion);
    if (!curr) return null;
    if (!isFeatureOrMajorUpgrade(details.previousVersion, curr.normalized, minVersion)) {
        return null;
    }
    const lastSeen = parseSemver(lastSeenVersion);
    if (lastSeen && compareSemver(curr.normalized, lastSeen.normalized) <= 0) {
        return null;
    }
    return curr.normalized;
}

/**
 * Resolves whether an unread What's New notice is currently active for UI surfaces
 * (Options banner and Popup header dot). Filters out versions below `minVersion`
 * or already acknowledged via `lastSeenVersion`.
 */
export function resolvePendingWhatsNewVersion(
    pendingVersion: string | null | undefined,
    lastSeenVersion: string | null | undefined,
    minVersion: string = WHATS_NEW_MIN_VERSION
): string | null {
    const pending = parseSemver(pendingVersion);
    const min = parseSemver(minVersion);
    if (!pending || !min) return null;
    if (compareSemver(pending.normalized, min.normalized) < 0) return null;
    const lastSeen = parseSemver(lastSeenVersion);
    if (lastSeen && compareSemver(pending.normalized, lastSeen.normalized) <= 0) {
        return null;
    }
    return pending.normalized;
}

/**
 * Computes the next `lastSeenWhatsNewVersion` when a user dismisses the notice
 * or opens the Updates Tips page. Preserves the highest acknowledged version so
 * a future feature release (e.g. 1.2.0 -> 1.3.0) still triggers cleanly.
 */
export function computeNextLastSeenVersion(
    currentVersion: string | null | undefined,
    pendingVersion: string | null | undefined,
    lastSeenVersion: string | null | undefined
): string | null {
    return maxSemver(maxSemver(currentVersion, pendingVersion), lastSeenVersion);
}

export function getReleasePageUrl(version: string | null | undefined): string {
    const parsed = parseSemver(version);
    if (!parsed) return GITHUB_RELEASES_BASE_URL;
    return `${GITHUB_RELEASES_BASE_URL}/tag/v${parsed.normalized}`;
}

export function getHighlightKindLabelKey(kind: WhatsNewHighlightKind): string {
    switch (kind) {
        case "added":
            return "whatsNewKindAdded";
        case "improved":
            return "whatsNewKindImproved";
        case "fixed":
            return "whatsNewKindFixed";
        default:
            return assertNever(kind);
    }
}

/**
 * Structured, localized release tips catalog (newest feature release first).
 * Add a new entry at the top alongside CHANGELOG.md before tagging a minor/major release (v1.3.0+).
 */
export const WHATS_NEW_RELEASES: readonly WhatsNewReleaseEntry[] = [
    {
        version: "1.4.2",
        date: "2026-12-30",
        summaryKey: "whatsNewV142Summary",
        highlights: [
            {
                kind: "fixed",
                titleKey: "whatsNewV142SpaSwitchTitle",
                descKey: "whatsNewV142SpaSwitchDesc",
                optionsHash: "behavior",
                actionLabelKey: "whatsNewActionOpenVideoCleaner",
            },
            {
                kind: "fixed",
                titleKey: "whatsNewV142SpaceChargingTitle",
                descKey: "whatsNewV142SpaceChargingDesc",
                optionsHash: "charging-rules",
                actionLabelKey: "whatsNewActionOpenChargingRules",
            },
            {
                kind: "fixed",
                titleKey: "whatsNewV142SpecialAdTitle",
                descKey: "whatsNewV142SpecialAdDesc",
                optionsHash: "ui-video",
                actionLabelKey: "whatsNewActionOpenUiCleaner",
            },
            {
                kind: "improved",
                titleKey: "whatsNewV142CompactRulesTitle",
                descKey: "whatsNewV142CompactRulesDesc",
                optionsHash: "text-rules",
                actionLabelKey: "whatsNewActionOpenTextRules",
            },
        ],
    },
    {
        version: "1.4.1",
        date: "2026-12-30",
        summaryKey: "whatsNewV141Summary",
        highlights: [
            {
                kind: "improved",
                titleKey: "whatsNewV141PopupAlignTitle",
                descKey: "whatsNewV141PopupAlignDesc",
                optionsHash: "ui-header",
                actionLabelKey: "whatsNewActionOpenUiCleaner",
            },
            {
                kind: "fixed",
                titleKey: "whatsNewV141ModeSafetyTitle",
                descKey: "whatsNewV141ModeSafetyDesc",
                optionsHash: "charging-rules",
                actionLabelKey: "whatsNewActionOpenChargingRules",
            },
        ],
    },
    {
        version: "1.4.0",
        date: "2026-12-24",
        summaryKey: "whatsNewV140Summary",
        highlights: [
            {
                kind: "added",
                titleKey: "whatsNewV140SidebarEditorTitle",
                descKey: "whatsNewV140SidebarEditorDesc",
                optionsHash: "behavior",
                actionLabelKey: "whatsNewActionOpenVideoCleaner",
            },
            {
                kind: "added",
                titleKey: "whatsNewV140PaidUpTitle",
                descKey: "whatsNewV140PaidUpDesc",
                optionsHash: "charging-rules",
                actionLabelKey: "whatsNewActionOpenChargingRules",
            },
            {
                kind: "improved",
                titleKey: "whatsNewV140CleanUiTitle",
                descKey: "whatsNewV140CleanUiDesc",
                optionsHash: "behavior",
                actionLabelKey: "whatsNewActionOpenVideoCleaner",
            },
            {
                kind: "fixed",
                titleKey: "whatsNewV140StabilityTitle",
                descKey: "whatsNewV140StabilityDesc",
            },
        ],
    },
    {
        version: "1.3.0",
        date: "2026-12-22",
        summaryKey: "whatsNewV130Summary",
        highlights: [
            {
                kind: "added",
                titleKey: "whatsNewV130CloudMergeTitle",
                descKey: "whatsNewV130CloudMergeDesc",
                optionsHash: "sync-data",
                actionLabelKey: "whatsNewActionOpenCloudSync",
            },
            {
                kind: "added",
                titleKey: "whatsNewV130LiveSyncTitle",
                descKey: "whatsNewV130LiveSyncDesc",
                optionsHash: "sync-data",
                actionLabelKey: "whatsNewActionOpenCloudSync",
            },
            {
                kind: "added",
                titleKey: "whatsNewV130MoveRulesTitle",
                descKey: "whatsNewV130MoveRulesDesc",
                optionsHash: "text-rules",
                actionLabelKey: "whatsNewActionOpenTextRules",
            },
            {
                kind: "fixed",
                titleKey: "whatsNewV130HydrationTitle",
                descKey: "whatsNewV130HydrationDesc",
            },
        ],
    },
    {
        version: "1.2.0",
        date: "2026-12-21",
        summaryKey: "whatsNewV120Summary",
        highlights: [
            {
                kind: "added",
                titleKey: "whatsNewV120PopupTitle",
                descKey: "whatsNewV120PopupDesc",
                optionsHash: "ui-header",
                actionLabelKey: "whatsNewActionOpenUiCleaner",
            },
            {
                kind: "added",
                titleKey: "whatsNewV120ChargingTitle",
                descKey: "whatsNewV120ChargingDesc",
                optionsHash: "charging-rules",
                actionLabelKey: "whatsNewActionOpenChargingRules",
            },
            {
                kind: "improved",
                titleKey: "whatsNewV120SidebarTitle",
                descKey: "whatsNewV120SidebarDesc",
                optionsHash: "behavior",
                actionLabelKey: "whatsNewActionOpenVideoCleaner",
            },
            {
                kind: "fixed",
                titleKey: "whatsNewV120StabilityTitle",
                descKey: "whatsNewV120StabilityDesc",
            },
        ],
    },
    {
        version: "1.1.0",
        date: "2026-12-14",
        summaryKey: "whatsNewV110Summary",
        highlights: [
            {
                kind: "improved",
                titleKey: "whatsNewV110SidebarCardsTitle",
                descKey: "whatsNewV110SidebarCardsDesc",
                optionsHash: "ui-header",
                actionLabelKey: "whatsNewActionOpenUiCleaner",
            },
            {
                kind: "added",
                titleKey: "whatsNewV110SearchCleanerTitle",
                descKey: "whatsNewV110SearchCleanerDesc",
                optionsHash: "ui-header",
                actionLabelKey: "whatsNewActionOpenUiCleaner",
            },
            {
                kind: "improved",
                titleKey: "whatsNewV110RulesSplitTitle",
                descKey: "whatsNewV110RulesSplitDesc",
                optionsHash: "text-rules",
                actionLabelKey: "whatsNewActionOpenTextRules",
            },
        ],
    },
    {
        version: "1.0.0",
        date: "2026-12-10",
        summaryKey: "whatsNewV100Summary",
        highlights: [
            {
                kind: "added",
                titleKey: "whatsNewV100CleanerTitle",
                descKey: "whatsNewV100CleanerDesc",
            },
            {
                kind: "added",
                titleKey: "whatsNewV100SkipperTitle",
                descKey: "whatsNewV100SkipperDesc",
            },
            {
                kind: "added",
                titleKey: "whatsNewV100LocaleThemeTitle",
                descKey: "whatsNewV100LocaleThemeDesc",
            },
        ],
    },
];

export function getWhatsNewReleaseEntry(version: string | null | undefined): WhatsNewReleaseEntry | null {
    const parsed = parseSemver(version);
    if (!parsed) return null;
    const exact = WHATS_NEW_RELEASES.find((entry) => entry.version === parsed.normalized);
    if (exact) return exact;
    const minorKey = `${parsed.major}.${parsed.minor}.0`;
    return WHATS_NEW_RELEASES.find((entry) => entry.version === minorKey) ?? null;
}

export function getWhatsNewReleaseHistory(activeVersion: string | null | undefined): {
    featured: WhatsNewReleaseEntry | null;
    previous: readonly WhatsNewReleaseEntry[];
} {
    const featured = getWhatsNewReleaseEntry(activeVersion);
    const previous = featured
        ? WHATS_NEW_RELEASES.filter((entry) => entry.version !== featured.version)
        : WHATS_NEW_RELEASES;
    return { featured, previous };
}
