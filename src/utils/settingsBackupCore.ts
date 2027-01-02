function assertNever(value: never): never {
    throw new Error(`Unexpected value: ${String(value)}`);
}

export const SETTINGS_BACKUP_SCHEMA_VERSION = 1;
export const SETTINGS_BACKUP_APP_ID = "bili-cleaner";
export const CLOUD_BACKUP_META_KEY = "bcCloudSettingsMeta";
export const CLOUD_BACKUP_CHUNK_PREFIX = "bcCloudSettingsChunk_";
export const LOCAL_MERGE_BASE_KEY = "bcSettingsMergeBase";
export const CHROME_SYNC_QUOTA_BYTES = 102400;
export const CHROME_SYNC_ITEM_QUOTA_BYTES = 8192;
export const CLOUD_CHUNK_MAX_ITEM_BYTES = 6600;
export const MAX_CLOUD_CHUNKS = 14;

export type SettingsSectionId =
    | "ui-cleaner"
    | "text-rules"
    | "attribute-rules"
    | "creator-cleaner"
    | "video-skipper"
    | "shortcuts"
    | "appearance-server"
    | "account";

export const SETTINGS_SECTION_ORDER: readonly SettingsSectionId[] = [
    "ui-cleaner",
    "text-rules",
    "attribute-rules",
    "creator-cleaner",
    "video-skipper",
    "shortcuts",
    "appearance-server",
    "account",
];

export type SettingValueKind =
    | "boolean"
    | "number"
    | "string"
    | "string-list"
    | "charging-list"
    | "creator-local-marks"
    | "whitelist-list"
    | "category-selections"
    | "dynamic-sponsor-selections"
    | "sponsor-regex-rules"
    | "keybind"
    | "object";

export interface PortableSettingDef {
    readonly key: string;
    readonly section: SettingsSectionId;
    readonly kind: SettingValueKind;
    readonly labelKey: string;
    readonly defaultLabel: string;
    readonly optionalSecret?: boolean;
}

export const PORTABLE_SETTING_DEFS: readonly PortableSettingDef[] = [
    // UI Cleaner
    { key: "enableUiCleaner", section: "ui-cleaner", kind: "boolean", labelKey: "optionsGroupUiCleaner", defaultLabel: "UI Cleaner" },
    { key: "cleanerHideNavApp", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideNavAppTitle", defaultLabel: "App Download Icon" },
    { key: "cleanerHideNavMatch", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideNavMatchTitle", defaultLabel: "Esports Match Icon" },
    { key: "cleanerHideNavShow", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideNavShowTitle", defaultLabel: "Member Shop / Show Icon" },
    { key: "cleanerHideNavGame", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideNavGameTitle", defaultLabel: "Game Center Icon" },
    { key: "cleanerHideNavLocation", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideNavLocationTitle", defaultLabel: "Event & Promo Entry Icon" },
    { key: "cleanerHideSearchPlaceholder", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideSearchPlaceholderTitle", defaultLabel: "Search Bar Placeholder" },
    { key: "cleanerHideSearchTrending", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideSearchTrendingTitle", defaultLabel: "Search Popover Trending" },
    { key: "cleanerHideFeedAd", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideFeedAdTitle", defaultLabel: "Sponsored Feed Ad Cards" },
    { key: "cleanerHideFeedCheese", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideFeedCheeseTitle", defaultLabel: "Paid Course Cards" },
    { key: "cleanerHideFeedAdCreative", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideFeedAdCreativeTitle", defaultLabel: "Promotional Feed Cards" },
    { key: "cleanerHideVideoAdSmall", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideVideoAdSmallTitle", defaultLabel: "Sidebar Small Ad Cards" },
    { key: "cleanerHideVideoGameSmall", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideVideoGameSmallTitle", defaultLabel: "Sidebar Small Game Cards" },
    { key: "cleanerHideVideoResourceList", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideVideoResourceListTitle", defaultLabel: "Resource List Panel" },
    { key: "cleanerHideVideoCopyright", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideVideoCopyrightTitle", defaultLabel: "Copyright Badge" },
    { key: "cleanerHideVideoVipEntry", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideVideoVipEntryTitle", defaultLabel: "VIP Entry Banner" },
    { key: "cleanerHideVideoNote", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideVideoNoteTitle", defaultLabel: "Video Notes Entry" },
    { key: "cleanerHideVideoPortButton", section: "ui-cleaner", kind: "boolean", labelKey: "bcHideVideoPortButtonTitle", defaultLabel: "Extra Action Button" },
    { key: "cleanerDynamicCompactWidth", section: "ui-cleaner", kind: "boolean", labelKey: "bcDynamicCompactWidthTitle", defaultLabel: "Compact Centered Layout" },
    { key: "cleanerDynamicHideTrending", section: "ui-cleaner", kind: "boolean", labelKey: "bcDynamicHideTrendingTitle", defaultLabel: "Trending Search Sidebar" },
    { key: "cleanerSpaceExpandMoreFilter", section: "ui-cleaner", kind: "boolean", labelKey: "bcSpaceExpandMoreTitle", defaultLabel: "Inline Space Video Filters" },

    // Text Rules
    { key: "enableContentCleaner", section: "text-rules", kind: "boolean", labelKey: "optionsGroupContentCleaner", defaultLabel: "Content Cleaner" },
    { key: "cleanerFilterComments", section: "text-rules", kind: "boolean", labelKey: "bcFilterCommentsTitle", defaultLabel: "Filter Comments" },
    { key: "cleanerFilterStatuses", section: "text-rules", kind: "boolean", labelKey: "bcFilterStatusesTitle", defaultLabel: "Filter Dynamic Feed Posts" },
    { key: "cleanerFilterVideoTitles", section: "text-rules", kind: "boolean", labelKey: "bcFilterVideoTitlesTitle", defaultLabel: "Filter Videos by Title" },
    { key: "cleanerFilterUploaders", section: "text-rules", kind: "boolean", labelKey: "bcFilterUploadersTitle", defaultLabel: "Filter Videos by Uploader" },
    { key: "cleanerCustomCommonPatterns", section: "text-rules", kind: "string-list", labelKey: "bcCommonRulesTitle", defaultLabel: "Common Rules" },
    { key: "cleanerCustomCommentPatterns", section: "text-rules", kind: "string-list", labelKey: "bcGroupComment", defaultLabel: "Comments Rules" },
    { key: "cleanerCustomStatusPatterns", section: "text-rules", kind: "string-list", labelKey: "bcGroupStatus", defaultLabel: "Dynamic Posts Rules" },
    { key: "cleanerCustomVideoPatterns", section: "text-rules", kind: "string-list", labelKey: "bcGroupVideo", defaultLabel: "Video Titles Rules" },
    { key: "cleanerCustomUpPatterns", section: "text-rules", kind: "string-list", labelKey: "bcGroupUp", defaultLabel: "Uploaders Rules" },
    { key: "cleanerTextRulesViewMode", section: "text-rules", kind: "string", labelKey: "bcTextRulesViewModeAria", defaultLabel: "Text Rules View Mode" },

    // Attribute Rules
    { key: "cleanerFilterShortVideos", section: "attribute-rules", kind: "boolean", labelKey: "bcFilterShortVideosTitle", defaultLabel: "Filter Short Videos by Duration" },
    { key: "cleanerMinVideoDuration", section: "attribute-rules", kind: "number", labelKey: "bcMinDurationTitle", defaultLabel: "Minimum Video Duration" },

    // Creator Cleaner (Creator Types & Charge-Only)
    { key: "enableCreatorCleaner", section: "creator-cleaner", kind: "boolean", labelKey: "optionsGroupCreatorCleaner", defaultLabel: "Creator Cleaner" },
    { key: "cleanerEnableCreatorTypes", section: "creator-cleaner", kind: "boolean", labelKey: "bcTabCreatorTypes", defaultLabel: "Creator Types" },
    { key: "cleanerCreatorTypeActions", section: "creator-cleaner", kind: "object", labelKey: "bcSyncSettingCreatorTypeActions", defaultLabel: "Creator Type Actions" },
    { key: "cleanerCreatorTypeMinVotes", section: "creator-cleaner", kind: "number", labelKey: "bcSyncSettingCreatorTypeMinVotes", defaultLabel: "Creator Type Minimum Votes" },
    { key: "cleanerCreatorTypeLocalMarks", section: "creator-cleaner", kind: "creator-local-marks", labelKey: "bcSyncSettingCreatorTypeLocalMarks", defaultLabel: "Personal Creator Type Marks" },
    { key: "cleanerCreatorTypeAllowList", section: "creator-cleaner", kind: "charging-list", labelKey: "bcSyncSettingCreatorTypeAllowList", defaultLabel: "Creator Types Exempt List" },
    { key: "cleanerHideChargingVideos", section: "creator-cleaner", kind: "boolean", labelKey: "bcTabChargingRules", defaultLabel: "Charge-Only Rules" },
    { key: "cleanerChargingListMode", section: "creator-cleaner", kind: "string", labelKey: "bcSyncSettingChargingMode", defaultLabel: "Charge-Only List Mode" },
    { key: "cleanerChargingUpList", section: "creator-cleaner", kind: "charging-list", labelKey: "bcSyncSettingChargingList", defaultLabel: "Charge-Only Creator List" },
    { key: "cleanerChargingPaidAutoAllow", section: "creator-cleaner", kind: "boolean", labelKey: "bcSyncSettingChargingPaidAutoAllow", defaultLabel: "Auto-Allow Paid Creators Until Expiry" },

    // Video Fragments Cleaner & Skipper
    { key: "disableSkipping", section: "video-skipper", kind: "boolean", labelKey: "bcSyncSettingDisableSkipping", defaultLabel: "Pause Video Skipping" },
    { key: "defaultCategory", section: "video-skipper", kind: "string", labelKey: "bcSyncSettingDefaultCategory", defaultLabel: "Default Category" },
    { key: "renderSegmentsAsChapters", section: "video-skipper", kind: "boolean", labelKey: "bcSyncSettingRenderChapters", defaultLabel: "Render Segments as Chapters" },
    { key: "showTimeWithSkips", section: "video-skipper", kind: "boolean", labelKey: "showTimeWithSkips", defaultLabel: "Show Time With Skips Removed" },
    { key: "minDuration", section: "video-skipper", kind: "number", labelKey: "minDuration", defaultLabel: "Minimum Segment Duration" },
    { key: "muteSegments", section: "video-skipper", kind: "boolean", labelKey: "muteSegments", defaultLabel: "Mute Segments" },
    { key: "fullVideoSegments", section: "video-skipper", kind: "boolean", labelKey: "fullVideoSegments", defaultLabel: "Full Video Labels" },
    { key: "fullVideoLabelsOnThumbnailsMode", section: "video-skipper", kind: "number", labelKey: "fullVideoLabelsOnThumbnailsMode", defaultLabel: "Thumbnail Labels for Full-Video Categories" },
    { key: "manualSkipOnFullVideo", section: "video-skipper", kind: "boolean", labelKey: "enableManualSkipOnFullVideo", defaultLabel: "Manual Skip on Full Video" },
    { key: "dontShowNotice", section: "video-skipper", kind: "boolean", labelKey: "showSkipNotice", defaultLabel: "Skip Notice Toggle" },
    { key: "noticeVisibilityMode", section: "video-skipper", kind: "number", labelKey: "noticeVisibilityLabel", defaultLabel: "Skip Notice Appearance" },
    { key: "skipNoticeDuration", section: "video-skipper", kind: "number", labelKey: "skipNoticeDuration", defaultLabel: "Skip Notice Duration" },
    { key: "skipNoticeDurationBefore", section: "video-skipper", kind: "number", labelKey: "skipNoticeDurationBefore", defaultLabel: "Advance Notice Lead Time" },
    { key: "advanceSkipNotice", section: "video-skipper", kind: "boolean", labelKey: "advanceSkipNotice", defaultLabel: "Advance Skip Notice" },
    { key: "audioNotificationOnSkip", section: "video-skipper", kind: "boolean", labelKey: "audioNotification", defaultLabel: "Audio Notification on Skip" },
    { key: "skipSoundVolume", section: "video-skipper", kind: "number", labelKey: "skipSoundVolume", defaultLabel: "Skip Sound Volume" },
    { key: "skipSoundFadeStart", section: "video-skipper", kind: "number", labelKey: "skipSoundFade", defaultLabel: "Skip Sound Fade-Out" },
    { key: "autoSkipOnMusicVideos", section: "video-skipper", kind: "boolean", labelKey: "autoSkipOnMusicVideos", defaultLabel: "Auto-Skip on Music Videos" },
    { key: "skipOnSeekToSegment", section: "video-skipper", kind: "boolean", labelKey: "enableSkipOnSeekToSegment", defaultLabel: "Skip When Seeking Into Segment" },
    { key: "showSegmentNameInChapterBar", section: "video-skipper", kind: "boolean", labelKey: "bcSyncSettingShowSegmentChapterName", defaultLabel: "Show Segment Name in Chapter Bar" },
    { key: "showSegmentFailedToFetchWarning", section: "video-skipper", kind: "boolean", labelKey: "bcSyncSettingFetchWarning", defaultLabel: "Show Fetch Failure Warning" },
    { key: "enableSpeedUp", section: "video-skipper", kind: "boolean", labelKey: "enableSpeedUp", defaultLabel: "Enable Speed-Up Mode" },
    { key: "speedUpPlaybackRate", section: "video-skipper", kind: "number", labelKey: "speedUpPlaybackRate", defaultLabel: "Speed-Up Playback Rate" },
    { key: "skipResumeAction", section: "video-skipper", kind: "string", labelKey: "skipResumeAction", defaultLabel: "Skip Resume Action" },
    { key: "speedUpResumeAction", section: "video-skipper", kind: "string", labelKey: "speedUpResumeAction", defaultLabel: "Speed-Up Resume Action" },
    { key: "enableDanmakuSkip", section: "video-skipper", kind: "boolean", labelKey: "danmakuSkip", defaultLabel: "Danmaku Skip" },
    { key: "enableAutoSkipDanmakuSkip", section: "video-skipper", kind: "boolean", labelKey: "autoSkipDanmakuSkip", defaultLabel: "Auto-Skip Danmaku Timestamps" },
    { key: "enableClickableTimeDanmaku", section: "video-skipper", kind: "boolean", labelKey: "clickableTimeDanmaku", defaultLabel: "Clickable Time Danmaku" },
    { key: "enableMenuDanmakuSkip", section: "video-skipper", kind: "boolean", labelKey: "menuDanmakuSkip", defaultLabel: "Danmaku Context Menu Skip" },
    { key: "danmakuOffsetMatchingRegexPattern", section: "video-skipper", kind: "string", labelKey: "danmakuOffsetMatchingRegexPattern", defaultLabel: "Danmaku Offset Regex" },
    { key: "checkTimeDanmakuSkip", section: "video-skipper", kind: "boolean", labelKey: "checkTimeDanmakuSkip", defaultLabel: "Validate Danmaku Skip Time" },
    { key: "hideVideoPlayerControls", section: "video-skipper", kind: "boolean", labelKey: "showButtons", defaultLabel: "Video Fragments Panel Visibility" },
    { key: "hideInfoButtonPlayerControls", section: "video-skipper", kind: "boolean", labelKey: "playerIconInfo", defaultLabel: "Segments List Button" },
    { key: "hideStartButtonPlayerControls", section: "video-skipper", kind: "boolean", labelKey: "playerIconStart", defaultLabel: "Start / End Controls" },
    { key: "hideUploadButtonPlayerControls", section: "video-skipper", kind: "boolean", labelKey: "playerIconUpload", defaultLabel: "Submit & Chapters Controls" },
    { key: "hideDeleteButtonPlayerControls", section: "video-skipper", kind: "boolean", labelKey: "playerIconDelete", defaultLabel: "Clear Drafts Action" },
    { key: "hideSkipButtonPlayerControls", section: "video-skipper", kind: "boolean", labelKey: "playerIconSkip", defaultLabel: "Jump to Highlight Action" },
    { key: "cleanerFrameStepper", section: "video-skipper", kind: "boolean", labelKey: "bcFrameStepperTitle", defaultLabel: "Frame-by-Frame Keyboard Stepping" },
    { key: "cleanerFrameStepFps", section: "video-skipper", kind: "number", labelKey: "bcFpsAria", defaultLabel: "Frame Step FPS" },
    { key: "categorySelections", section: "video-skipper", kind: "category-selections", labelKey: "bcSyncSettingCategorySelections", defaultLabel: "Segment Category Actions" },
    { key: "barTypes", section: "video-skipper", kind: "object", labelKey: "bcSyncSettingBarColors", defaultLabel: "Progress Bar Colors" },
    { key: "whitelistedChannels", section: "video-skipper", kind: "whitelist-list", labelKey: "optionsItemChannelWhitelist", defaultLabel: "Channel Whitelist" },
    { key: "dynamicSponsorBlock", section: "video-skipper", kind: "boolean", labelKey: "dynamicSponsorBlock", defaultLabel: "Dynamic Feed Sponsor Detection" },
    { key: "dynamicSpaceSponsorBlocker", section: "video-skipper", kind: "boolean", labelKey: "dynamicSpaceSponsorBlocker", defaultLabel: "Space Dynamic Sponsor Detection" },
    { key: "commentSponsorBlock", section: "video-skipper", kind: "boolean", labelKey: "commentSponsorBlock", defaultLabel: "Comment Sponsor Detection" },
    { key: "commentSponsorReplyBlock", section: "video-skipper", kind: "boolean", labelKey: "commentSponsorReplyBlock", defaultLabel: "Comment Reply Sponsor Detection" },
    { key: "dynamicAndCommentSponsorBlocker", section: "video-skipper", kind: "boolean", labelKey: "dynamicAndCommentSponsorBlocker", defaultLabel: "Dynamic & Comment Sponsor Blocker" },
    { key: "dynamicAndCommentSponsorWhitelistedChannels", section: "video-skipper", kind: "boolean", labelKey: "dynamicAndCommentSponsorWhitelistedChannels", defaultLabel: "Whitelisted Channels for Sponsor Blocker" },
    { key: "dynamicAndCommentSponsorRegexFlags", section: "video-skipper", kind: "string", labelKey: "dynamicAndCommentSponsorRegexFlags", defaultLabel: "Sponsor Regex Flags" },
    { key: "dynamicAndCommentSponsorRegexPatternKeywordNumber", section: "video-skipper", kind: "number", labelKey: "dynamicAndCommentSponsorRegexPatternKeywordNumber", defaultLabel: "Sponsor Regex Keyword Threshold" },
    { key: "dynamicAndCommentSponsorRegexUserRules", section: "video-skipper", kind: "sponsor-regex-rules", labelKey: "bcSyncSettingSponsorRegexRules", defaultLabel: "Custom Sponsor Regex Rules" },
    { key: "dynamicSponsorSelections", section: "video-skipper", kind: "dynamic-sponsor-selections", labelKey: "bcSyncSettingDynamicSponsorSelections", defaultLabel: "Dynamic Sponsor Actions" },
    { key: "dynamicSponsorTypes", section: "video-skipper", kind: "object", labelKey: "bcSyncSettingDynamicSponsorColors", defaultLabel: "Dynamic Sponsor Badge Colors" },

    // Shortcuts
    { key: "skipKeybind", section: "shortcuts", kind: "keybind", labelKey: "setSkipShortcut", defaultLabel: "Skip segment" },
    { key: "skipToHighlightKeybind", section: "shortcuts", kind: "keybind", labelKey: "setSkipToPoiShortcut", defaultLabel: "Skip to highlight" },
    { key: "startSponsorKeybind", section: "shortcuts", kind: "keybind", labelKey: "setStartSponsorShortcut", defaultLabel: "Start/stop segment" },
    { key: "submitKeybind", section: "shortcuts", kind: "keybind", labelKey: "setOpenSubmissionMenuKeybind", defaultLabel: "Open submission menu" },
    { key: "actuallySubmitKeybind", section: "shortcuts", kind: "keybind", labelKey: "setSubmitKeybind", defaultLabel: "Submit segments" },
    { key: "previewKeybind", section: "shortcuts", kind: "keybind", labelKey: "setPreviewKeybind", defaultLabel: "Preview segment" },
    { key: "nextFrameKeybind", section: "shortcuts", kind: "keybind", labelKey: "nextFrameKeybind", defaultLabel: "Next frame" },
    { key: "previousFrameKeybind", section: "shortcuts", kind: "keybind", labelKey: "previousFrameKeybind", defaultLabel: "Previous frame" },
    { key: "closeSkipNoticeKeybind", section: "shortcuts", kind: "keybind", labelKey: "setCloseSkipNoticeKeybind", defaultLabel: "Close skip notice" },

    // Appearance, Server & Advanced
    { key: "language", section: "appearance-server", kind: "string", labelKey: "languageAriaLabel", defaultLabel: "Display language" },
    { key: "themeMode", section: "appearance-server", kind: "string", labelKey: "themeAriaLabel", defaultLabel: "Appearance theme" },
    { key: "darkMode", section: "appearance-server", kind: "boolean", labelKey: "bcSyncSettingDarkMode", defaultLabel: "Dark Mode (Legacy Flag)" },
    { key: "serverAddress", section: "appearance-server", kind: "string", labelKey: "customServerAddress", defaultLabel: "Primary Server Address" },
    { key: "mirrorServerAddresses", section: "appearance-server", kind: "string-list", labelKey: "mirrorServerAddresses", defaultLabel: "Mirror Server Addresses" },
    { key: "serverPreferences", section: "appearance-server", kind: "object", labelKey: "bcSyncSettingServerPrefs", defaultLabel: "Server Node Preferences" },
    { key: "enableCache", section: "appearance-server", kind: "boolean", labelKey: "enableCache", defaultLabel: "Enable Segment Cache" },
    { key: "cleanerDebugLog", section: "appearance-server", kind: "boolean", labelKey: "bcDebugLogTitle", defaultLabel: "Cleaner Debug Logging" },
    { key: "forceChannelCheck", section: "appearance-server", kind: "boolean", labelKey: "forceChannelCheck", defaultLabel: "Force Channel Check" },
    { key: "checkForUnlistedVideos", section: "appearance-server", kind: "boolean", labelKey: "bcSyncSettingCheckUnlisted", defaultLabel: "Check Unlisted Videos" },
    { key: "trackViewCount", section: "appearance-server", kind: "boolean", labelKey: "enableViewTracking", defaultLabel: "Enable Skip Count Tracking" },
    { key: "trackViewCountInPrivate", section: "appearance-server", kind: "boolean", labelKey: "enableViewTrackingInPrivate", defaultLabel: "Enable Skip Count Tracking in Private Tabs" },
    { key: "trackDownvotes", section: "appearance-server", kind: "boolean", labelKey: "enableTrackDownvotes", defaultLabel: "Store Segment Downvotes" },
    { key: "trackDownvotesInPrivate", section: "appearance-server", kind: "boolean", labelKey: "enableTrackDownvotesInPrivate", defaultLabel: "Store Segment Downvotes in Private Tabs" },
    { key: "allowScrollingToEdit", section: "appearance-server", kind: "boolean", labelKey: "allowScrollingToEdit", defaultLabel: "Allow Scroll Wheel Editing" },
    { key: "showShortcutPopover", section: "appearance-server", kind: "boolean", labelKey: "bcSyncSettingShortcutPopover", defaultLabel: "Show Shortcut Popover" },
    { key: "showCategoryGuidelines", section: "appearance-server", kind: "boolean", labelKey: "showCategoryGuidelines", defaultLabel: "Show Category Guidelines" },

    // Account Identity (Opt-in)
    { key: "userID", section: "account", kind: "string", labelKey: "bcSyncSettingUserId", defaultLabel: "Anonymous User ID", optionalSecret: true },
];

const PORTABLE_DEF_BY_KEY = new Map<string, PortableSettingDef>(
    PORTABLE_SETTING_DEFS.map((def) => [def.key, def])
);

export function getPortableSettingDef(key: string): PortableSettingDef | undefined {
    return PORTABLE_DEF_BY_KEY.get(key);
}

export function isCloudBackupStorageKey(key: string): boolean {
    return key === CLOUD_BACKUP_META_KEY || key.startsWith(CLOUD_BACKUP_CHUNK_PREFIX);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function clonePlainValue<T>(value: T): T {
    if (value === null || typeof value !== "object") {
        return value;
    }
    if (typeof structuredClone === "function") {
        return structuredClone(value);
    }
    return JSON.parse(JSON.stringify(value));
}

function canonicalizeValue(value: unknown): unknown {
    if (value === null || typeof value !== "object") {
        return value;
    }
    if (Array.isArray(value)) {
        return value.map((item) => canonicalizeValue(item));
    }
    const sorted: Record<string, unknown> = {};
    const keys = Object.keys(value).sort();
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const entryValue = Reflect.get(value, key);
        if (entryValue !== undefined) {
            sorted[key] = canonicalizeValue(entryValue);
        }
    }
    return sorted;
}

export function canonicalJsonStringify(value: unknown): string {
    return JSON.stringify(canonicalizeValue(value));
}

export function canonicalJsonEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) {
        return true;
    }
    if (a === undefined || b === undefined) {
        return a === b;
    }
    return canonicalJsonStringify(a) === canonicalJsonStringify(b);
}

export function utf8ByteLength(text: string): number {
    if (typeof TextEncoder !== "undefined") {
        return new TextEncoder().encode(text).length;
    }
    let bytes = 0;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code < 0x80) {
            bytes += 1;
        } else if (code < 0x800) {
            bytes += 2;
        } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
            bytes += 4;
            i += 1;
        } else {
            bytes += 3;
        }
    }
    return bytes;
}

export function computeFnv1aHex(text: string): string {
    const encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
    const bytes = encoder ? encoder.encode(text) : null;
    let hash = 0x811c9dc5;
    if (bytes) {
        for (let i = 0; i < bytes.length; i++) {
            hash ^= bytes[i];
            hash = Math.imul(hash, 0x01000193);
        }
    } else {
        for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193);
        }
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
}

function sanitizeStringList(raw: unknown): string[] | null {
    if (!Array.isArray(raw)) {
        return null;
    }
    const seen = new Set<string>();
    const out: string[] = [];
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (typeof item !== "string") {
            continue;
        }
        const trimmed = item.trim();
        if (!trimmed || seen.has(trimmed)) {
            continue;
        }
        seen.add(trimmed);
        out.push(trimmed);
    }
    return out;
}

interface ChargingLikeEntry {
    id: string;
    name: string;
}

function sanitizeChargingList(raw: unknown): ChargingLikeEntry[] | null {
    if (!Array.isArray(raw)) {
        return null;
    }
    const out: ChargingLikeEntry[] = [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!isRecord(item)) {
            continue;
        }
        const id = typeof item.id === "string" ? item.id.trim().slice(0, 32) : "";
        const name = typeof item.name === "string" ? item.name.trim().slice(0, 100) : "";
        if (!id && !name) {
            continue;
        }
        if (id && seenIds.has(id)) {
            continue;
        }
        const lowerName = name.toLowerCase();
        if (!id && lowerName && seenNames.has(lowerName)) {
            continue;
        }
        if (id) {
            seenIds.add(id);
        }
        if (lowerName) {
            seenNames.add(lowerName);
        }
        out.push({ id, name: name || `UID ${id}` });
    }
    return out;
}

const VALID_CREATOR_TYPES_SET = new Set<string>([
    "marketing",
    "ai_slop",
    "clickbait",
    "reuploader",
    "heavy_ad",
    "drama",
    "nsfw_bait",
]);
const VALID_CREATOR_UID_RE = /^\d{1,20}$/;

function sanitizeCreatorLocalMarks(
    raw: unknown
): Array<{ creatorId: string; creatorName: string; creatorType: string; vote: 1 | -1; updatedAt: number }> | null {
    if (!Array.isArray(raw)) {
        return null;
    }
    const byKey = new Map<
        string,
        { creatorId: string; creatorName: string; creatorType: string; vote: 1 | -1; updatedAt: number }
    >();
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!isRecord(item)) {
            continue;
        }
        const creatorId = typeof item.creatorId === "string" ? item.creatorId.trim() : "";
        const creatorType = typeof item.creatorType === "string" ? item.creatorType.trim() : "";
        if (!VALID_CREATOR_UID_RE.test(creatorId) || !VALID_CREATOR_TYPES_SET.has(creatorType)) {
            continue;
        }
        const vote: 1 | -1 = item.vote === -1 ? -1 : 1;
        const creatorName =
            typeof item.creatorName === "string" && item.creatorName.trim()
                ? item.creatorName.trim().slice(0, 80)
                : `UID ${creatorId}`;
        const updatedAt =
            typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt) && item.updatedAt > 0
                ? Math.round(item.updatedAt)
                : 0;
        const key = `${creatorId}|${creatorType}`;
        const existing = byKey.get(key);
        if (!existing || updatedAt >= existing.updatedAt) {
            byKey.set(key, { creatorId, creatorName, creatorType, vote, updatedAt });
        }
    }
    return Array.from(byKey.values());
}

function sanitizeWhitelistList(raw: unknown): Array<{ id: string; name: string }> | null {
    if (!Array.isArray(raw)) {
        return null;
    }
    const seen = new Set<string>();
    const out: Array<{ id: string; name: string }> = [];
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (typeof item === "string") {
            const id = item.trim();
            if (!id || seen.has(id)) {
                continue;
            }
            seen.add(id);
            out.push({ id, name: `UID ${id}` });
            continue;
        }
        if (!isRecord(item)) {
            continue;
        }
        const id = typeof item.id === "string" ? item.id.trim() : "";
        if (!id || seen.has(id)) {
            continue;
        }
        const name = typeof item.name === "string" && item.name.trim() ? item.name.trim() : `UID ${id}`;
        seen.add(id);
        out.push({ id, name });
    }
    return out;
}

function sanitizeCategorySelections(raw: unknown): Array<{ name: string; option: number }> | null {
    if (!Array.isArray(raw)) {
        return null;
    }
    const seen = new Set<string>();
    const out: Array<{ name: string; option: number }> = [];
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!isRecord(item)) {
            continue;
        }
        const name = typeof item.name === "string" ? item.name.trim() : "";
        const option = typeof item.option === "number" && Number.isFinite(item.option) ? item.option : null;
        if (!name || option === null || seen.has(name)) {
            continue;
        }
        seen.add(name);
        out.push({ name, option });
    }
    return out;
}

function sanitizeSponsorRegexRules(raw: unknown): Array<Record<string, unknown>> | null {
    if (!Array.isArray(raw)) {
        return null;
    }
    const seen = new Set<string>();
    const out: Array<Record<string, unknown>> = [];
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!isRecord(item)) {
            continue;
        }
        const id = typeof item.id === "string" ? item.id.trim() : "";
        const pattern = typeof item.pattern === "string" ? item.pattern : "";
        if (!id || !pattern || seen.has(id)) {
            continue;
        }
        seen.add(id);
        out.push(clonePlainValue(item));
    }
    return out;
}

function sanitizeKeybind(raw: unknown): Record<string, unknown> | null | undefined {
    if (raw === null) {
        return null;
    }
    if (!isRecord(raw)) {
        return undefined;
    }
    const keyVal = raw.key === null || typeof raw.key === "string" ? raw.key : undefined;
    if (keyVal === undefined) {
        return undefined;
    }
    const out: Record<string, unknown> = { key: keyVal };
    if (raw.code === null || typeof raw.code === "string") {
        out.code = raw.code;
    }
    if (typeof raw.ctrl === "boolean") {
        out.ctrl = raw.ctrl;
    }
    if (typeof raw.alt === "boolean") {
        out.alt = raw.alt;
    }
    if (typeof raw.shift === "boolean") {
        out.shift = raw.shift;
    }
    return out;
}

export function sanitizePortableSettingValue(
    def: PortableSettingDef,
    raw: unknown
): { valid: true; value: unknown } | { valid: false } {
    switch (def.kind) {
        case "boolean":
            if (typeof raw === "boolean") {
                return { valid: true, value: raw };
            }
            return { valid: false };
        case "number":
            if (typeof raw === "number" && Number.isFinite(raw)) {
                return { valid: true, value: raw };
            }
            return { valid: false };
        case "string":
            if (def.optionalSecret && raw === null) {
                return { valid: true, value: null };
            }
            if (typeof raw === "string") {
                return { valid: true, value: raw };
            }
            return { valid: false };
        case "string-list": {
            const list = sanitizeStringList(raw);
            if (list !== null) {
                return { valid: true, value: list };
            }
            return { valid: false };
        }
        case "charging-list": {
            const list = sanitizeChargingList(raw);
            if (list !== null) {
                return { valid: true, value: list };
            }
            return { valid: false };
        }
        case "creator-local-marks": {
            const list = sanitizeCreatorLocalMarks(raw);
            if (list !== null) {
                return { valid: true, value: list };
            }
            return { valid: false };
        }
        case "whitelist-list": {
            const list = sanitizeWhitelistList(raw);
            if (list !== null) {
                return { valid: true, value: list };
            }
            return { valid: false };
        }
        case "category-selections":
        case "dynamic-sponsor-selections": {
            const list = sanitizeCategorySelections(raw);
            if (list !== null) {
                return { valid: true, value: list };
            }
            return { valid: false };
        }
        case "sponsor-regex-rules": {
            const list = sanitizeSponsorRegexRules(raw);
            if (list !== null) {
                return { valid: true, value: list };
            }
            return { valid: false };
        }
        case "keybind": {
            const kb = sanitizeKeybind(raw);
            if (kb !== undefined) {
                return { valid: true, value: kb };
            }
            return { valid: false };
        }
        case "object":
            if (isRecord(raw)) {
                return { valid: true, value: clonePlainValue(raw) };
            }
            return { valid: false };
        default:
            return assertNever(def.kind);
    }
}

export function extractPortableSettings(
    readValue: (key: string) => unknown,
    options: { includeUserId?: boolean } = {}
): Record<string, unknown> {
    const includeUserId = Boolean(options.includeUserId);
    const out: Record<string, unknown> = {};
    for (let i = 0; i < PORTABLE_SETTING_DEFS.length; i++) {
        const def = PORTABLE_SETTING_DEFS[i];
        if (def.optionalSecret && !includeUserId) {
            continue;
        }
        const raw = readValue(def.key);
        if (raw === undefined) {
            continue;
        }
        const sanitized = sanitizePortableSettingValue(def, raw);
        if (sanitized.valid) {
            out[def.key] = sanitized.value;
        }
    }
    return out;
}

export type BackupEnvelopeSource = "json-export" | "chrome-cloud";

export interface SettingsBackupEnvelope {
    app: typeof SETTINGS_BACKUP_APP_ID;
    schemaVersion: typeof SETTINGS_BACKUP_SCHEMA_VERSION;
    exportedAt: string;
    extensionVersion: string;
    source: BackupEnvelopeSource;
    includesUserId: boolean;
    settings: Record<string, unknown>;
}

export function buildSettingsBackupEnvelope(params: {
    settings: Record<string, unknown>;
    extensionVersion: string;
    source: BackupEnvelopeSource;
    includesUserId: boolean;
    exportedAt?: string;
}): SettingsBackupEnvelope {
    const sanitized = extractPortableSettings((key) => params.settings[key], {
        includeUserId: params.includesUserId,
    });
    return {
        app: SETTINGS_BACKUP_APP_ID,
        schemaVersion: SETTINGS_BACKUP_SCHEMA_VERSION,
        exportedAt: params.exportedAt ?? new Date().toISOString(),
        extensionVersion: params.extensionVersion || "0.0.0",
        source: params.source,
        includesUserId: params.includesUserId && "userID" in sanitized,
        settings: sanitized,
    };
}

export type ParseBackupResult =
    | {
          ok: true;
          envelope: SettingsBackupEnvelope;
          acceptedKeyCount: number;
          ignoredKeyCount: number;
      }
    | {
          ok: false;
          error: string;
      };

export function parseSettingsBackupJson(rawText: string): ParseBackupResult {
    const trimmed = typeof rawText === "string" ? rawText.trim() : "";
    if (!trimmed) {
        return { ok: false, error: "Backup JSON is empty." };
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(trimmed);
    } catch {
        return { ok: false, error: "Invalid JSON syntax." };
    }
    if (!isRecord(parsed)) {
        return { ok: false, error: "Backup root must be a JSON object." };
    }

    let rawSettings: Record<string, unknown>;
    let exportedAt = new Date().toISOString();
    let extensionVersion = "unknown";
    let source: BackupEnvelopeSource = "json-export";

    if (isRecord(parsed.settings)) {
        if (typeof parsed.app === "string" && parsed.app !== SETTINGS_BACKUP_APP_ID) {
            return { ok: false, error: `Unsupported backup app "${parsed.app}".` };
        }
        if (
            typeof parsed.schemaVersion === "number" &&
            parsed.schemaVersion > SETTINGS_BACKUP_SCHEMA_VERSION
        ) {
            return {
                ok: false,
                error: `Backup schema v${parsed.schemaVersion} is newer than supported v${SETTINGS_BACKUP_SCHEMA_VERSION}.`,
            };
        }
        rawSettings = parsed.settings;
        if (typeof parsed.exportedAt === "string" && parsed.exportedAt.trim()) {
            exportedAt = parsed.exportedAt;
        }
        if (typeof parsed.extensionVersion === "string" && parsed.extensionVersion.trim()) {
            extensionVersion = parsed.extensionVersion;
        }
        if (parsed.source === "chrome-cloud" || parsed.source === "json-export") {
            source = parsed.source;
        }
    } else {
        // Also accept raw chrome.storage.sync.get(null) dumps seamlessly.
        rawSettings = parsed;
    }

    const sanitized: Record<string, unknown> = {};
    let acceptedKeyCount = 0;
    let ignoredKeyCount = 0;

    for (const [key, value] of Object.entries(rawSettings)) {
        const def = getPortableSettingDef(key);
        if (!def) {
            ignoredKeyCount += 1;
            continue;
        }
        const check = sanitizePortableSettingValue(def, value);
        if (check.valid) {
            sanitized[key] = check.value;
            acceptedKeyCount += 1;
        } else {
            ignoredKeyCount += 1;
        }
    }

    if (acceptedKeyCount === 0) {
        return { ok: false, error: "No valid Bili-Cleaner settings found in JSON." };
    }

    return {
        ok: true,
        envelope: {
            app: SETTINGS_BACKUP_APP_ID,
            schemaVersion: SETTINGS_BACKUP_SCHEMA_VERSION,
            exportedAt,
            extensionVersion,
            source,
            includesUserId: "userID" in sanitized && typeof sanitized.userID === "string" && sanitized.userID.length > 0,
            settings: sanitized,
        },
        acceptedKeyCount,
        ignoredKeyCount,
    };
}

export interface CloudBackupMeta {
    schemaVersion: typeof SETTINGS_BACKUP_SCHEMA_VERSION;
    updatedAt: string;
    extensionVersion: string;
    chunkCount: number;
    totalBytes: number;
    includesUserId: boolean;
    settingCount: number;
    checksum: string;
}

export function isValidCloudBackupMeta(value: unknown): value is CloudBackupMeta {
    if (!isRecord(value)) {
        return false;
    }
    return (
        value.schemaVersion === SETTINGS_BACKUP_SCHEMA_VERSION &&
        typeof value.updatedAt === "string" &&
        typeof value.extensionVersion === "string" &&
        typeof value.chunkCount === "number" &&
        Number.isInteger(value.chunkCount) &&
        value.chunkCount >= 1 &&
        value.chunkCount <= MAX_CLOUD_CHUNKS &&
        typeof value.totalBytes === "number" &&
        Number.isFinite(value.totalBytes) &&
        value.totalBytes > 0 &&
        typeof value.includesUserId === "boolean" &&
        typeof value.settingCount === "number" &&
        Number.isInteger(value.settingCount) &&
        value.settingCount >= 0 &&
        typeof value.checksum === "string" &&
        value.checksum.length === 8
    );
}

export function getCloudChunkKey(index: number): string {
    return `${CLOUD_BACKUP_CHUNK_PREFIX}${index}`;
}

export type ChunkCloudResult =
    | {
          ok: true;
          meta: CloudBackupMeta;
          storageEntries: Record<string, unknown>;
      }
    | {
          ok: false;
          error: string;
      };

/**
 * Split a serialized SettingsBackupEnvelope into UTF-8 byte-safe chunks that stay
 * strictly below chrome.storage.sync's 8 KB per-item quota and 100 KB total quota.
 */
export function chunkCloudBackupEnvelope(
    envelope: SettingsBackupEnvelope,
    maxItemBytes: number = CLOUD_CHUNK_MAX_ITEM_BYTES
): ChunkCloudResult {
    const jsonText = JSON.stringify(envelope);
    const chunks: string[] = [];
    let cursor = 0;

    while (cursor < jsonText.length) {
        const chunkKey = getCloudChunkKey(chunks.length);
        const keyBytes = utf8ByteLength(chunkKey);
        const budget = Math.max(512, maxItemBytes - keyBytes);

        let low = 1;
        let high = Math.min(jsonText.length - cursor, budget);
        let best = 1;

        while (low <= high) {
            let mid = Math.floor((low + high) / 2);
            // Avoid splitting a UTF-16 surrogate pair across chunk boundaries.
            if (cursor + mid < jsonText.length) {
                const prevCode = jsonText.charCodeAt(cursor + mid - 1);
                if (prevCode >= 0xd800 && prevCode <= 0xdbff) {
                    if (mid > 1) {
                        mid -= 1;
                    } else if (cursor + mid + 1 <= jsonText.length) {
                        mid += 1;
                    }
                }
            }
            const slice = jsonText.slice(cursor, cursor + mid);
            const encodedBytes = utf8ByteLength(JSON.stringify(slice));
            if (encodedBytes <= budget) {
                best = mid;
                low = mid + 1;
            } else {
                high = mid - 1;
            }
        }

        const slice = jsonText.slice(cursor, cursor + best);
        chunks.push(slice);
        cursor += best;

        if (chunks.length > MAX_CLOUD_CHUNKS) {
            return {
                ok: false,
                error: "Settings snapshot exceeds Chrome Cloud storage capacity.",
            };
        }
    }

    const totalBytes = utf8ByteLength(jsonText);
    const meta: CloudBackupMeta = {
        schemaVersion: SETTINGS_BACKUP_SCHEMA_VERSION,
        updatedAt: envelope.exportedAt,
        extensionVersion: envelope.extensionVersion,
        chunkCount: chunks.length,
        totalBytes,
        includesUserId: envelope.includesUserId,
        settingCount: Object.keys(envelope.settings).length,
        checksum: computeFnv1aHex(jsonText),
    };

    const storageEntries: Record<string, unknown> = {
        [CLOUD_BACKUP_META_KEY]: meta,
    };
    for (let i = 0; i < chunks.length; i++) {
        storageEntries[getCloudChunkKey(i)] = chunks[i];
    }

    return { ok: true, meta, storageEntries };
}

export type ReassembleCloudResult =
    | {
          ok: true;
          meta: CloudBackupMeta;
          envelope: SettingsBackupEnvelope;
      }
    | {
          ok: false;
          empty: boolean;
          error: string;
      };

export function reassembleCloudBackup(rawSyncItems: Record<string, unknown>): ReassembleCloudResult {
    const rawMeta = rawSyncItems[CLOUD_BACKUP_META_KEY];
    if (rawMeta === undefined || rawMeta === null) {
        return { ok: false, empty: true, error: "No Chrome Cloud snapshot found." };
    }
    if (!isValidCloudBackupMeta(rawMeta)) {
        return { ok: false, empty: false, error: "Chrome Cloud snapshot metadata is corrupted." };
    }

    const parts: string[] = [];
    for (let i = 0; i < rawMeta.chunkCount; i++) {
        const part = rawSyncItems[getCloudChunkKey(i)];
        if (typeof part !== "string") {
            return {
                ok: false,
                empty: false,
                error: "Chrome Cloud snapshot is incomplete (still syncing or damaged).",
            };
        }
        parts.push(part);
    }

    const joined = parts.join("");
    if (computeFnv1aHex(joined) !== rawMeta.checksum) {
        return {
            ok: false,
            empty: false,
            error: "Chrome Cloud snapshot checksum mismatch (sync may still be in progress).",
        };
    }

    const parsed = parseSettingsBackupJson(joined);
    if (parsed.ok === false) {
        return { ok: false, empty: false, error: parsed.error };
    }

    return { ok: true, meta: rawMeta, envelope: parsed.envelope };
}

export type MergeEntryStatus = "conflict" | "auto-merged" | "incoming-only" | "local-only";
export type MergeChoice = "local" | "incoming" | "merged" | "unresolved";

export interface ListMergeDetails {
    mergedValue: unknown[];
    hasItemConflict: boolean;
    localAdded: string[];
    localRemoved: string[];
    incomingAdded: string[];
    incomingRemoved: string[];
    conflictingItems: string[];
}

export interface MergeDiffEntry {
    key: string;
    section: SettingsSectionId;
    kind: SettingValueKind;
    labelKey: string;
    defaultLabel: string;
    status: MergeEntryStatus;
    defaultChoice: MergeChoice;
    canMerge: boolean;
    baseValue: unknown;
    localValue: unknown;
    incomingValue: unknown;
    mergedValue?: unknown;
    listDetails?: ListMergeDetails;
}

export interface ThreeWayMergePlan {
    entries: MergeDiffEntry[];
    unchangedCount: number;
    conflictCount: number;
    autoMergedCount: number;
    incomingOnlyCount: number;
    localOnlyCount: number;
}

function getListItemIdentityAndLabel(kind: SettingValueKind, item: unknown): { id: string; label: string } | null {
    switch (kind) {
        case "string-list":
            if (typeof item === "string" && item.trim()) {
                const trimmed = item.trim();
                return { id: trimmed, label: trimmed };
            }
            return null;
        case "charging-list":
            if (isRecord(item)) {
                const id = typeof item.id === "string" ? item.id.trim() : "";
                const name = typeof item.name === "string" ? item.name.trim() : "";
                if (!id && !name) {
                    return null;
                }
                const key = id ? `id:${id}` : `name:${name.toLowerCase()}`;
                const label = id && name && name !== `UID ${id}` ? `${name} (${id})` : name || `UID ${id}`;
                return { id: key, label };
            }
            return null;
        case "creator-local-marks":
            if (isRecord(item)) {
                const creatorId = typeof item.creatorId === "string" ? item.creatorId.trim() : "";
                const creatorType = typeof item.creatorType === "string" ? item.creatorType.trim() : "";
                if (!creatorId || !creatorType) {
                    return null;
                }
                const name =
                    typeof item.creatorName === "string" && item.creatorName.trim()
                        ? item.creatorName.trim()
                        : `UID ${creatorId}`;
                const sign = item.vote === -1 ? "-" : "+";
                return { id: `${creatorId}|${creatorType}`, label: `${name} (${sign}${creatorType})` };
            }
            return null;
        case "whitelist-list":
            if (isRecord(item) && typeof item.id === "string" && item.id.trim()) {
                const id = item.id.trim();
                const name = typeof item.name === "string" && item.name.trim() ? item.name.trim() : `UID ${id}`;
                return { id, label: name !== `UID ${id}` ? `${name} (${id})` : name };
            }
            return null;
        case "category-selections":
        case "dynamic-sponsor-selections":
            if (isRecord(item) && typeof item.name === "string" && item.name.trim()) {
                const name = item.name.trim();
                return { id: name, label: name };
            }
            return null;
        case "sponsor-regex-rules":
            if (isRecord(item) && typeof item.id === "string" && item.id.trim()) {
                const id = item.id.trim();
                const pat = typeof item.pattern === "string" && item.pattern.trim() ? item.pattern.trim() : id;
                return { id, label: pat.length > 36 ? `${pat.slice(0, 35)}...` : pat };
            }
            return null;
        case "boolean":
        case "number":
        case "string":
        case "keybind":
        case "object":
            return null;
        default:
            return assertNever(kind);
    }
}

export function isMergeableListKind(kind: SettingValueKind): boolean {
    switch (kind) {
        case "string-list":
        case "charging-list":
        case "creator-local-marks":
        case "whitelist-list":
        case "category-selections":
        case "dynamic-sponsor-selections":
        case "sponsor-regex-rules":
            return true;
        case "boolean":
        case "number":
        case "string":
        case "keybind":
        case "object":
            return false;
        default:
            return assertNever(kind);
    }
}

function indexListItems(
    kind: SettingValueKind,
    raw: unknown
): { order: string[]; map: Map<string, { value: unknown; label: string }> } {
    const order: string[] = [];
    const map = new Map<string, { value: unknown; label: string }>();
    if (!Array.isArray(raw)) {
        return { order, map };
    }
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        const meta = getListItemIdentityAndLabel(kind, item);
        if (!meta || map.has(meta.id)) {
            continue;
        }
        order.push(meta.id);
        map.set(meta.id, { value: clonePlainValue(item), label: meta.label });
    }
    return { order, map };
}

export function computeThreeWayListMerge(
    kind: SettingValueKind,
    baseVal: unknown,
    localVal: unknown,
    incomingVal: unknown
): ListMergeDetails {
    const baseIdx = indexListItems(kind, baseVal);
    const localIdx = indexListItems(kind, localVal);
    const incomingIdx = indexListItems(kind, incomingVal);

    const localAdded: string[] = [];
    const localRemoved: string[] = [];
    const incomingAdded: string[] = [];
    const incomingRemoved: string[] = [];
    const conflictingItems: string[] = [];

    for (let i = 0; i < localIdx.order.length; i++) {
        const id = localIdx.order[i];
        if (!baseIdx.map.has(id)) {
            const entry = localIdx.map.get(id);
            if (entry) {
                localAdded.push(entry.label);
            }
        }
    }
    for (let i = 0; i < baseIdx.order.length; i++) {
        const id = baseIdx.order[i];
        const baseEntry = baseIdx.map.get(id);
        if (!baseEntry) {
            continue;
        }
        if (!localIdx.map.has(id)) {
            localRemoved.push(baseEntry.label);
        }
        if (!incomingIdx.map.has(id)) {
            incomingRemoved.push(baseEntry.label);
        }
    }
    for (let i = 0; i < incomingIdx.order.length; i++) {
        const id = incomingIdx.order[i];
        if (!baseIdx.map.has(id)) {
            const entry = incomingIdx.map.get(id);
            if (entry) {
                incomingAdded.push(entry.label);
            }
        }
    }

    const mergedIds: string[] = [];
    const seenIds = new Set<string>();
    const addUniqueId = (id: string) => {
        if (!seenIds.has(id)) {
            seenIds.add(id);
            mergedIds.push(id);
        }
    };
    for (let i = 0; i < localIdx.order.length; i++) {
        addUniqueId(localIdx.order[i]);
    }
    for (let i = 0; i < incomingIdx.order.length; i++) {
        addUniqueId(incomingIdx.order[i]);
    }

    const mergedValue: unknown[] = [];
    for (let i = 0; i < mergedIds.length; i++) {
        const id = mergedIds[i];
        const baseItem = baseIdx.map.get(id);
        const localItem = localIdx.map.get(id);
        const incomingItem = incomingIdx.map.get(id);

        if (localItem && incomingItem) {
            if (canonicalJsonEqual(localItem.value, incomingItem.value)) {
                mergedValue.push(clonePlainValue(localItem.value));
            } else if (baseItem && canonicalJsonEqual(localItem.value, baseItem.value)) {
                mergedValue.push(clonePlainValue(incomingItem.value));
            } else if (baseItem && canonicalJsonEqual(incomingItem.value, baseItem.value)) {
                mergedValue.push(clonePlainValue(localItem.value));
            } else {
                conflictingItems.push(localItem.label);
                mergedValue.push(clonePlainValue(incomingItem.value));
            }
        } else if (localItem && !incomingItem) {
            if (baseItem) {
                // Present in Base & Local, deleted in Incoming.
                if (!canonicalJsonEqual(localItem.value, baseItem.value)) {
                    // Modified locally and deleted in Incoming -> conflict, keep local in preview.
                    conflictingItems.push(localItem.label);
                    mergedValue.push(clonePlainValue(localItem.value));
                }
                // Otherwise clean deletion from Incoming -> omit from 3-way merged list.
            } else {
                // Added locally -> keep.
                mergedValue.push(clonePlainValue(localItem.value));
            }
        } else if (!localItem && incomingItem) {
            if (baseItem) {
                // Present in Base & Incoming, deleted locally.
                if (!canonicalJsonEqual(incomingItem.value, baseItem.value)) {
                    // Deleted locally and modified in Incoming -> conflict, keep incoming in preview.
                    conflictingItems.push(incomingItem.label);
                    mergedValue.push(clonePlainValue(incomingItem.value));
                }
                // Otherwise clean local deletion -> omit from 3-way merged list.
            } else {
                // Added in Incoming -> include.
                mergedValue.push(clonePlainValue(incomingItem.value));
            }
        }
    }

    return {
        mergedValue,
        hasItemConflict: conflictingItems.length > 0,
        localAdded,
        localRemoved,
        incomingAdded,
        incomingRemoved,
        conflictingItems,
    };
}

const STATUS_SORT_WEIGHT: Record<MergeEntryStatus, number> = {
    conflict: 0,
    "auto-merged": 1,
    "incoming-only": 2,
    "local-only": 3,
};

export function computeThreeWayMerge(params: {
    base: Record<string, unknown>;
    local: Record<string, unknown>;
    incoming: Record<string, unknown>;
    defaults: Record<string, unknown>;
}): ThreeWayMergePlan {
    const entries: MergeDiffEntry[] = [];
    let unchangedCount = 0;
    let conflictCount = 0;
    let autoMergedCount = 0;
    let incomingOnlyCount = 0;
    let localOnlyCount = 0;

    for (let i = 0; i < PORTABLE_SETTING_DEFS.length; i++) {
        const def = PORTABLE_SETTING_DEFS[i];
        if (!Object.prototype.hasOwnProperty.call(params.incoming, def.key)) {
            continue;
        }

        const defaultValue = params.defaults[def.key];
        const baseValue = Object.prototype.hasOwnProperty.call(params.base, def.key)
            ? params.base[def.key]
            : defaultValue;
        const localValue = Object.prototype.hasOwnProperty.call(params.local, def.key)
            ? params.local[def.key]
            : defaultValue;
        const incomingValue = params.incoming[def.key];

        if (canonicalJsonEqual(localValue, incomingValue)) {
            unchangedCount += 1;
            continue;
        }

        const localChanged = !canonicalJsonEqual(localValue, baseValue);
        const incomingChanged = !canonicalJsonEqual(incomingValue, baseValue);
        const mergeableList = isMergeableListKind(def.kind);

        let status: MergeEntryStatus;
        let defaultChoice: MergeChoice;
        let listDetails: ListMergeDetails | undefined;
        let canMerge = false;

        if (mergeableList) {
            listDetails = computeThreeWayListMerge(def.kind, baseValue, localValue, incomingValue);
            canMerge =
                !canonicalJsonEqual(listDetails.mergedValue, localValue) &&
                !canonicalJsonEqual(listDetails.mergedValue, incomingValue);
            if (!localChanged && incomingChanged) {
                status = "incoming-only";
                defaultChoice = "incoming";
                incomingOnlyCount += 1;
            } else if (localChanged && !incomingChanged) {
                status = "local-only";
                defaultChoice = "local";
                localOnlyCount += 1;
            } else if (listDetails.hasItemConflict) {
                status = "conflict";
                defaultChoice = "unresolved";
                conflictCount += 1;
            } else if (canMerge) {
                status = "auto-merged";
                defaultChoice = "merged";
                autoMergedCount += 1;
            } else if (canonicalJsonEqual(listDetails.mergedValue, incomingValue)) {
                status = "auto-merged";
                defaultChoice = "incoming";
                autoMergedCount += 1;
            } else {
                status = "auto-merged";
                defaultChoice = "local";
                autoMergedCount += 1;
            }
        } else if (!localChanged && incomingChanged) {
            status = "incoming-only";
            defaultChoice = "incoming";
            incomingOnlyCount += 1;
        } else if (localChanged && !incomingChanged) {
            status = "local-only";
            defaultChoice = "local";
            localOnlyCount += 1;
        } else {
            status = "conflict";
            defaultChoice = "unresolved";
            conflictCount += 1;
        }

        entries.push({
            key: def.key,
            section: def.section,
            kind: def.kind,
            labelKey: def.labelKey,
            defaultLabel: def.defaultLabel,
            status,
            defaultChoice,
            canMerge,
            baseValue: clonePlainValue(baseValue),
            localValue: clonePlainValue(localValue),
            incomingValue: clonePlainValue(incomingValue),
            mergedValue: listDetails ? listDetails.mergedValue : undefined,
            listDetails,
        });
    }

    entries.sort((a, b) => {
        const sectionDiff =
            SETTINGS_SECTION_ORDER.indexOf(a.section) - SETTINGS_SECTION_ORDER.indexOf(b.section);
        if (sectionDiff !== 0) {
            return sectionDiff;
        }
        return STATUS_SORT_WEIGHT[a.status] - STATUS_SORT_WEIGHT[b.status];
    });

    return {
        entries,
        unchangedCount,
        conflictCount,
        autoMergedCount,
        incomingOnlyCount,
        localOnlyCount,
    };
}

export function createInitialMergeChoices(plan: ThreeWayMergePlan): Record<string, MergeChoice> {
    const choices: Record<string, MergeChoice> = {};
    for (let i = 0; i < plan.entries.length; i++) {
        const entry = plan.entries[i];
        choices[entry.key] = entry.defaultChoice;
    }
    return choices;
}

export type BuildMergedPatchResult =
    | {
          ok: true;
          patch: Record<string, unknown>;
          resultingSettings: Record<string, unknown>;
          appliedChangeCount: number;
      }
    | {
          ok: false;
          unresolvedKeys: string[];
      };

export function buildMergedSettingsPatch(
    plan: ThreeWayMergePlan,
    choices: Record<string, MergeChoice>,
    currentLocalSettings: Record<string, unknown>
): BuildMergedPatchResult {
    const unresolvedKeys: string[] = [];
    for (let i = 0; i < plan.entries.length; i++) {
        const entry = plan.entries[i];
        const choice = choices[entry.key] ?? entry.defaultChoice;
        if (choice === "unresolved") {
            unresolvedKeys.push(entry.key);
        }
    }
    if (unresolvedKeys.length > 0) {
        return { ok: false, unresolvedKeys };
    }

    const patch: Record<string, unknown> = {};
    const resultingSettings: Record<string, unknown> = clonePlainValue(currentLocalSettings);
    let appliedChangeCount = 0;

    for (let i = 0; i < plan.entries.length; i++) {
        const entry = plan.entries[i];
        const choice = choices[entry.key] ?? entry.defaultChoice;
        let chosenValue: unknown;

        switch (choice) {
            case "local":
                chosenValue = entry.localValue;
                break;
            case "incoming":
                chosenValue = entry.incomingValue;
                break;
            case "merged":
                chosenValue = entry.canMerge && entry.mergedValue !== undefined ? entry.mergedValue : entry.incomingValue;
                break;
            case "unresolved":
                chosenValue = entry.localValue;
                break;
            default:
                chosenValue = assertNever(choice);
        }

        resultingSettings[entry.key] = clonePlainValue(chosenValue);
        if (!canonicalJsonEqual(chosenValue, entry.localValue)) {
            patch[entry.key] = clonePlainValue(chosenValue);
            appliedChangeCount += 1;
        }
    }

    return {
        ok: true,
        patch,
        resultingSettings,
        appliedChangeCount,
    };
}
