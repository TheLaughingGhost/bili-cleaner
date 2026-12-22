import CompileConfig from "../config.json";
import {
    Category,
    CategorySelection,
    CategorySkipOption,
    NoticeVisibilityMode,
    PreviewBarOption,
    SponsorTime,
    BVID,
    CID,
    SponsorHideType,
    DynamicSponsorSelection,
    DynamicSponsorOption,
    HideFullVideoLabels,
    WhitelistedChannel,
} from "./types";
import { Keybind, ProtoConfig, keybindEquals } from "./config/config";
import { migrateServerPreferences, normalizeServerPreferences, ServerPreferences, OfficialServers } from "./config/officialServers";
import { migrateSkipRulesRollout, SkipRulesRollout, SkipRulesNotice } from "./config/skipRulesRollout";
import { migrateCategorySelections } from "./config/categoryConfig";
import { decodeBarColors, encodeBarColors, decodeDynamicSponsorColors, encodeDynamicSponsorColors, RuntimeColors } from "./config/categoryColors";
import { HashedValue } from "./utils/hash";
import {
    DynamicSponsorRegexRule,
    sanitizeSponsorRegexFlags,
    splitLegacySponsorPattern,
    splitTopLevelAlternatives,
    stripEmptySponsorAlternatives,
    todaySponsorRuleDate,
} from "./utils/sponsorRegex";
import type { SponsorRegexRemoteConfig } from "./config/sponsorRegexOTA";
import type { LanguagePreference } from "./utils/i18n";
import type { PaidChargingSyncState, PaidChargingUpEntry } from "./utils/paidChargingCore";
import shippedSponsorRegexConfig from "../ota/sponsorRegex.json";

export interface Permission {
    canSubmit: boolean;
}

interface SBConfig {
    userID: string;
    usernameSet: boolean;
    language: LanguagePreference;
    isVip: boolean;
    permissions: Partial<Record<Category, Permission | boolean>>;
    paddingCategoryMigrated: boolean;
    defaultCategory: Category;
    renderSegmentsAsChapters: boolean;
    whitelistedChannels: WhitelistedChannel[];
    forceChannelCheck: boolean;
    minutesSaved: number;
    skipCount: number;
    sponsorTimesContributed: number;
    submissionCountSinceCategories: number; // New count used to show the "Read The Guidelines!!" message
    showTimeWithSkips: boolean;
    disableSkipping: boolean;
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
    cleanerChargingListMode: "blocklist" | "allowlist";
    cleanerChargingUpList: Array<{ id: string; name: string }>;
    cleanerChargingPaidAutoAllow: boolean;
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
    enableSpeedUp: boolean;
    skipEngineMode: "legacy" | "shadow" | "rules";
    skipRulesRollout: SkipRulesRollout;
    skipRulesNotice: SkipRulesNotice;
    previewIncludeOtherSegments: boolean;
    skipResumeAction: 'continue' | 'manual';
    speedUpResumeAction: 'continue' | 'manual';
    speedUpPlaybackRate: number;
    enableDanmakuSkip: boolean;
    enableAutoSkipDanmakuSkip: boolean;
    enableClickableTimeDanmaku: boolean;
    enableMenuDanmakuSkip: boolean;
    danmakuOffsetMatchingRegexPattern: string;
    checkTimeDanmakuSkip: boolean;
    muteSegments: boolean;
    fullVideoSegments: boolean;
    fullVideoLabelsOnThumbnailsMode: number;
    manualSkipOnFullVideo: boolean;
    trackViewCount: boolean;
    trackViewCountInPrivate: boolean;
    trackDownvotes: boolean;
    trackDownvotesInPrivate: boolean;
    dontShowNotice: boolean;
    noticeVisibilityMode: NoticeVisibilityMode;
    hideVideoPlayerControls: boolean;
    hideInfoButtonPlayerControls: boolean;
    hideStartButtonPlayerControls: boolean;
    hideDeleteButtonPlayerControls: boolean;
    hideUploadButtonPlayerControls: boolean;
    hideSkipButtonPlayerControls: boolean;
    hideDiscordLaunches: number;
    hideDiscordLink: boolean;
    invidiousInstances: string[];
    serverAddress: string;
    mirrorServerAddresses: string[];
    serverPreferences: ServerPreferences;
    minDuration: number;
    skipNoticeDuration: number;
    skipNoticeDurationBefore: number;
    advanceSkipNotice: boolean;
    audioNotificationOnSkip: boolean;
    skipSoundVolume: number;
    skipSoundFadeStart: number;
    checkForUnlistedVideos: boolean;
    testingServer: boolean;
    ytInfoPermissionGranted: boolean;
    allowExperiments: boolean;
    showDonationLink: boolean;
    showPopupDonationCount: number;
    showNewFeaturePopups: boolean;
    donateClicked: number;
    autoHideInfoButton: boolean;
    autoSkipOnMusicVideos: boolean;
    colorPalette: {
        red: string;
        white: string;
        locked: string;
    };
    scrollToEditTimeUpdate: boolean;
    categoryPillUpdate: boolean;
    showChapterInfoMessage: boolean;
    darkMode: boolean;
    themeMode: "system" | "light" | "dark";
    showCategoryGuidelines: boolean;
    showShortcutPopover: boolean;
    showCategoryWithoutPermission: boolean;
    showSegmentNameInChapterBar: boolean;
    useVirtualTime: boolean;
    skipOnSeekToSegment: boolean;
    showSegmentFailedToFetchWarning: boolean;
    allowScrollingToEdit: boolean;
    showPreviewYoutubeButton: boolean;
    showPortVideoButton: boolean;
    cleanPopup: boolean;
    enableCache: boolean;
    lifecycleDebug: boolean;

    dynamicAndCommentSponsorWhitelistedChannels: boolean;
    dynamicAndCommentSponsorBlocker: boolean;
    dynamicAndCommentSponsorRegexUserRules: DynamicSponsorRegexRule[];
    dynamicAndCommentSponsorRegexFlags: string;
    dynamicAndCommentSponsorRegexPatternKeywordNumber: number;
    dynamicSponsorBlock: boolean;
    dynamicSponsorBlockerDebug: boolean;
    dynamicSpaceSponsorBlocker: boolean;
    commentSponsorBlock: boolean;
    commentSponsorReplyBlock: boolean;

    showNewIcon: boolean;

    // Used to cache calculated text color info
    categoryPillColors: {
        [key in Category]: {
            lastColor: string;
            textColor: string;
        };
    };

    skipKeybind: Keybind;
    skipToHighlightKeybind: Keybind;
    startSponsorKeybind: Keybind;
    submitKeybind: Keybind;
    actuallySubmitKeybind: Keybind;
    previewKeybind: Keybind;
    nextFrameKeybind: Keybind;
    previousFrameKeybind: Keybind;
    closeSkipNoticeKeybind: Keybind;

    // What categories should be skipped
    categorySelections: CategorySelection[];

    // Preview bar
    barTypes: {
        "preview-chooseACategory": PreviewBarOption;
        "sponsor": PreviewBarOption;
        "preview-sponsor": PreviewBarOption;
        "selfpromo": PreviewBarOption;
        "preview-selfpromo": PreviewBarOption;
        "exclusive_access": PreviewBarOption;
        "interaction": PreviewBarOption;
        "preview-interaction": PreviewBarOption;
        "intro": PreviewBarOption;
        "preview-intro": PreviewBarOption;
        "outro": PreviewBarOption;
        "preview-outro": PreviewBarOption;
        "preview": PreviewBarOption;
        "preview-preview": PreviewBarOption;
        "music_offtopic": PreviewBarOption;
        "preview-music_offtopic": PreviewBarOption;
        "poi_highlight": PreviewBarOption;
        "preview-poi_highlight": PreviewBarOption;
        "filler": PreviewBarOption;
        "preview-filler": PreviewBarOption;
        "jumpscare": PreviewBarOption;
        "preview-jumpscare": PreviewBarOption;
        "padding": PreviewBarOption;
        "preview-padding": PreviewBarOption;
    };


    //UP
    dynamicSponsorSelections: DynamicSponsorSelection[];
    dynamicSponsorTypes: {
        "dynamicSponsor_sponsor": PreviewBarOption;
        "dynamicSponsor_forward_sponsor": PreviewBarOption;
        "dynamicSponsor_suspicion_sponsor": PreviewBarOption;
    };
}

export type VideoDownvotes = { segments: { uuid: HashedValue; hidden: SponsorHideType }[]; lastAccess: number };

interface SBStorage {
    contributionCalendarNewDismissed: boolean;
    officialServers: OfficialServers | null;
    /* VideoID prefixes to UUID prefixes */
    downvotedSegments: Record<BVID & HashedValue, VideoDownvotes>;
    navigationApiAvailable: boolean;

    // Used when sync storage disabled
    alreadyInstalled: boolean;

    // , name ; null  beep.ogg.
    //  local  sync,  chrome.storage.sync  8KB 
    customSkipSound: { dataUrl: string; name: string } | null;

    /* Contains unsubmitted segments that the user has created. */
    unsubmittedSegments: Record<string, SponsorTime[]>;

    //  CID , 
    videoPageCidMap: Record<BVID, Record<string, CID>>;

    //  OTA , ; null .
    sponsorRegexRemoteConfig: SponsorRegexRemoteConfig | null;

    //  OTA , ; .
    lastSponsorRegexConfigCheck: number;

    //  true, ; .
    lastSponsorRegexConfigCheckFailed: boolean;

    // Unread feature/major update version pending display in Options/Popup.
    pendingWhatsNewVersion: string | null;

    // Highest version whose What's New notice was acknowledged or viewed.
    lastSeenWhatsNewVersion: string | null;

    // Auto-detected Bilibili monthly-charge (Upower) creators and expiry metadata.
    cleanerChargingPaidUpList: PaidChargingUpEntry[];

    // Last sync state for Bilibili monthly-charge auto-detection.
    cleanerChargingPaidSyncState: PaidChargingSyncState;
}

class ConfigClass extends ProtoConfig<SBConfig, SBStorage> {
    protected normalizeSyncValue(key: string, value: unknown): unknown {
        if (value === undefined) return value;
        if (key === "barTypes") return decodeBarColors(value, this.syncDefaults.barTypes);
        if (key === "dynamicSponsorTypes") return decodeDynamicSponsorColors(value, this.syncDefaults.dynamicSponsorTypes);
        if (key === "serverPreferences" && value !== null) return normalizeServerPreferences(value as ServerPreferences);
        return value;
    }

    protected serializeSyncValue(key: string, value: unknown): unknown {
        if (value === undefined) return value;
        if (key === "barTypes") return encodeBarColors(value as RuntimeColors);
        if (key === "dynamicSponsorTypes") return encodeDynamicSponsorColors(value as RuntimeColors);
        return value;
    }

    resetToDefault() {
        const defaults = {
            ...this.syncDefaults,
            userID: this.config.userID,
            usernameSet: this.config.usernameSet,
            minutesSaved: this.config.minutesSaved,
            skipCount: this.config.skipCount,
            sponsorTimesContributed: this.config.sponsorTimesContributed,
        };
        // Resolve the engine default before persisting it as part of the reset.
        migrateSkipRulesRollout(defaults, new Set());
        chrome.storage.sync.set(this.syncStorageValues(defaults));

        chrome.storage.local.set({
            ...this.localDefaults,
        });
    }
}

function migrateOldSyncFormats(config: SBConfig, initialSyncKeys: ReadonlySet<string>) {
    migrateSkipRulesRollout(config, initialSyncKeys);
    migrateCategorySelections(config, CompileConfig.categoryList as Category[]);
    // Unbind key if it matches a previous one set by the user (should be ordered oldest to newest)
    const keybinds = ["skipKeybind", "startSponsorKeybind", "submitKeybind"];
    for (let i = keybinds.length - 1; i >= 0; i--) {
        for (let j = 0; j < keybinds.length; j++) {
            if (i == j) continue;
            if (keybindEquals(config[keybinds[i]], config[keybinds[j]])) config[keybinds[i]] = null;
        }
    }

    // move to new server endpoint v0.1.8
    if (config["serverAddress"].includes("47.103.74.95")) {
        config["serverAddress"] = CompileConfig.serverAddress;
    }

    // move back to the server endpoint v0.8.2
    if (config["serverAddress"].includes("115.190.32.254")) {
        config["serverAddress"] = CompileConfig.serverAddress;
    }

    if (!initialSyncKeys.has("serverPreferences") || !config.serverPreferences) {
        config.serverPreferences = migrateServerPreferences(
            config.serverAddress, config.mirrorServerAddresses, initialSyncKeys.has("mirrorServerAddresses")
        );
    }

    // "danmakuRegexPattern"  0.6.0 , 
    //  "danmakuTimeMatchingRegexPattern"  "danmakuOffsetMatchingRegexPattern"
    delete config["danmakuRegexPattern"];

    //"danmakuTimeMatchingRegexPattern"  0.6.1 ()
    delete config["danmakuTimeMatchingRegexPattern"];

    const oldDanmakuOffsetMatchingRegexPatterns: string[] = [];
    if (oldDanmakuOffsetMatchingRegexPatterns.includes(config["danmakuOffsetMatchingRegexPattern"])) {
        config["danmakuOffsetMatchingRegexPattern"] = syncDefaults.danmakuOffsetMatchingRegexPattern;
    }

    //  0.8.1 , .
    if (config["dynamicSponsorRegexPattern"] && !config["dynamicAndCommentSponsorRegexPattern"]) {
        config["dynamicAndCommentSponsorRegexPattern"] = config["dynamicSponsorRegexPattern"];
        delete config["dynamicSponsorRegexPattern"];
    }

    const legacyRegexPattern = config["dynamicAndCommentSponsorRegexPattern"];
    if (legacyRegexPattern !== undefined) {
        const legacy = splitLegacySponsorPattern(legacyRegexPattern);

        const known = getKnownSponsorAlternatives();
        const userAlternatives = splitTopLevelAlternatives(legacy.source)
            .map((alternative) => alternative.trim())
            .filter((alternative) => alternative !== "" && !known.has(alternative));

        const leftover = stripEmptySponsorAlternatives(userAlternatives.join("|"));

        delete config["dynamicAndCommentSponsorRegexPattern"];

        if (leftover) {
            //  flags(), 
            config["dynamicAndCommentSponsorRegexFlags"] = sanitizeSponsorRegexFlags(legacy.flags ?? "");
            config["dynamicAndCommentSponsorRegexUserRules"] = [
                {
                    id: "legacyCustom",
                    name: chrome.i18n.getMessage("dynamicSponsorRuleName_legacyCustom"),
                    pattern: leftover,
                    enabled: true,
                    updateAt: todaySponsorRuleDate(),
                },
            ];
        }
    }

    // Migrate whitelistedChannels from string[] to WhitelistedChannel[]
    if (config["whitelistedChannels"] && config["whitelistedChannels"].length > 0) {
        // Check if it's the old format (string array)
        if (typeof config["whitelistedChannels"][0] === "string") {
            config["whitelistedChannels"] = (config["whitelistedChannels"] as unknown as string[]).map((id) => ({
                id,
                name: chrome.i18n.getMessage("whitelistUnknownUploader") || "Unknown UP",
            }));
        }
    }

    // // 0.8.1
    if (config["dynamicSponsorBlocker"]) {
        config["dynamicAndCommentSponsorBlocker"] = config["dynamicSponsorBlocker"];
        delete config["dynamicSponsorBlocker"];
    }
    if (config["dynamicSponsorWhitelistedChannels"]) {
        config["dynamicAndCommentSponsorWhitelistedChannels"] = config["dynamicSponsorWhitelistedChannels"];
        delete config["dynamicSponsorWhitelistedChannels"];
    }
    if (config["fullVideoLabelsOnThumbnails"]) {
        if (config["fullVideoLabelsOnThumbnails"] === true) {
            config["fullVideoLabelsOnThumbnailsMode"] = HideFullVideoLabels.Overlay;
        } else {
            config["fullVideoLabelsOnThumbnailsMode"] = HideFullVideoLabels.Disabled;
        }
        //fullVideoLabelsOnThumbnails 0.9.2
        delete config["fullVideoLabelsOnThumbnails"];
    }

    // Migrate coarse UI cleaner toggles to granular per-icon / per-element settings
    const legacyCleanerMap: Array<[string, Array<keyof SBConfig>]> = [
        [
            "cleanerHideNavPopovers",
            ["cleanerHideNavApp", "cleanerHideNavMatch", "cleanerHideNavShow", "cleanerHideNavGame", "cleanerHideNavLocation"],
        ],
        [
            "cleanerHideAdCards",
            ["cleanerHideFeedAd", "cleanerHideFeedCheese", "cleanerHideFeedAdCreative", "cleanerHideVideoAdSmall", "cleanerHideVideoGameSmall"],
        ],
        [
            "cleanerHideVideoClutter",
            ["cleanerHideVideoResourceList", "cleanerHideVideoCopyright", "cleanerHideVideoVipEntry", "cleanerHideVideoNote", "cleanerHideVideoPortButton"],
        ],
        [
            "cleanerCleanDynamicLayout",
            ["cleanerDynamicCompactWidth", "cleanerDynamicHideTrending"],
        ],
    ];
    for (const [legacyKey, targetKeys] of legacyCleanerMap) {
        if (legacyKey in config) {
            const legacyValue = Boolean((config as unknown as Record<string, unknown>)[legacyKey]);
            for (const targetKey of targetKeys) {
                if (!initialSyncKeys.has(targetKey)) {
                    (config as unknown as Record<string, unknown>)[targetKey] = legacyValue;
                }
            }
            delete (config as unknown as Record<string, unknown>)[legacyKey];
        }
    }
}

const legacyDefaultSponsorRegexPatterns: string[] = [];

let knownSponsorAlternatives: Set<string> | null = null;

function getKnownSponsorAlternatives(): Set<string> {
    if (knownSponsorAlternatives) return knownSponsorAlternatives;

    const alternatives = new Set<string>();
    const add = (pattern: string) => {
        for (const alternative of splitTopLevelAlternatives(pattern)) {
            const trimmed = alternative.trim();
            if (trimmed) alternatives.add(trimmed);
        }
    };

    for (const pattern of legacyDefaultSponsorRegexPatterns) add(splitLegacySponsorPattern(pattern).source);
    for (const rule of shippedSponsorRegexConfig.data.rules) if (rule.enabled) add(rule.pattern);

    knownSponsorAlternatives = alternatives;
    return alternatives;
}

const syncDefaults: SBConfig = {
    userID: null,
    usernameSet: false,
    language: "auto",
    isVip: false,
    permissions: {},
    paddingCategoryMigrated: false,
    defaultCategory: "chooseACategory" as Category,
    renderSegmentsAsChapters: false,
    whitelistedChannels: [],
    forceChannelCheck: false,
    minutesSaved: 0,
    skipCount: 0,
    sponsorTimesContributed: 0,
    submissionCountSinceCategories: 0,
    showTimeWithSkips: true,
    disableSkipping: false,
    enableUiCleaner: true,
    enableContentCleaner: true,
    cleanerHideNavApp: true,
    cleanerHideNavMatch: true,
    cleanerHideNavShow: true,
    cleanerHideNavGame: true,
    cleanerHideNavLocation: true,
    cleanerHideSearchPlaceholder: true,
    cleanerHideSearchTrending: true,
    cleanerHideFeedAd: true,
    cleanerHideFeedCheese: true,
    cleanerHideFeedAdCreative: true,
    cleanerHideVideoAdSmall: true,
    cleanerHideVideoGameSmall: true,
    cleanerHideVideoResourceList: true,
    cleanerHideVideoCopyright: true,
    cleanerHideVideoVipEntry: true,
    cleanerHideVideoNote: true,
    cleanerHideVideoPortButton: true,
    cleanerDynamicCompactWidth: true,
    cleanerDynamicHideTrending: true,
    cleanerSpaceExpandMoreFilter: true,
    cleanerHideChargingVideos: true,
    cleanerChargingListMode: "blocklist",
    cleanerChargingUpList: [],
    cleanerChargingPaidAutoAllow: true,
    cleanerFilterComments: true,
    cleanerFilterStatuses: true,
    cleanerFilterShortVideos: true,
    cleanerMinVideoDuration: 30,
    cleanerFilterVideoTitles: true,
    cleanerFilterUploaders: true,
    cleanerCustomCommonPatterns: [],
    cleanerCustomStatusPatterns: [],
    cleanerCustomCommentPatterns: [],
    cleanerCustomVideoPatterns: [],
    cleanerCustomUpPatterns: [],
    cleanerFrameStepper: true,
    cleanerFrameStepFps: 60,
    cleanerDebugLog: false,
    enableSpeedUp: false,
    skipEngineMode: "legacy",
    skipRulesRollout: "pending",
    skipRulesNotice: "unseen",
    previewIncludeOtherSegments: false,
    skipResumeAction: "continue",
    speedUpResumeAction: "continue",
    speedUpPlaybackRate: 2,

    // danmaku skip
    enableClickableTimeDanmaku: false,
    enableDanmakuSkip: false,
    enableAutoSkipDanmakuSkip: false,
    enableMenuDanmakuSkip: false,
    danmakuOffsetMatchingRegexPattern: "(?:^|(?:right|skip|>>|->))\\s*(\\d+)x?",
    checkTimeDanmakuSkip: true,

    muteSegments: true,
    fullVideoSegments: true,
    fullVideoLabelsOnThumbnailsMode: HideFullVideoLabels.Overlay,
    manualSkipOnFullVideo: false,
    trackViewCount: true,
    trackViewCountInPrivate: true,
    trackDownvotes: true,
    trackDownvotesInPrivate: false,
    dontShowNotice: false,
    noticeVisibilityMode: NoticeVisibilityMode.FadedForAutoSkip,
    hideVideoPlayerControls: false,
    hideInfoButtonPlayerControls: false,
    hideStartButtonPlayerControls: false,
    hideDeleteButtonPlayerControls: false,
    hideUploadButtonPlayerControls: false,
    hideSkipButtonPlayerControls: false,
    hideDiscordLaunches: 0,
    hideDiscordLink: false,
    invidiousInstances: ["invidious.snopyta.org"], // leave as default
    serverAddress: CompileConfig.serverAddress,
    mirrorServerAddresses: CompileConfig.mirrorServerAddresses,
    serverPreferences: { migratedFrom: "0.16.0", primary: null, followOfficial: true, excludedIds: [], added: [] },
    minDuration: 0,
    skipNoticeDuration: 4,
    skipNoticeDurationBefore: 3,
    advanceSkipNotice: false,
    audioNotificationOnSkip: false,
    skipSoundVolume: 0.1,
    skipSoundFadeStart: 1,
    checkForUnlistedVideos: false,
    testingServer: false,
    ytInfoPermissionGranted: false,
    allowExperiments: true,
    showDonationLink: false,
    showPopupDonationCount: 0,
    showNewFeaturePopups: false,
    donateClicked: 0,
    autoHideInfoButton: true,
    autoSkipOnMusicVideos: false,
    scrollToEditTimeUpdate: false, // false means the tooltip will be shown
    categoryPillUpdate: false,
    showChapterInfoMessage: true,
    darkMode: true,
    themeMode: "system",
    showCategoryGuidelines: true,
    showShortcutPopover: true,
    showCategoryWithoutPermission: false,
    showSegmentNameInChapterBar: true,
    useVirtualTime: true,
    skipOnSeekToSegment: false,
    showSegmentFailedToFetchWarning: true,
    allowScrollingToEdit: true,
    showPreviewYoutubeButton: false,
    showPortVideoButton: false,
    cleanPopup: false,
    enableCache: true,
    lifecycleDebug: false,

    dynamicAndCommentSponsorWhitelistedChannels: false,
    dynamicAndCommentSponsorBlocker: false,
    dynamicAndCommentSponsorRegexUserRules: [],
    dynamicAndCommentSponsorRegexFlags: "gi",
    dynamicAndCommentSponsorRegexPatternKeywordNumber: 1,
    dynamicSponsorBlock: true,
    dynamicSponsorBlockerDebug: false,
    dynamicSpaceSponsorBlocker: false,
    commentSponsorBlock: true,
    commentSponsorReplyBlock: false,

    showNewIcon: true,

    categoryPillColors: {},

    /**
     * Default keybinds should not set "code" as that's gonna be different based on the user's locale. They should also only use EITHER ctrl OR alt modifiers (or none).
     * Using ctrl+alt, or shift may produce a different character that we will not be able to recognize in different locales.
     * The exception for shift is letters, where it only capitalizes. So shift+A is fine, but shift+1 isn't.
     * Don't forget to add the new keybind to the checks in "KeybindDialogComponent.isKeybindAvailable()" and in "migrateOldFormats()"!
     *      TODO: Find a way to skip having to update these checks. Maybe storing keybinds in a Map?
     */
    skipKeybind: { key: "Enter" },
    skipToHighlightKeybind: { key: "Enter", ctrl: true },
    startSponsorKeybind: { key: ";" },
    submitKeybind: { key: "'" },
    actuallySubmitKeybind: { key: "'", ctrl: true },
    previewKeybind: { key: ";", ctrl: true },
    nextFrameKeybind: { key: "." },
    previousFrameKeybind: { key: "," },
    closeSkipNoticeKeybind: { key: "Backspace" },

    categorySelections: [
        { name: "jumpscare" as Category, option: CategorySkipOption.AutoSkip },
        {
            name: "filler" as Category,
            option: CategorySkipOption.Disabled,
        },
        {
            name: "sponsor" as Category,
            option: CategorySkipOption.AutoSkip,
        },
        {
            name: "selfpromo" as Category,
            option: CategorySkipOption.ManualSkip,
        },
        {
            name: "interaction" as Category,
            option: CategorySkipOption.ManualSkip,
        },
        {
            name: "intro" as Category,
            option: CategorySkipOption.ManualSkip,
        },
        {
            name: "outro" as Category,
            option: CategorySkipOption.ManualSkip,
        },
        {
            name: "preview" as Category,
            option: CategorySkipOption.ShowOverlay,
        },
        {
            name: "padding" as Category,
            option: CategorySkipOption.AutoSkip,
        },
        {
            name: "music_offtopic" as Category,
            option: CategorySkipOption.AutoSkip,
        },
        {
            name: "poi_highlight" as Category,
            option: CategorySkipOption.ManualSkip,
        },
        {
            name: "exclusive_access" as Category,
            option: CategorySkipOption.ShowOverlay,
        },
    ],

    colorPalette: {
        red: "#780303",
        white: "#ffffff",
        locked: "#ffc83d",
    },

    // Preview bar
    barTypes: {
        "preview-chooseACategory": {
            color: "#ffffff",
            opacity: "0.7",
        },
        sponsor: {
            color: "#00d400",
            opacity: "0.7",
        },
        "preview-sponsor": {
            color: "#007800",
            opacity: "0.7",
        },
        selfpromo: {
            color: "#ffff00",
            opacity: "0.7",
        },
        "preview-selfpromo": {
            color: "#bfbf35",
            opacity: "0.7",
        },
        exclusive_access: {
            color: "#008a5c",
            opacity: "0.7",
        },
        interaction: {
            color: "#cc00ff",
            opacity: "0.7",
        },
        "preview-interaction": {
            color: "#6c0087",
            opacity: "0.7",
        },
        intro: {
            color: "#00ffff",
            opacity: "0.7",
        },
        "preview-intro": {
            color: "#008080",
            opacity: "0.7",
        },
        outro: {
            color: "#0202ed",
            opacity: "0.7",
        },
        "preview-outro": {
            color: "#000070",
            opacity: "0.7",
        },
        preview: {
            color: "#008fd6",
            opacity: "0.7",
        },
        "preview-preview": {
            color: "#005799",
            opacity: "0.7",
        },
        music_offtopic: {
            color: "#ff9900",
            opacity: "0.7",
        },
        "preview-music_offtopic": {
            color: "#a6634a",
            opacity: "0.7",
        },
        poi_highlight: {
            color: "#ff1684",
            opacity: "0.7",
        },
        "preview-poi_highlight": {
            color: "#9b044c",
            opacity: "0.7",
        },
        filler: {
            color: "#7300FF",
            opacity: "0.9",
        },
        "preview-filler": {
            color: "#2E0066",
            opacity: "0.7",
        },
        jumpscare: { color: "#e53935", opacity: "0.7" },
        "preview-jumpscare": { color: "#8e2424", opacity: "0.7" },
        padding: {
            color: "#222222",
            opacity: "0.7",
        },
        "preview-padding": {
            color: "#111111",
            opacity: "0.7",
        },
    },

    //UP
    dynamicSponsorSelections: [
        {
            name: "dynamicSponsor_sponsor" as Category,
            option: DynamicSponsorOption.Hide,
        },
        {
            name: "dynamicSponsor_forward_sponsor" as Category,
            option: DynamicSponsorOption.Hide,
        },
        {
            name: "dynamicSponsor_suspicion_sponsor" as Category,
            option: DynamicSponsorOption.Disabled,
        },
    ],
    dynamicSponsorTypes: {
        dynamicSponsor_sponsor: {
            color: "#007800",
            opacity: "0.7",
        },
        dynamicSponsor_forward_sponsor: {
            color: "#bfbf35",
            opacity: "0.7",
        },
        dynamicSponsor_suspicion_sponsor: {
            color: "#a6634a",
            opacity: "0.7",
        },
    }
};

const localDefaults: SBStorage = {
    contributionCalendarNewDismissed: false,
    officialServers: null,
    downvotedSegments: {},
    navigationApiAvailable: null,
    alreadyInstalled: false,
    unsubmittedSegments: {},
    videoPageCidMap: {},
    customSkipSound: null,
    sponsorRegexRemoteConfig: null,
    lastSponsorRegexConfigCheck: 0,
    lastSponsorRegexConfigCheckFailed: false,
    pendingWhatsNewVersion: null,
    lastSeenWhatsNewVersion: null,
    cleanerChargingPaidUpList: [],
    cleanerChargingPaidSyncState: {
        status: "idle",
        lastSyncedAt: null,
        error: null,
        totalCount: 0,
    },
};

const Config = new ConfigClass(syncDefaults, localDefaults, migrateOldSyncFormats);
export default Config;
