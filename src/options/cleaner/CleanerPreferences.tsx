import * as React from "react";
import { createRoot } from "react-dom/client";
import Config from "../../config";
import {
    formatDurationLabel,
    PatternGroupKey,
    testSampleAgainstGroup,
    validateRegexPattern,
} from "../../content/cleanerCore";
import { UiCleanerExample, UiCleanerExampleKey } from "./UiCleanerExamples";

function t(key: string, fallback: string, subs?: string | string[]): string {
    try {
        const msg = typeof chrome !== "undefined" ? chrome.i18n?.getMessage(key, subs) : "";
        return msg || fallback;
    } catch {
        return fallback;
    }
}

export type CleanerTabId = "ui" | "filters" | "patterns" | "player";

export interface CleanerPreferencesHandle {
    setActiveTab: (tab: CleanerTabId) => void;
    setPatternGroup: (group: PatternGroupKey) => void;
}

type BooleanCleanerKey =
    | "enableUiCleaner"
    | "cleanerHideNavApp"
    | "cleanerHideNavMatch"
    | "cleanerHideNavShow"
    | "cleanerHideNavGame"
    | "cleanerHideNavLocation"
    | "cleanerHideSearchPlaceholder"
    | "cleanerHideFeedAd"
    | "cleanerHideFeedCheese"
    | "cleanerHideFeedAdCreative"
    | "cleanerHideVideoAdSmall"
    | "cleanerHideVideoGameSmall"
    | "cleanerHideVideoResourceList"
    | "cleanerHideVideoCopyright"
    | "cleanerHideVideoVipEntry"
    | "cleanerHideVideoNote"
    | "cleanerHideVideoPortButton"
    | "cleanerDynamicCompactWidth"
    | "cleanerDynamicHideTrending"
    | "cleanerFilterComments"
    | "cleanerFilterStatuses"
    | "cleanerFilterShortVideos"
    | "cleanerFilterVideoTitles"
    | "cleanerFilterUploaders"
    | "cleanerFrameStepper"
    | "cleanerDebugLog";

type PatternConfigKey =
    | "cleanerCustomCommonPatterns"
    | "cleanerCustomStatusPatterns"
    | "cleanerCustomCommentPatterns"
    | "cleanerCustomVideoPatterns"
    | "cleanerCustomUpPatterns";

const PATTERN_KEY_MAP: Record<PatternGroupKey, PatternConfigKey> = {
    common: "cleanerCustomCommonPatterns",
    comment: "cleanerCustomCommentPatterns",
    status: "cleanerCustomStatusPatterns",
    video: "cleanerCustomVideoPatterns",
    up: "cleanerCustomUpPatterns",
};

const FILTER_RULE_GROUP_MAP: Partial<Record<BooleanCleanerKey, PatternGroupKey>> = {
    cleanerFilterComments: "comment",
    cleanerFilterStatuses: "status",
    cleanerFilterVideoTitles: "video",
    cleanerFilterUploaders: "up",
};

interface PatternGroupMeta {
    title: string;
    hint: string;
    samplePlaceholder: string;
}

function getPatternGroupMeta(): Record<PatternGroupKey, PatternGroupMeta> {
    return {
        common: {
            title: t("bcGroupCommon", "Common"),
            hint: t("bcGroupCommonHint", "Applies to comments, dynamic posts, and video titles together."),
            samplePlaceholder: t("bcGroupCommonPlaceholder", "Type sample text to test your Common rules..."),
        },
        comment: {
            title: t("bcGroupComment", "Comments"),
            hint: t("bcGroupCommentHint", "Hides matching comments and replies on videos and posts (also applies Common rules)."),
            samplePlaceholder: t("bcGroupCommentPlaceholder", "Type a sample comment to test..."),
        },
        status: {
            title: t("bcGroupStatus", "Dynamic Posts"),
            hint: t("bcGroupStatusHint", "Hides matching posts in your dynamic feed (also applies Common rules)."),
            samplePlaceholder: t("bcGroupStatusPlaceholder", "Type sample dynamic post text to test..."),
        },
        video: {
            title: t("bcGroupVideo", "Video Titles"),
            hint: t("bcGroupVideoHint", "Hides recommended videos with matching titles (also applies Common rules)."),
            samplePlaceholder: t("bcGroupVideoPlaceholder", "Type a sample video title to test..."),
        },
        up: {
            title: t("bcGroupUp", "Uploaders"),
            hint: t("bcGroupUpHint", "Hides recommended videos from matching uploaders."),
            samplePlaceholder: t("bcGroupUpPlaceholder", "Type a sample uploader name to test..."),
        },
    };
}

const ALL_CLEANER_KEYS = [
    "enableUiCleaner",
    "cleanerHideNavApp",
    "cleanerHideNavMatch",
    "cleanerHideNavShow",
    "cleanerHideNavGame",
    "cleanerHideNavLocation",
    "cleanerHideSearchPlaceholder",
    "cleanerHideFeedAd",
    "cleanerHideFeedCheese",
    "cleanerHideFeedAdCreative",
    "cleanerHideVideoAdSmall",
    "cleanerHideVideoGameSmall",
    "cleanerHideVideoResourceList",
    "cleanerHideVideoCopyright",
    "cleanerHideVideoVipEntry",
    "cleanerHideVideoNote",
    "cleanerHideVideoPortButton",
    "cleanerDynamicCompactWidth",
    "cleanerDynamicHideTrending",
    "cleanerFilterComments",
    "cleanerFilterStatuses",
    "cleanerFilterShortVideos",
    "cleanerMinVideoDuration",
    "cleanerFilterVideoTitles",
    "cleanerFilterUploaders",
    "cleanerCustomCommonPatterns",
    "cleanerCustomStatusPatterns",
    "cleanerCustomCommentPatterns",
    "cleanerCustomVideoPatterns",
    "cleanerCustomUpPatterns",
    "cleanerFrameStepper",
    "cleanerFrameStepFps",
    "cleanerDebugLog",
] as const;

interface ToggleItemDef {
    key: BooleanCleanerKey;
    tab: CleanerTabId;
    sectionLabel: string;
    title: string;
    description: string;
    badge?: string;
    keywords?: string;
    independentOfMaster?: boolean;
}

interface UiCleanerGroupDef {
    id: string;
    title: string;
    description: string;
    items: readonly ToggleItemDef[];
}

function getUiCleanerGroups(): readonly UiCleanerGroupDef[] {
    const navGroupTitle = t("bcUiGroupNavTitle", "Top Navigation Bar Icons");
    const adsGroupTitle = t("bcUiGroupAdsTitle", "Feed Ad & Promo Cards");
    const videoGroupTitle = t("bcUiGroupVideoTitle", "Video Page Elements");
    const dynamicGroupTitle = t("bcUiGroupDynamicTitle", "Dynamic Feed Layout");

    return [
        {
            id: "nav",
            title: navGroupTitle,
            description: t(
                "bcUiGroupNavDesc",
                "Individually hide promotional icons and trending placeholders in the Bilibili header bar."
            ),
            items: [
                {
                    key: "cleanerHideNavApp",
                    tab: "ui",
                    sectionLabel: navGroupTitle,
                    title: t("bcHideNavAppTitle", "App Download Icon"),
                    description: t("bcHideNavAppDesc", "Hides the Download App icon and QR code popup."),
                    keywords: "navbar header icon app download popup qr",
                },
                {
                    key: "cleanerHideNavMatch",
                    tab: "ui",
                    sectionLabel: navGroupTitle,
                    title: t("bcHideNavMatchTitle", "Esports Match Icon"),
                    description: t("bcHideNavMatchDesc", "Hides the Esports Match navigation icon."),
                    keywords: "navbar header icon match esports",
                },
                {
                    key: "cleanerHideNavShow",
                    tab: "ui",
                    sectionLabel: navGroupTitle,
                    title: t("bcHideNavShowTitle", "Member Shop / Show Icon"),
                    description: t("bcHideNavShowDesc", "Hides the Member Shop / Show navigation icon."),
                    keywords: "navbar header icon show shop mall",
                },
                {
                    key: "cleanerHideNavGame",
                    tab: "ui",
                    sectionLabel: navGroupTitle,
                    title: t("bcHideNavGameTitle", "Game Center Icon"),
                    description: t("bcHideNavGameDesc", "Hides the Game Center navigation icon."),
                    keywords: "navbar header icon game center",
                },
                {
                    key: "cleanerHideNavLocation",
                    tab: "ui",
                    sectionLabel: navGroupTitle,
                    title: t("bcHideNavLocationTitle", "Event & Promo Entry Icon"),
                    description: t("bcHideNavLocationDesc", "Hides seasonal campaign and event entry icons."),
                    keywords: "navbar header icon location event promo",
                },
                {
                    key: "cleanerHideSearchPlaceholder",
                    tab: "ui",
                    sectionLabel: navGroupTitle,
                    title: t("bcHideSearchPlaceholderTitle", "Search Bar Placeholder"),
                    description: t(
                        "bcHideSearchPlaceholderDesc",
                        "Hides trending promotional text inside the search box."
                    ),
                    keywords: "search box placeholder trending keywords navbar",
                },
            ],
        },
        {
            id: "ads",
            title: adsGroupTitle,
            description: t(
                "bcUiGroupAdsDesc",
                "Individually hide sponsored, paid course, promotional, and sidebar ad cards."
            ),
            items: [
                {
                    key: "cleanerHideFeedAd",
                    tab: "ui",
                    sectionLabel: adsGroupTitle,
                    title: t("bcHideFeedAdTitle", "Sponsored Feed Ad Cards"),
                    description: t("bcHideFeedAdDesc", "Hides sponsored ad cards in homepage feeds."),
                    keywords: "feed ad sponsored card home",
                },
                {
                    key: "cleanerHideFeedCheese",
                    tab: "ui",
                    sectionLabel: adsGroupTitle,
                    title: t("bcHideFeedCheeseTitle", "Paid Course Cards"),
                    description: t("bcHideFeedCheeseDesc", "Hides paid course promo cards in homepage feeds."),
                    keywords: "feed course paid promo card",
                },
                {
                    key: "cleanerHideFeedAdCreative",
                    tab: "ui",
                    sectionLabel: adsGroupTitle,
                    title: t("bcHideFeedAdCreativeTitle", "Promotional Feed Cards"),
                    description: t("bcHideFeedAdCreativeDesc", "Hides native promotional cards in homepage feeds."),
                    keywords: "feed promo ad card",
                },
                {
                    key: "cleanerHideVideoAdSmall",
                    tab: "ui",
                    sectionLabel: adsGroupTitle,
                    title: t("bcHideVideoAdSmallTitle", "Sidebar Small Ad Cards"),
                    description: t("bcHideVideoAdSmallDesc", "Hides compact ad cards on video watch sidebars."),
                    keywords: "sidebar video watch small ad card",
                },
                {
                    key: "cleanerHideVideoGameSmall",
                    tab: "ui",
                    sectionLabel: adsGroupTitle,
                    title: t("bcHideVideoGameSmallTitle", "Sidebar Small Game Cards"),
                    description: t("bcHideVideoGameSmallDesc", "Hides compact game promo cards on video watch sidebars."),
                    keywords: "sidebar video watch small game card",
                },
            ],
        },
        {
            id: "video",
            title: videoGroupTitle,
            description: t(
                "bcUiGroupVideoDesc",
                "Individually hide extra banners, tags, and clutter blocks on watch pages."
            ),
            items: [
                {
                    key: "cleanerHideVideoResourceList",
                    tab: "ui",
                    sectionLabel: videoGroupTitle,
                    title: t("bcHideVideoResourceListTitle", "Resource List Panel"),
                    description: t("bcHideVideoResourceListDesc", "Hides the promotional resource list section."),
                    keywords: "video watch resource list sidebar",
                },
                {
                    key: "cleanerHideVideoCopyright",
                    tab: "ui",
                    sectionLabel: videoGroupTitle,
                    title: t("bcHideVideoCopyrightTitle", "Copyright Badge"),
                    description: t("bcHideVideoCopyrightDesc", "Hides the copyright notice tag under the video title."),
                    keywords: "video watch copyright tag badge",
                },
                {
                    key: "cleanerHideVideoVipEntry",
                    tab: "ui",
                    sectionLabel: videoGroupTitle,
                    title: t("bcHideVideoVipEntryTitle", "VIP Entry Banner"),
                    description: t("bcHideVideoVipEntryDesc", "Hides the Big VIP promotional entry banner."),
                    keywords: "video watch vip banner entry promo",
                },
                {
                    key: "cleanerHideVideoNote",
                    tab: "ui",
                    sectionLabel: videoGroupTitle,
                    title: t("bcHideVideoNoteTitle", "Video Notes Entry"),
                    description: t("bcHideVideoNoteDesc", "Hides the video notes prompt block."),
                    keywords: "video watch note notes",
                },
                {
                    key: "cleanerHideVideoPortButton",
                    tab: "ui",
                    sectionLabel: videoGroupTitle,
                    title: t("bcHideVideoPortButtonTitle", "Extra Action Button"),
                    description: t("bcHideVideoPortButtonDesc", "Hides the extra third-party button under the player."),
                    keywords: "video watch action button player",
                },
            ],
        },
        {
            id: "dynamic",
            title: dynamicGroupTitle,
            description: t(
                "bcUiGroupDynamicDesc",
                "Individually adjust the dynamic feed layout and trending sidebar."
            ),
            items: [
                {
                    key: "cleanerDynamicCompactWidth",
                    tab: "ui",
                    sectionLabel: dynamicGroupTitle,
                    title: t("bcDynamicCompactWidthTitle", "Compact Centered Layout"),
                    description: t(
                        "bcDynamicCompactWidthDesc",
                        "Centers the dynamic feed at 45% width for cleaner reading."
                    ),
                    keywords: "dynamic feed compact center width layout",
                },
                {
                    key: "cleanerDynamicHideTrending",
                    tab: "ui",
                    sectionLabel: dynamicGroupTitle,
                    title: t("bcDynamicHideTrendingTitle", "Trending Search Sidebar"),
                    description: t(
                        "bcDynamicHideTrendingDesc",
                        "Hides the trending topics card in the dynamic feed sidebar."
                    ),
                    keywords: "dynamic feed trending search sidebar",
                },
            ],
        },
    ];
}

function getFilterToggles(): readonly ToggleItemDef[] {
    const sectionLabel = t("bcTabFilters", "Content Filters");
    return [
        {
            key: "cleanerFilterComments",
            tab: "filters",
            sectionLabel,
            title: t("bcFilterCommentsTitle", "Filter Comments"),
            description: t(
                "bcFilterCommentsDesc",
                "Hides comments and replies that match your Common or Comments blocking rules."
            ),
            keywords: "comment spam replies block rules",
        },
        {
            key: "cleanerFilterStatuses",
            tab: "filters",
            sectionLabel,
            title: t("bcFilterStatusesTitle", "Filter Dynamic Feed Posts"),
            description: t(
                "bcFilterStatusesDesc",
                "Hides dynamic feed posts that match your Common or Dynamic Posts blocking rules."
            ),
            keywords: "status dynamic post feed block rules",
        },
        {
            key: "cleanerFilterShortVideos",
            tab: "filters",
            sectionLabel,
            title: t("bcFilterShortVideosTitle", "Filter Short Videos by Duration"),
            description: t(
                "bcFilterShortVideosDesc",
                "Hides recommended videos shorter than the minimum duration threshold below."
            ),
            badge: t("bcBadgeDuration", "Duration"),
            keywords: "short video duration seconds length threshold",
        },
        {
            key: "cleanerFilterVideoTitles",
            tab: "filters",
            sectionLabel,
            title: t("bcFilterVideoTitlesTitle", "Filter Videos by Title"),
            description: t(
                "bcFilterVideoTitlesDesc",
                "Hides recommended videos whose titles match your Common or Video Titles blocking rules."
            ),
            keywords: "video title clickbait block rules",
        },
        {
            key: "cleanerFilterUploaders",
            tab: "filters",
            sectionLabel,
            title: t("bcFilterUploadersTitle", "Filter Videos by Uploader"),
            description: t(
                "bcFilterUploadersDesc",
                "Hides recommended videos from uploaders matching your Uploaders blocking rules."
            ),
            keywords: "uploader author channel name block rules",
        },
    ];
}

function getPlayerToggles(): readonly ToggleItemDef[] {
    const sectionLabel = t("optionsItemFrameStepping", "Frame Stepping");
    return [
        {
            key: "cleanerFrameStepper",
            tab: "player",
            sectionLabel,
            title: t("bcFrameStepperTitle", "Frame-by-Frame Keyboard Stepping"),
            description: t(
                "bcFrameStepperDesc",
                "Press Comma (,) or Period (.) to move backward or forward one frame at a time. Automatically pauses playback and ignores typing inside text fields."
            ),
            badge: t("bcBadgeHotkey", "Shortcut"),
            keywords: "frame step keyboard comma period fps video player",
            independentOfMaster: true,
        },
    ];
}

const FPS_OPTIONS = [24, 30, 60, 120] as const;

const FEATURE_COUNT_KEYS: readonly BooleanCleanerKey[] = [
    "cleanerHideNavApp",
    "cleanerHideNavMatch",
    "cleanerHideNavShow",
    "cleanerHideNavGame",
    "cleanerHideNavLocation",
    "cleanerHideSearchPlaceholder",
    "cleanerHideFeedAd",
    "cleanerHideFeedCheese",
    "cleanerHideFeedAdCreative",
    "cleanerHideVideoAdSmall",
    "cleanerHideVideoGameSmall",
    "cleanerHideVideoResourceList",
    "cleanerHideVideoCopyright",
    "cleanerHideVideoVipEntry",
    "cleanerHideVideoNote",
    "cleanerHideVideoPortButton",
    "cleanerDynamicCompactWidth",
    "cleanerDynamicHideTrending",
    "cleanerFilterComments",
    "cleanerFilterStatuses",
    "cleanerFilterShortVideos",
    "cleanerFilterVideoTitles",
    "cleanerFilterUploaders",
    "cleanerFrameStepper",
];

function originLabel(origin: string | undefined): string {
    switch (origin) {
        case "custom":
            return t("bcOriginCustom", "Custom rule");
        case "common-custom":
            return t("bcOriginCommon", "Common rule");
        default:
            return t("bcOriginRule", "Rule");
    }
}

function SwitchRow({
    item,
    checked,
    disabled,
    showSectionTag,
    onChange,
    children,
}: {
    item: ToggleItemDef;
    checked: boolean;
    disabled?: boolean;
    showSectionTag?: boolean;
    onChange: (next: boolean) => void;
    children?: React.ReactNode;
}) {
    const effectiveOn = checked && !disabled;
    return (
        <div
            className={`bc-card ${effectiveOn ? "bc-card-on" : ""} ${disabled ? "bc-disabled" : ""}`}
            data-cleaner-key={item.key}
        >
            <div className="bc-card-row">
                <div className="bc-card-copy">
                    <div className="bc-card-title-row">
                        <span className="bc-card-title">{item.title}</span>
                        {item.badge && <span className="bc-badge">{item.badge}</span>}
                        {showSectionTag && <span className="bc-section-tag">{item.sectionLabel}</span>}
                    </div>
                    <div className="bc-card-desc">{item.description}</div>
                </div>
                <label className="switch bc-switch">
                    <input
                        type="checkbox"
                        aria-label={item.title}
                        checked={checked}
                        disabled={disabled}
                        onChange={(e) => onChange(e.target.checked)}
                    />
                    <span className="slider round" />
                </label>
            </div>
            {children}
        </div>
    );
}

export function CleanerPreferences({
    activeTab = "ui",
    requestedGroup,
    requestedGroupNonce = 0,
    onNavigateToRules,
}: {
    activeTab?: CleanerTabId;
    requestedGroup?: PatternGroupKey;
    requestedGroupNonce?: number;
    onNavigateToRules?: (group: PatternGroupKey) => void;
}): JSX.Element {
    const [, forceRender] = React.useReducer((x: number) => x + 1, 0);
    const [activeGroup, setActiveGroup] = React.useState<PatternGroupKey>(requestedGroup ?? "common");
    const [searchQuery, setSearchQuery] = React.useState("");
    const [newPattern, setNewPattern] = React.useState("");
    const [patternError, setPatternError] = React.useState("");
    const [sampleInput, setSampleInput] = React.useState("");
    const [confirmReset, setConfirmReset] = React.useState(false);
    const [confirmClearGroup, setConfirmClearGroup] = React.useState(false);
    const [copiedPattern, setCopiedPattern] = React.useState<string | null>(null);
    const [toastText, setToastText] = React.useState<string | null>(null);

    const searchInputRef = React.useRef<HTMLInputElement | null>(null);
    const toastTimerRef = React.useRef<number | null>(null);
    const resetTimerRef = React.useRef<number | null>(null);

    React.useEffect(() => {
        setSearchQuery("");
        setConfirmReset(false);
        setConfirmClearGroup(false);
    }, [activeTab]);

    React.useEffect(() => {
        if (requestedGroup) {
            setActiveGroup(requestedGroup);
            setPatternError("");
            setConfirmClearGroup(false);
        }
    }, [requestedGroup, requestedGroupNonce]);

    const patternGroupMeta = React.useMemo(() => getPatternGroupMeta(), []);
    const uiGroups = React.useMemo(() => getUiCleanerGroups(), []);
    const uiToggles = React.useMemo(() => uiGroups.flatMap((group) => group.items), [uiGroups]);
    const filterToggles = React.useMemo(() => getFilterToggles(), []);
    const playerToggles = React.useMemo(() => getPlayerToggles(), []);
    const allSearchableToggles = React.useMemo(
        () => [...uiToggles, ...filterToggles, ...playerToggles],
        [uiToggles, filterToggles, playerToggles]
    );
    const durationPresets = React.useMemo(
        () => [
            { label: t("bcDurationOff", "Off"), seconds: 0 },
            { label: "15s", seconds: 15 },
            { label: "30s", seconds: 30 },
            { label: "60s", seconds: 60 },
            { label: "2m", seconds: 120 },
            { label: "5m", seconds: 300 },
        ],
        []
    );

    const showToast = React.useCallback((message: string) => {
        setToastText(message);
        if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => {
            setToastText(null);
            toastTimerRef.current = null;
        }, 2000);
    }, []);

    React.useEffect(() => {
        const listener = () => forceRender();
        Config.configSyncListeners.push(listener);
        return () => {
            const idx = Config.configSyncListeners.indexOf(listener);
            if (idx >= 0) Config.configSyncListeners.splice(idx, 1);
            if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
            if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
        };
    }, []);

    // Press "/" anywhere outside an input to jump to quick search; Escape clears search
    React.useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            const isEditable =
                target &&
                (target.tagName === "INPUT" ||
                    target.tagName === "TEXTAREA" ||
                    target.tagName === "SELECT" ||
                    target.isContentEditable);
            if (e.key === "/" && !isEditable) {
                e.preventDefault();
                searchInputRef.current?.focus();
            } else if (e.key === "Escape" && document.activeElement === searchInputRef.current && searchQuery) {
                setSearchQuery("");
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [searchQuery]);

    const masterEnabled = Config.config.enableUiCleaner !== false;

    const getBool = (key: BooleanCleanerKey): boolean => {
        if (key === "cleanerDebugLog") return Boolean(Config.config[key]);
        return Config.config[key] !== false;
    };

    const setBool = (key: BooleanCleanerKey, value: boolean, label?: string) => {
        Config.config[key] = value;
        forceRender();
        const stateText = value ? t("bcStateOn", "On") : t("bcStateOff", "Off");
        showToast(label ? `${label}: ${stateText}` : t("bcToastSaved", "Saved & synced"));
    };

    const setBulkToggles = (items: readonly ToggleItemDef[], next: boolean, sectionTitle: string) => {
        for (const item of items) {
            Config.config[item.key] = next;
        }
        forceRender();
        showToast(
            `${sectionTitle}: ${next ? t("bcAllEnabled", "All enabled") : t("bcAllDisabled", "All disabled")}`
        );
    };

    const handleDurationChange = (seconds: number) => {
        const clamped = Math.max(0, Math.min(3600, Math.round(seconds)));
        Config.config.cleanerMinVideoDuration = clamped;
        forceRender();
        const formatted = clamped === 0 ? t("bcDurationOff", "Off") : formatDurationLabel(clamped);
        showToast(t("bcToastMinDuration", `Min duration: ${formatted}`, [formatted]));
    };

    const handleFpsChange = (fps: number) => {
        Config.config.cleanerFrameStepFps = fps;
        forceRender();
        showToast(t("bcToastFps", `Frame step rate: ${fps} FPS`, [String(fps)]));
    };

    const armResetConfirm = () => {
        setConfirmReset(true);
        if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = window.setTimeout(() => {
            setConfirmReset(false);
            resetTimerRef.current = null;
        }, 5000);
    };

    const handleResetDefaults = () => {
        const target = Config.config as unknown as Record<string, unknown>;
        for (const key of ALL_CLEANER_KEYS) {
            const def = Config.syncDefaults[key];
            target[key] = Array.isArray(def) ? [...def] : def;
        }
        setPatternError("");
        setConfirmReset(false);
        setConfirmClearGroup(false);
        forceRender();
        showToast(t("bcToastReset", "Cleaner preferences restored to defaults"));
    };

    const activeFeatureCount = FEATURE_COUNT_KEYS.filter((k) => {
        if (k === "cleanerFrameStepper") return getBool(k);
        return masterEnabled && getBool(k);
    }).length;

    const uiActiveCount = uiToggles.filter((item) => masterEnabled && getBool(item.key)).length;
    const filterActiveCount = filterToggles.filter((item) => masterEnabled && getBool(item.key)).length;

    const patternKey = PATTERN_KEY_MAP[activeGroup];
    const customList: string[] = Array.isArray(Config.config[patternKey]) ? Config.config[patternKey] : [];

    const handleAddPattern = (e: React.FormEvent) => {
        e.preventDefault();
        const lines = newPattern
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);

        if (lines.length === 0) {
            setPatternError(t("bcErrEmptyPattern", "Please enter a keyword or blocking rule."));
            return;
        }

        const nextList = [...customList];
        let added = 0;
        for (const line of lines) {
            const check = validateRegexPattern(line);
            if (!check.ok) {
                const detail = "error" in check ? check.error : "syntax error";
                setPatternError(t("bcErrInvalidPattern", `Invalid rule "${line}": ${detail}`, [line, detail]));
                return;
            }
            if (!nextList.includes(line)) {
                nextList.push(line);
                added++;
            }
        }

        if (added === 0) {
            setPatternError(t("bcErrDuplicatePattern", "This rule already exists in this group."));
            return;
        }

        Config.config[patternKey] = nextList;
        setNewPattern("");
        setPatternError("");
        forceRender();
        showToast(
            added === 1
                ? t("bcToastAddedPatternOne", "Added blocking rule")
                : t("bcToastAddedPatternMany", `Added ${added} blocking rules`, [String(added)])
        );
    };

    const handleRemovePattern = (pattern: string) => {
        Config.config[patternKey] = customList.filter((item) => item !== pattern);
        forceRender();
        showToast(t("bcToastRemovedPattern", "Removed blocking rule"));
    };

    const handleClearGroup = () => {
        Config.config[patternKey] = [];
        setConfirmClearGroup(false);
        forceRender();
        showToast(
            t(
                "bcToastClearedGroup",
                `Cleared ${patternGroupMeta[activeGroup].title} blocking rules`,
                [patternGroupMeta[activeGroup].title]
            )
        );
    };

    const handleCopyPattern = async (pat: string) => {
        try {
            await navigator.clipboard.writeText(pat);
            setCopiedPattern(pat);
            window.setTimeout(() => setCopiedPattern((curr) => (curr === pat ? null : curr)), 1400);
        } catch {
            // Clipboard unavailable in restricted context
        }
    };

    const sampleResult = React.useMemo(() => {
        if (!sampleInput.trim()) return null;
        return testSampleAgainstGroup(sampleInput, activeGroup, Config.config);
    }, [sampleInput, activeGroup, customList.length]);

    const normalizedSearch = searchQuery.trim().toLowerCase();
    const searchMatches = React.useMemo(() => {
        if (!normalizedSearch) return [];
        return allSearchableToggles.filter((item) => {
            const haystack = `${item.title} ${item.description} ${item.badge ?? ""} ${item.sectionLabel} ${item.keywords ?? ""}`.toLowerCase();
            return haystack.includes(normalizedSearch);
        });
    }, [normalizedSearch, allSearchableToggles]);

    const currentDuration = Number.isFinite(Number(Config.config.cleanerMinVideoDuration))
        ? Math.max(0, Number(Config.config.cleanerMinVideoDuration))
        : 30;
    const currentFps = Number(Config.config.cleanerFrameStepFps) || 60;
    const msPerFrame = (1000 / currentFps).toFixed(1);
    const currentDurationLabel = currentDuration === 0 ? t("bcDurationOff", "Off") : formatDurationLabel(currentDuration);

    const renderFilterRulesLink = (itemKey: BooleanCleanerKey) => {
        const ruleGroup = FILTER_RULE_GROUP_MAP[itemKey];
        if (!ruleGroup || !onNavigateToRules) return null;
        const groupKey = PATTERN_KEY_MAP[ruleGroup];
        const count = Array.isArray(Config.config[groupKey]) ? Config.config[groupKey].length : 0;
        return (
            <div className="bc-filter-footer">
                <button
                    type="button"
                    className="bc-filter-rules-link"
                    data-manage-rules-group={ruleGroup}
                    onClick={() => onNavigateToRules(ruleGroup)}
                >
                    <span>{t("bcManageRulesLink", "Manage Rules")}</span>
                    <span className="bc-count-chip">{count}</span>
                    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path
                            d="M6 3.5L10.5 8L6 12.5"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </svg>
                </button>
            </div>
        );
    };

    const renderDurationControl = () => {
        const disabled = !masterEnabled || !getBool("cleanerFilterShortVideos");
        return (
            <div className={`bc-subpanel ${disabled ? "bc-disabled" : ""}`}>
                <div className="bc-subpanel-top">
                    <div>
                        <div className="bc-subpanel-title">{t("bcMinDurationTitle", "Minimum Video Duration")}</div>
                        <div className="bc-card-desc">
                            {t(
                                "bcMinDurationDesc",
                                `Recommended videos shorter than ${currentDurationLabel} are hidden.`,
                                [currentDurationLabel]
                            )}
                        </div>
                    </div>
                    <div className="bc-duration-readout">
                        <input
                            type="number"
                            min={0}
                            max={3600}
                            step={5}
                            aria-label={t("bcMinDurationTitle", "Minimum Video Duration")}
                            className="bc-number-input"
                            disabled={disabled}
                            value={currentDuration}
                            onChange={(e) => {
                                const parsed = Number(e.target.value);
                                if (Number.isFinite(parsed) && parsed >= 0) {
                                    handleDurationChange(parsed);
                                }
                            }}
                        />
                        <span className="bc-unit">{t("bcUnitSec", "sec")}</span>
                    </div>
                </div>

                <input
                    type="range"
                    min={0}
                    max={300}
                    step={5}
                    aria-label={t("bcMinDurationTitle", "Minimum Video Duration")}
                    className="bc-range"
                    disabled={disabled}
                    value={Math.min(300, currentDuration)}
                    onChange={(e) => handleDurationChange(Number(e.target.value))}
                />

                <div className="bc-chip-row" role="group" aria-label={t("bcDurationPresets", "Duration presets")}>
                    {durationPresets.map((preset) => (
                        <button
                            key={preset.seconds}
                            type="button"
                            disabled={disabled}
                            className={`bc-chip-btn ${currentDuration === preset.seconds ? "bc-chip-btn-active" : ""}`}
                            onClick={() => handleDurationChange(preset.seconds)}
                        >
                            {preset.label}
                        </button>
                    ))}
                </div>
            </div>
        );
    };

    const renderFpsControl = () => {
        const disabled = !getBool("cleanerFrameStepper");
        return (
            <div className={`bc-subpanel ${disabled ? "bc-disabled" : ""}`}>
                <div className="bc-subpanel-top">
                    <div>
                        <div className="bc-subpanel-title">{t("bcFpsTitle", "Frame Step Precision & Shortcuts")}</div>
                        <div className="bc-card-desc">
                            <span className="bc-kbd-inline">
                                <kbd>,</kbd> {t("previousFrameKeybind", "Previous frame")}
                            </span>
                            <span className="bc-kbd-sep">&middot;</span>
                            <span className="bc-kbd-inline">
                                <kbd>.</kbd> {t("nextFrameKeybind", "Next frame")}
                            </span>
                            <span className="bc-kbd-sep">&middot;</span>
                            <span>{t("bcMsPerStep", `${msPerFrame} ms / step`, [msPerFrame])}</span>
                        </div>
                    </div>
                    <div className="bc-segmented" role="radiogroup" aria-label={t("bcFpsAria", "Frame step FPS")}>
                        {FPS_OPTIONS.map((fps) => (
                            <button
                                key={fps}
                                type="button"
                                role="radio"
                                aria-checked={currentFps === fps}
                                disabled={disabled}
                                className={`bc-seg-btn ${currentFps === fps ? "bc-seg-btn-active" : ""}`}
                                onClick={() => handleFpsChange(fps)}
                            >
                                {fps} FPS
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        );
    };

    const engineTitle = t("bcEngineTitle", "Page & Content Cleaner");
    const viewTitles: Record<CleanerTabId, string> = {
        ui: t("optionsItemPageElements", "Page Elements"),
        filters: t("bcTabFilters", "Content Filters"),
        patterns: t("bcTabPatterns", "Blocking Rules"),
        player: t("optionsItemFrameStepping", "Frame Stepping"),
    };

    return (
        <div className="bc-prefs">
            <header className="bc-header">
                <div className="bc-header-copy">
                    <h2 className="bc-title">{viewTitles[activeTab]}</h2>
                    <p className="bc-subtitle">
                        {t(
                            "bcHeaderSubtitle",
                            "Hide page clutter, filter unwanted content, customize blocking rules, and control playback. Changes apply immediately to open Bilibili tabs."
                        )}
                    </p>
                </div>

                <div className="bc-header-actions">
                    <span className={`bc-stat-readout ${masterEnabled ? "bc-stat-live" : "bc-stat-paused"}`}>
                        {masterEnabled
                            ? t(
                                  "bcActiveCount",
                                  `${activeFeatureCount} / ${FEATURE_COUNT_KEYS.length} active`,
                                  [String(activeFeatureCount), String(FEATURE_COUNT_KEYS.length)]
                              )
                            : t("bcEnginePausedPill", "Cleaner paused")}
                    </span>
                    {!confirmReset ? (
                        <button type="button" className="bc-reset-btn" onClick={armResetConfirm}>
                            {t("bcResetDefaults", "Reset Defaults")}
                        </button>
                    ) : (
                        <div className="bc-confirm-group">
                            <button type="button" className="bc-danger-btn" onClick={handleResetDefaults}>
                                {t("bcConfirmReset", "Confirm Reset")}
                            </button>
                            <button type="button" className="bc-ghost-btn" onClick={() => setConfirmReset(false)}>
                                {t("cancel", "Cancel")}
                            </button>
                        </div>
                    )}
                </div>
            </header>

            {/* Master switch + quick search toolbar */}
            <div className="bc-top-grid">
                {activeTab !== "player" && (
                    <div
                        className={`bc-master-bar ${masterEnabled ? "bc-master-on" : "bc-master-off"}`}
                        data-cleaner-key="enableUiCleaner"
                    >
                        <div className="bc-card-copy">
                            <div className="bc-card-title-row">
                                <span className="bc-card-title">{engineTitle}</span>
                                <span className={`bc-state-tag ${masterEnabled ? "bc-state-on" : "bc-state-off"}`}>
                                    {masterEnabled ? t("bcTagActive", "Active") : t("bcTagPaused", "Paused")}
                                </span>
                            </div>
                            <div className="bc-card-desc">
                                {masterEnabled
                                    ? t(
                                          "bcEngineActiveDesc",
                                          "Page cleanup and content filters are active on your open Bilibili tabs."
                                      )
                                    : t(
                                          "bcEnginePausedDesc",
                                          "Paused — page cleanup and content filters are temporarily turned off."
                                      )}
                            </div>
                        </div>
                        <label className="switch bc-switch">
                            <input
                                type="checkbox"
                                aria-label={engineTitle}
                                checked={masterEnabled}
                                onChange={(e) => setBool("enableUiCleaner", e.target.checked, engineTitle)}
                            />
                            <span className="slider round" />
                        </label>
                    </div>
                )}

                <div className="bc-search-wrap">
                    <svg className="bc-search-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.8" />
                        <path d="M13.5 13.5L17.2 17.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                    <input
                        ref={searchInputRef}
                        type="search"
                        className="bc-search-input"
                        placeholder={t("bcSearchPlaceholder", "Search settings...  (press /)")}
                        aria-label={t("bcSearchAria", "Search Bili-Cleaner settings")}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            className="bc-search-clear"
                            aria-label={t("bcClearSearch", "Clear search")}
                            onClick={() => setSearchQuery("")}
                        >
                            {t("bcClear", "Clear")}
                        </button>
                    )}
                </div>
            </div>

            {normalizedSearch ? (
                <section className="bc-panel" aria-label={t("bcSearchResultsAria", "Search results")}>
                    <div className="bc-section-bar">
                        <span className="bc-section-summary">
                            {t(
                                "bcSearchFound",
                                `Found ${searchMatches.length} matching settings for "${searchQuery.trim()}"`,
                                [String(searchMatches.length), searchQuery.trim()]
                            )}
                        </span>
                        <button type="button" className="bc-link-btn" onClick={() => setSearchQuery("")}>
                            {t("bcBackToTabs", "Clear Search")}
                        </button>
                    </div>
                    {searchMatches.length === 0 ? (
                        <div className="bc-empty">
                            {t(
                                "bcSearchEmpty",
                                'No matching settings found. Try searching for "ad", "comment", "duration", "uploader", or "frame".'
                            )}
                        </div>
                    ) : (
                        <div className="bc-card-list">
                            {searchMatches.map((item) => (
                                <SwitchRow
                                    key={item.key}
                                    item={item}
                                    showSectionTag
                                    checked={getBool(item.key)}
                                    disabled={!item.independentOfMaster && !masterEnabled}
                                    onChange={(val) => setBool(item.key, val, item.title)}
                                >
                                    {item.tab === "ui" && (
                                        <div className="bc-search-example-wrap">
                                            <UiCleanerExample
                                                settingKey={item.key as UiCleanerExampleKey}
                                                active={masterEnabled && getBool(item.key)}
                                            />
                                        </div>
                                    )}
                                    {renderFilterRulesLink(item.key)}
                                    {item.key === "cleanerFilterShortVideos" && renderDurationControl()}
                                    {item.key === "cleanerFrameStepper" && renderFpsControl()}
                                </SwitchRow>
                            ))}
                        </div>
                    )}
                </section>
            ) : (
                <>
                    {activeTab === "ui" && (
                        <section
                            id="bc-panel-ui"
                            className="bc-panel"
                            aria-label={viewTitles.ui}
                        >
                            <div className="bc-section-bar">
                                <span className="bc-section-summary">
                                    {t("bcUiSummary", "Hide banners, promotional icons, and clutter as soon as Bilibili pages open.")}
                                </span>
                                <div className="bc-bulk-actions">
                                    <button
                                        type="button"
                                        className="bc-link-btn"
                                        disabled={!masterEnabled || uiActiveCount === uiToggles.length}
                                        onClick={() => setBulkToggles(uiToggles, true, t("bcTabUi", "UI Cleaner"))}
                                    >
                                        {t("bcEnableAll", "Enable All")}
                                    </button>
                                    <button
                                        type="button"
                                        className="bc-link-btn"
                                        disabled={!masterEnabled || uiActiveCount === 0}
                                        onClick={() => setBulkToggles(uiToggles, false, t("bcTabUi", "UI Cleaner"))}
                                    >
                                        {t("bcDisableAll", "Disable All")}
                                    </button>
                                </div>
                            </div>

                            <div className="bc-ui-groups">
                                {uiGroups.map((group) => {
                                    const groupActive = group.items.filter(
                                        (item) => masterEnabled && getBool(item.key)
                                    ).length;
                                    return (
                                        <div key={group.id} className="bc-ui-group" data-ui-group={group.id}>
                                            <div className="bc-ui-group-head">
                                                <div>
                                                    <div className="bc-ui-group-title-row">
                                                        <h3 className="bc-ui-group-title">{group.title}</h3>
                                                        <span className="bc-ui-group-count">
                                                            {groupActive} / {group.items.length}
                                                        </span>
                                                    </div>
                                                    <div className="bc-ui-group-desc">{group.description}</div>
                                                </div>
                                                <div className="bc-bulk-actions">
                                                    <button
                                                        type="button"
                                                        className="bc-link-btn"
                                                        disabled={!masterEnabled || groupActive === group.items.length}
                                                        onClick={() => setBulkToggles(group.items, true, group.title)}
                                                    >
                                                        {t("bcEnableAll", "Enable All")}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="bc-link-btn"
                                                        disabled={!masterEnabled || groupActive === 0}
                                                        onClick={() => setBulkToggles(group.items, false, group.title)}
                                                    >
                                                        {t("bcDisableAll", "Disable All")}
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="bc-ui-group-grid">
                                                {group.items.map((item) => {
                                                    const checked = getBool(item.key);
                                                    const disabled = !masterEnabled;
                                                    const effectiveOn = checked && !disabled;
                                                    return (
                                                        <div
                                                            key={item.key}
                                                            data-cleaner-key={item.key}
                                                            className={`bc-ui-tile ${effectiveOn ? "bc-ui-tile-on" : ""} ${disabled ? "bc-disabled" : ""}`}
                                                        >
                                                            <div className="bc-ui-tile-top">
                                                                <div className="bc-ui-tile-copy">
                                                                    <div className="bc-ui-tile-title">{item.title}</div>
                                                                    <div className="bc-ui-tile-desc">{item.description}</div>
                                                                </div>
                                                                <label className="switch bc-switch">
                                                                    <input
                                                                        type="checkbox"
                                                                        aria-label={item.title}
                                                                        checked={checked}
                                                                        disabled={disabled}
                                                                        onChange={(e) =>
                                                                            setBool(item.key, e.target.checked, item.title)
                                                                        }
                                                                    />
                                                                    <span className="slider round" />
                                                                </label>
                                                            </div>
                                                            <UiCleanerExample
                                                                settingKey={item.key as UiCleanerExampleKey}
                                                                active={effectiveOn}
                                                            />
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    {activeTab === "filters" && (
                        <section
                            id="bc-panel-filters"
                            className="bc-panel"
                            aria-label={viewTitles.filters}
                        >
                            <div className="bc-section-bar">
                                <span className="bc-section-summary">
                                    {t(
                                        "bcFiltersSummary",
                                        "Automatically hide unwanted comments, dynamic posts, and video recommendations as you browse."
                                    )}
                                </span>
                                <div className="bc-bulk-actions">
                                    <button
                                        type="button"
                                        className="bc-link-btn"
                                        disabled={!masterEnabled || filterActiveCount === filterToggles.length}
                                        onClick={() => setBulkToggles(filterToggles, true, t("bcTabFilters", "Content Filters"))}
                                    >
                                        {t("bcEnableAll", "Enable All")}
                                    </button>
                                    <button
                                        type="button"
                                        className="bc-link-btn"
                                        disabled={!masterEnabled || filterActiveCount === 0}
                                        onClick={() => setBulkToggles(filterToggles, false, t("bcTabFilters", "Content Filters"))}
                                    >
                                        {t("bcDisableAll", "Disable All")}
                                    </button>
                                </div>
                            </div>

                            <div className="bc-card-list">
                                {filterToggles.map((item) => (
                                    <SwitchRow
                                        key={item.key}
                                        item={item}
                                        checked={getBool(item.key)}
                                        disabled={!masterEnabled}
                                        onChange={(val) => setBool(item.key, val, item.title)}
                                    >
                                        {renderFilterRulesLink(item.key)}
                                        {item.key === "cleanerFilterShortVideos" && renderDurationControl()}
                                    </SwitchRow>
                                ))}
                            </div>
                        </section>
                    )}

                    {activeTab === "patterns" && (
                        <section
                            id="bc-panel-patterns"
                            className="bc-panel"
                            aria-label={viewTitles.patterns}
                        >
                            <div className="bc-subtabs" role="tablist" aria-label={t("bcPatternGroupsAria", "Rule groups")}>
                                {(Object.keys(patternGroupMeta) as PatternGroupKey[]).map((group) => {
                                    const count = Array.isArray(Config.config[PATTERN_KEY_MAP[group]])
                                        ? Config.config[PATTERN_KEY_MAP[group]].length
                                        : 0;
                                    return (
                                        <button
                                            key={group}
                                            type="button"
                                            role="tab"
                                            data-rule-group={group}
                                            aria-selected={activeGroup === group}
                                            className={`bc-subtab ${activeGroup === group ? "bc-subtab-active" : ""}`}
                                            onClick={() => {
                                                setActiveGroup(group);
                                                setPatternError("");
                                                setConfirmClearGroup(false);
                                            }}
                                        >
                                            <span>{patternGroupMeta[group].title}</span>
                                            <span className="bc-count-chip">{count}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="bc-info-strip">
                                <span>{patternGroupMeta[activeGroup].hint}</span>
                            </div>

                            {/* Live Rule Tester */}
                            <div className="bc-tester-card">
                                <div className="bc-tester-label">{t("bcLiveTester", "Test Your Rules")}</div>
                                <input
                                    type="text"
                                    className="bc-text-input"
                                    placeholder={patternGroupMeta[activeGroup].samplePlaceholder}
                                    value={sampleInput}
                                    onChange={(e) => setSampleInput(e.target.value)}
                                />
                                {sampleResult && (
                                    <div
                                        className={`bc-tester-verdict ${
                                            sampleResult.matched ? "bc-verdict-hit" : "bc-verdict-pass"
                                        }`}
                                    >
                                        {sampleResult.matched ? (
                                            <>
                                                <strong>{t("bcVerdictBlocked", "Hidden")}</strong>{" "}
                                                ({originLabel(sampleResult.origin)}):{" "}
                                                <code>{sampleResult.pattern}</code>
                                            </>
                                        ) : (
                                            <>
                                                <strong>{t("bcVerdictAllowed", "Shown")}</strong> —{" "}
                                                {t(
                                                    "bcVerdictAllowedDesc",
                                                    `no active rule in ${patternGroupMeta[activeGroup].title} matched this text.`,
                                                    [patternGroupMeta[activeGroup].title]
                                                )}
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Add blocking rule form */}
                            <form className="bc-pattern-form" onSubmit={handleAddPattern}>
                                <input
                                    type="text"
                                    className="bc-text-input"
                                    placeholder={t(
                                        "bcAddPatternPlaceholder",
                                        "Enter a keyword or rule to block (e.g. Promo|clickbait)"
                                    )}
                                    value={newPattern}
                                    onChange={(e) => {
                                        setNewPattern(e.target.value);
                                        if (patternError) setPatternError("");
                                    }}
                                />
                                <button type="submit" className="bc-add-btn">
                                    {t("bcAddPattern", "Add Rule")}
                                </button>
                            </form>
                            {patternError && <div className="bc-error">{patternError}</div>}

                            <div className="bc-section-bar">
                                <span className="bc-section-summary">
                                    {t(
                                        "bcCustomPatternsHeading",
                                        `${patternGroupMeta[activeGroup].title} Blocking Rules (${customList.length})`,
                                        [patternGroupMeta[activeGroup].title, String(customList.length)]
                                    )}
                                </span>
                                {customList.length > 0 &&
                                    (!confirmClearGroup ? (
                                        <button
                                            type="button"
                                            className="bc-link-btn bc-link-danger"
                                            onClick={() => setConfirmClearGroup(true)}
                                        >
                                            {t("bcClearGroup", "Clear Group")}
                                        </button>
                                    ) : (
                                        <div className="bc-confirm-group">
                                            <button type="button" className="bc-danger-btn" onClick={handleClearGroup}>
                                                {t("bcConfirmClear", "Confirm Clear")}
                                            </button>
                                            <button
                                                type="button"
                                                className="bc-ghost-btn"
                                                onClick={() => setConfirmClearGroup(false)}
                                            >
                                                {t("cancel", "Cancel")}
                                            </button>
                                        </div>
                                    ))}
                            </div>

                            <div className="bc-pattern-list">
                                {customList.length === 0 ? (
                                    <div className="bc-empty">
                                        {t(
                                            "bcNoCustomPatterns",
                                            `No blocking rules in ${patternGroupMeta[activeGroup].title} yet. Add a keyword or rule above and test it live.`,
                                            [patternGroupMeta[activeGroup].title]
                                        )}
                                    </div>
                                ) : (
                                    customList.map((pat) => (
                                        <div key={pat} className="bc-pattern-item">
                                            <code>{pat}</code>
                                            <div className="bc-pattern-actions">
                                                <button
                                                    type="button"
                                                    className="bc-mini-btn"
                                                    onClick={() => void handleCopyPattern(pat)}
                                                >
                                                    {copiedPattern === pat ? t("bcCopied", "Copied") : t("bcCopy", "Copy")}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="bc-remove-btn"
                                                    onClick={() => handleRemovePattern(pat)}
                                                >
                                                    {t("whitelistRemove", "Remove")}
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </section>
                    )}

                    {activeTab === "player" && (
                        <section
                            id="bc-panel-player"
                            className="bc-panel"
                            aria-label={viewTitles.player}
                        >
                            <div className="bc-section-bar">
                                <span className="bc-section-summary">
                                    {t(
                                        "bcPlayerSummary",
                                        "Frame stepping works independently even when Page & Content Cleaner is paused."
                                    )}
                                </span>
                            </div>

                            <div className="bc-card-list">
                                {playerToggles.map((item) => (
                                    <SwitchRow
                                        key={item.key}
                                        item={item}
                                        checked={getBool(item.key)}
                                        onChange={(val) => setBool(item.key, val, item.title)}
                                    >
                                        {item.key === "cleanerFrameStepper" && renderFpsControl()}
                                    </SwitchRow>
                                ))}
                            </div>
                        </section>
                    )}
                </>
            )}

            <div className={`bc-toast ${toastText ? "bc-toast-visible" : ""}`} role="status" aria-live="polite">
                {toastText && (
                    <>
                        <span className="bc-toast-dot" />
                        <span>{toastText}</span>
                    </>
                )}
            </div>
        </div>
    );
}

export function mountCleanerPreferences(
    container: HTMLElement | null,
    initialTab: CleanerTabId = "ui",
    onNavigateToRules?: (group: PatternGroupKey) => void
): CleanerPreferencesHandle | null {
    if (!container) return null;
    const root = createRoot(container);
    let currentTab: CleanerTabId = initialTab;
    let requestedGroup: PatternGroupKey | undefined;
    let requestedGroupNonce = 0;

    const render = () => {
        root.render(
            <CleanerPreferences
                activeTab={currentTab}
                requestedGroup={requestedGroup}
                requestedGroupNonce={requestedGroupNonce}
                onNavigateToRules={onNavigateToRules}
            />
        );
    };

    render();

    return {
        setActiveTab(tab: CleanerTabId) {
            currentTab = tab;
            render();
        },
        setPatternGroup(group: PatternGroupKey) {
            requestedGroup = group;
            requestedGroupNonce += 1;
            render();
        },
    };
}
