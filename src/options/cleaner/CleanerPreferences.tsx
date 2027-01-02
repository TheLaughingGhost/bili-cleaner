import * as React from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import Config from "../../config";
import {
    assertNever,
    ChargingListMode,
    ChargingUpEntry,
    formatDurationLabel,
    movePatternBetweenGroups,
    normalizeChargingListMode,
    normalizeChargingUpList,
    normalizeTextRulesViewMode,
    PatternGroupKey,
    TextRulesViewMode,
    validateRegexPattern,
} from "../../content/cleanerCore";
import { ChargingListControl } from "./ChargingListControl";
import { CreatorTypesControl } from "./CreatorTypesControl";
import { PaidChargingCard } from "./PaidChargingCard";
import { UiCleanerExample, UiCleanerExampleKey } from "./UiCleanerExamples";
import { translate as t } from "../../utils/i18n";
import {
    isPaidChargingEntryActive,
    normalizePaidChargingList,
    normalizePaidChargingSyncState,
    PaidChargingUpEntry,
    partitionPaidChargingEntries,
} from "../../utils/paidChargingCore";
import { requestPaidChargingSync } from "../../utils/paidChargingSync";

export type UiPageTabId = "ui-header" | "ui-main" | "ui-video" | "ui-dynamic" | "ui-space";
export type CleanerTabId =
    | UiPageTabId
    | "text-rules"
    | "attribute-rules"
    | "charging-rules"
    | "creator-types"
    | "skip-controls"
    | "player";

export function isUiPageTab(tab: CleanerTabId): tab is UiPageTabId {
    return (
        tab === "ui-header" ||
        tab === "ui-main" ||
        tab === "ui-video" ||
        tab === "ui-dynamic" ||
        tab === "ui-space"
    );
}

export interface CleanerPreferencesHandle {
    setActiveTab: (tab: CleanerTabId) => void;
}

type BooleanCleanerKey =
    | "cleanerHideNavApp"
    | "cleanerHideNavMatch"
    | "cleanerHideNavShow"
    | "cleanerHideNavGame"
    | "cleanerHideNavLocation"
    | "cleanerHideSearchPlaceholder"
    | "cleanerHideSearchTrending"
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
    | "cleanerSpaceExpandMoreFilter"
    | "cleanerHideChargingVideos"
    | "cleanerChargingPaidAutoAllow"
    | "cleanerFilterComments"
    | "cleanerFilterStatuses"
    | "cleanerFilterShortVideos"
    | "cleanerFilterVideoTitles"
    | "cleanerFilterUploaders"
    | "cleanerFrameStepper"
    | "cleanerDebugLog"
    | "hideVideoPlayerControls"
    | "hideInfoButtonPlayerControls"
    | "hideStartButtonPlayerControls"
    | "hideUploadButtonPlayerControls"
    | "hideDeleteButtonPlayerControls"
    | "hideSkipButtonPlayerControls"
    | "showTimeWithSkips";

type PlayerToolbarIconKey =
    | "hideInfoButtonPlayerControls"
    | "hideStartButtonPlayerControls"
    | "hideUploadButtonPlayerControls"
    | "hideDeleteButtonPlayerControls"
    | "hideSkipButtonPlayerControls";

type PatternConfigKey =
    | "cleanerCustomCommonPatterns"
    | "cleanerCustomStatusPatterns"
    | "cleanerCustomCommentPatterns"
    | "cleanerCustomVideoPatterns"
    | "cleanerCustomUpPatterns";

const PATTERN_GROUP_ORDER: readonly PatternGroupKey[] = ["common", "comment", "status", "video", "up"];

const PATTERN_KEY_MAP: Record<PatternGroupKey, PatternConfigKey> = {
    common: "cleanerCustomCommonPatterns",
    comment: "cleanerCustomCommentPatterns",
    status: "cleanerCustomStatusPatterns",
    video: "cleanerCustomVideoPatterns",
    up: "cleanerCustomUpPatterns",
};

const GROUP_TO_TEXT_FILTER_KEY: Partial<Record<PatternGroupKey, BooleanCleanerKey>> = {
    comment: "cleanerFilterComments",
    status: "cleanerFilterStatuses",
    video: "cleanerFilterVideoTitles",
    up: "cleanerFilterUploaders",
};

interface PatternGroupMeta {
    title: string;
    hint: string;
}

interface MoveMenuState {
    sourceGroup: PatternGroupKey;
    pattern: string;
    top?: number;
    bottom?: number;
    right: number;
    openUpward: boolean;
    focusFirstItem: boolean;
}

function getPatternGroupMeta(): Record<PatternGroupKey, PatternGroupMeta> {
    return {
        common: {
            title: t("bcGroupCommon", "Common"),
            hint: t("bcGroupCommonHint", "Applies to comments, dynamic posts, and video titles together."),
        },
        comment: {
            title: t("bcGroupComment", "Comments"),
            hint: t("bcGroupCommentHint", "Hides matching comments and replies on videos and posts (also applies Common rules)."),
        },
        status: {
            title: t("bcGroupStatus", "Dynamic Posts"),
            hint: t("bcGroupStatusHint", "Hides matching posts in your dynamic feed (also applies Common rules)."),
        },
        video: {
            title: t("bcGroupVideo", "Video Titles"),
            hint: t("bcGroupVideoHint", "Hides recommended videos with matching titles (also applies Common rules)."),
        },
        up: {
            title: t("bcGroupUp", "Uploaders"),
            hint: t("bcGroupUpHint", "Hides recommended videos from matching uploaders."),
        },
    };
}

interface ToggleItemDef {
    key: BooleanCleanerKey;
    tab: CleanerTabId;
    title: string;
    description: string;
    badge?: string;
    invertedConfig?: boolean;
    exampleKey?: UiCleanerExampleKey;
}

interface UiCleanerGroupDef {
    id: string;
    page: UiPageTabId;
    title: string;
    description: string;
    items: readonly ToggleItemDef[];
}

interface PlayerToolbarIconDef {
    key: PlayerToolbarIconKey;
    iconSrc: string;
    label: string;
}

function getPlayerToolbarIcons(): readonly PlayerToolbarIconDef[] {
    return [
        {
            key: "hideInfoButtonPlayerControls",
            iconSrc: "../icons/PlayerInfoIconSponsorBlocker.svg",
            label: t("playerIconInfo", "Segments List & Import/Export"),
        },
        {
            key: "hideStartButtonPlayerControls",
            iconSrc: "../icons/PlayerStartIconSponsorBlocker.svg",
            label: t("playerIconStart", "Start / End Segment Controls"),
        },
        {
            key: "hideUploadButtonPlayerControls",
            iconSrc: "../icons/PlayerUploadIconSponsorBlocker.svg",
            label: t("playerIconUpload", "Submit & Chapters Controls"),
        },
        {
            key: "hideDeleteButtonPlayerControls",
            iconSrc: "../icons/PlayerDeleteIconSponsorBlocker.svg",
            label: t("playerIconDelete", "Clear Drafts Action"),
        },
        {
            key: "hideSkipButtonPlayerControls",
            iconSrc: "../icons/skipIcon.svg",
            label: t("playerIconSkip", "Jump to Highlight Action"),
        },
    ];
}

function getUiCleanerGroups(): readonly UiCleanerGroupDef[] {
    return [
        {
            id: "nav",
            page: "ui-header",
            title: t("bcUiGroupNavTitle", "Top Navigation Bar Icons"),
            description: t(
                "bcUiGroupNavDesc",
                "Individually hide promotional icons and trending placeholders in the Bilibili header bar."
            ),
            items: [
                {
                    key: "cleanerHideNavApp",
                    tab: "ui-header",
                    title: t("bcHideNavAppTitle", "App Download Icon"),
                    description: t("bcHideNavAppDesc", "Hides the Download App icon and QR code popup."),
                    exampleKey: "cleanerHideNavApp",
                },
                {
                    key: "cleanerHideNavMatch",
                    tab: "ui-header",
                    title: t("bcHideNavMatchTitle", "Esports Match Icon"),
                    description: t("bcHideNavMatchDesc", "Hides the Esports Match navigation icon."),
                    exampleKey: "cleanerHideNavMatch",
                },
                {
                    key: "cleanerHideNavShow",
                    tab: "ui-header",
                    title: t("bcHideNavShowTitle", "Member Shop / Show Icon"),
                    description: t("bcHideNavShowDesc", "Hides the Member Shop / Show navigation icon."),
                    exampleKey: "cleanerHideNavShow",
                },
                {
                    key: "cleanerHideNavGame",
                    tab: "ui-header",
                    title: t("bcHideNavGameTitle", "Game Center Icon"),
                    description: t("bcHideNavGameDesc", "Hides the Game Center navigation icon."),
                    exampleKey: "cleanerHideNavGame",
                },
                {
                    key: "cleanerHideNavLocation",
                    tab: "ui-header",
                    title: t("bcHideNavLocationTitle", "Event & Promo Entry Icon"),
                    description: t("bcHideNavLocationDesc", "Hides seasonal campaign and event entry icons."),
                    exampleKey: "cleanerHideNavLocation",
                },
                {
                    key: "cleanerHideSearchPlaceholder",
                    tab: "ui-header",
                    title: t("bcHideSearchPlaceholderTitle", "Search Bar Placeholder"),
                    description: t(
                        "bcHideSearchPlaceholderDesc",
                        "Hides trending promotional text inside the search box."
                    ),
                    exampleKey: "cleanerHideSearchPlaceholder",
                },
                {
                    key: "cleanerHideSearchTrending",
                    tab: "ui-header",
                    title: t("bcHideSearchTrendingTitle", "Search Popover Trending"),
                    description: t(
                        "bcHideSearchTrendingDesc",
                        "Hides the trending hot-search section inside the search bar popover while keeping search history and suggestions."
                    ),
                    exampleKey: "cleanerHideSearchTrending",
                },
            ],
        },
        {
            id: "home-ads",
            page: "ui-main",
            title: t("bcUiGroupHomeAdsTitle", "Homepage Feed Ad & Promo Cards"),
            description: t(
                "bcUiGroupHomeAdsDesc",
                "Individually hide sponsored, paid course, and promotional cards in homepage feeds."
            ),
            items: [
                {
                    key: "cleanerHideFeedAd",
                    tab: "ui-main",
                    title: t("bcHideFeedAdTitle", "Sponsored Feed Ad Cards"),
                    description: t("bcHideFeedAdDesc", "Hides sponsored ad cards in homepage feeds."),
                    exampleKey: "cleanerHideFeedAd",
                },
                {
                    key: "cleanerHideFeedCheese",
                    tab: "ui-main",
                    title: t("bcHideFeedCheeseTitle", "Paid Course Cards"),
                    description: t("bcHideFeedCheeseDesc", "Hides paid course promo cards in homepage feeds."),
                    exampleKey: "cleanerHideFeedCheese",
                },
                {
                    key: "cleanerHideFeedAdCreative",
                    tab: "ui-main",
                    title: t("bcHideFeedAdCreativeTitle", "Promotional Feed Cards"),
                    description: t("bcHideFeedAdCreativeDesc", "Hides native promotional cards in homepage feeds."),
                    exampleKey: "cleanerHideFeedAdCreative",
                },
            ],
        },
        {
            id: "player-elements",
            page: "ui-video",
            title: t("bcUiGroupPlayerElementsTitle", "Watch Page Sidebar & Banners"),
            description: t(
                "bcUiGroupPlayerElementsDesc",
                "Individually hide sidebar ad cards, promotional banners, and clutter blocks on video watch pages."
            ),
            items: [
                {
                    key: "cleanerHideVideoAdSmall",
                    tab: "ui-video",
                    title: t("bcHideVideoAdSmallTitle", "Sidebar Small Ad Cards"),
                    description: t("bcHideVideoAdSmallDesc", "Hides compact ad cards on video watch sidebars."),
                    exampleKey: "cleanerHideVideoAdSmall",
                },
                {
                    key: "cleanerHideVideoGameSmall",
                    tab: "ui-video",
                    title: t("bcHideVideoGameSmallTitle", "Sidebar Small Game Cards"),
                    description: t("bcHideVideoGameSmallDesc", "Hides compact game promo cards on video watch sidebars."),
                    exampleKey: "cleanerHideVideoGameSmall",
                },
                {
                    key: "cleanerHideVideoResourceList",
                    tab: "ui-video",
                    title: t("bcHideVideoResourceListTitle", "Resource List Panel"),
                    description: t("bcHideVideoResourceListDesc", "Hides the promotional resource list section."),
                    exampleKey: "cleanerHideVideoResourceList",
                },
                {
                    key: "cleanerHideVideoCopyright",
                    tab: "ui-video",
                    title: t("bcHideVideoCopyrightTitle", "Copyright Badge"),
                    description: t("bcHideVideoCopyrightDesc", "Hides the copyright notice tag under the video title."),
                    exampleKey: "cleanerHideVideoCopyright",
                },
                {
                    key: "cleanerHideVideoVipEntry",
                    tab: "ui-video",
                    title: t("bcHideVideoVipEntryTitle", "VIP Entry Banner"),
                    description: t("bcHideVideoVipEntryDesc", "Hides the Big VIP promotional entry banner."),
                    exampleKey: "cleanerHideVideoVipEntry",
                },
                {
                    key: "cleanerHideVideoNote",
                    tab: "ui-video",
                    title: t("bcHideVideoNoteTitle", "Video Notes Entry"),
                    description: t("bcHideVideoNoteDesc", "Hides the video notes prompt block."),
                    exampleKey: "cleanerHideVideoNote",
                },
                {
                    key: "cleanerHideVideoPortButton",
                    tab: "ui-video",
                    title: t("bcHideVideoPortButtonTitle", "Extra Action Button"),
                    description: t("bcHideVideoPortButtonDesc", "Hides the extra third-party button under the player."),
                    exampleKey: "cleanerHideVideoPortButton",
                },
            ],
        },
        {
            id: "dynamic",
            page: "ui-dynamic",
            title: t("bcUiGroupDynamicTitle", "Dynamic Feed Layout"),
            description: t(
                "bcUiGroupDynamicDesc",
                "Individually adjust the dynamic feed layout and trending sidebar."
            ),
            items: [
                {
                    key: "cleanerDynamicCompactWidth",
                    tab: "ui-dynamic",
                    title: t("bcDynamicCompactWidthTitle", "Compact Centered Layout"),
                    description: t(
                        "bcDynamicCompactWidthDesc",
                        "Centers the dynamic feed at 45% width for cleaner reading."
                    ),
                    exampleKey: "cleanerDynamicCompactWidth",
                },
                {
                    key: "cleanerDynamicHideTrending",
                    tab: "ui-dynamic",
                    title: t("bcDynamicHideTrendingTitle", "Trending Search Sidebar"),
                    description: t(
                        "bcDynamicHideTrendingDesc",
                        "Hides the trending topics card in the dynamic feed sidebar."
                    ),
                    exampleKey: "cleanerDynamicHideTrending",
                },
            ],
        },
        {
            id: "space",
            page: "ui-space",
            title: t("bcUiGroupSpaceTitle", "Creator Space"),
            description: t(
                "bcUiGroupSpaceDesc",
                "Streamline filter controls on creator upload pages."
            ),
            items: [
                {
                    key: "cleanerSpaceExpandMoreFilter",
                    tab: "ui-space",
                    title: t("bcSpaceExpandMoreTitle", "Inline Space Video Filters"),
                    description: t(
                        "bcSpaceExpandMoreDesc",
                        "Replaces the More Filters button on creator upload pages with inline filter pills separated by a vertical divider."
                    ),
                    exampleKey: "cleanerSpaceExpandMoreFilter",
                },
            ],
        },
    ];
}

function getPlayerControlsToggles(): readonly ToggleItemDef[] {
    return [
        {
            key: "hideVideoPlayerControls",
            tab: "skip-controls",
            title: t("showButtons", "Show Video Fragments Panel in Right Sidebar"),
            description: t(
                "hideButtonsDescription",
                "Show or hide the video fragment management panel at the top of the right sidebar on Bilibili watch pages."
            ),
            invertedConfig: true,
        },
        {
            key: "showTimeWithSkips",
            tab: "skip-controls",
            title: t("showTimeWithSkips", "Show Time With Skips Removed"),
            description: t(
                "showTimeWithSkipsDescription",
                "Displays the total video duration minus skipped segments in brackets next to the player timestamp."
            ),
        },
    ];
}

function getTextFilterToggles(): readonly ToggleItemDef[] {
    return [
        {
            key: "cleanerFilterComments",
            tab: "text-rules",
            title: t("bcFilterCommentsTitle", "Filter Comments"),
            description: t(
                "bcFilterCommentsDesc",
                "Hides comments and replies that match your Common or Comments blocking rules."
            ),
        },
        {
            key: "cleanerFilterStatuses",
            tab: "text-rules",
            title: t("bcFilterStatusesTitle", "Filter Dynamic Feed Posts"),
            description: t(
                "bcFilterStatusesDesc",
                "Hides dynamic feed posts that match your Common or Dynamic Posts blocking rules."
            ),
        },
        {
            key: "cleanerFilterVideoTitles",
            tab: "text-rules",
            title: t("bcFilterVideoTitlesTitle", "Filter Videos by Title"),
            description: t(
                "bcFilterVideoTitlesDesc",
                "Hides recommended videos whose titles match your Common or Video Titles blocking rules."
            ),
        },
        {
            key: "cleanerFilterUploaders",
            tab: "text-rules",
            title: t("bcFilterUploadersTitle", "Filter Videos by Uploader"),
            description: t(
                "bcFilterUploadersDesc",
                "Hides recommended videos from uploaders matching your Uploaders blocking rules."
            ),
        },
    ];
}

function getAttributeFilterToggles(): readonly ToggleItemDef[] {
    return [
        {
            key: "cleanerFilterShortVideos",
            tab: "attribute-rules",
            title: t("bcFilterShortVideosTitle", "Filter Short Videos by Duration"),
            description: t(
                "bcFilterShortVideosDesc",
                "Hides recommended videos shorter than the minimum duration threshold below."
            ),
            badge: t("bcBadgeDuration", "Duration"),
        },
    ];
}

function getPlayerToggles(): readonly ToggleItemDef[] {
    return [
        {
            key: "cleanerFrameStepper",
            tab: "player",
            title: t("bcFrameStepperTitle", "Frame-by-Frame Keyboard Stepping"),
            description: t(
                "bcFrameStepperDesc",
                "Press Comma (,) or Period (.) to move backward or forward one frame at a time. Automatically pauses playback and ignores typing inside text fields."
            ),
            badge: t("bcBadgeHotkey", "Shortcut"),
        },
    ];
}

const FPS_OPTIONS: readonly number[] = [24, 30, 60, 120];

const FEATURE_COUNT_KEYS: readonly BooleanCleanerKey[] = [
    "cleanerHideNavApp",
    "cleanerHideNavMatch",
    "cleanerHideNavShow",
    "cleanerHideNavGame",
    "cleanerHideNavLocation",
    "cleanerHideSearchPlaceholder",
    "cleanerHideSearchTrending",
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
    "cleanerSpaceExpandMoreFilter",
    "cleanerHideChargingVideos",
    "cleanerChargingPaidAutoAllow",
    "cleanerFilterComments",
    "cleanerFilterStatuses",
    "cleanerFilterShortVideos",
    "cleanerFilterVideoTitles",
    "cleanerFilterUploaders",
    "cleanerFrameStepper",
];

function readRawConfigBool(key: BooleanCleanerKey): boolean {
    const raw = Config.config[key];
    if (typeof raw === "boolean") {
        return raw;
    }
    return Boolean(Config.syncDefaults[key]);
}

function SwitchRow({
    item,
    checked,
    disabled,
    onChange,
    children,
}: {
    item: ToggleItemDef;
    checked: boolean;
    disabled?: boolean;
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
    activeTab = "ui-header",
}: {
    activeTab?: CleanerTabId;
}): JSX.Element {
    const [, forceRender] = React.useReducer((x: number) => x + 1, 0);
    const [activeRuleGroup, setActiveRuleGroup] = React.useState<PatternGroupKey>("common");
    const [patternDrafts, setPatternDrafts] = React.useState<Record<PatternGroupKey, string>>({
        common: "",
        comment: "",
        status: "",
        video: "",
        up: "",
    });
    const [patternErrors, setPatternErrors] = React.useState<Partial<Record<PatternGroupKey, string>>>({});
    const [copiedPatternKey, setCopiedPatternKey] = React.useState<string | null>(null);
    const [openMoveMenu, setOpenMoveMenu] = React.useState<MoveMenuState | null>(null);
    const [paidSyncing, setPaidSyncing] = React.useState(false);
    const [toastText, setToastText] = React.useState<string | null>(null);

    const toastTimerRef = React.useRef<number | null>(null);
    const moveMenuRef = React.useRef<HTMLDivElement | null>(null);
    const moveTriggerRef = React.useRef<HTMLButtonElement | null>(null);

    const closeMoveMenu = React.useCallback((restoreFocus = false) => {
        setOpenMoveMenu(null);
        if (restoreFocus && moveTriggerRef.current && moveTriggerRef.current.isConnected) {
            moveTriggerRef.current.focus();
        }
    }, []);

    React.useEffect(() => {
        setOpenMoveMenu(null);
    }, [activeTab, activeRuleGroup]);

    React.useEffect(() => {
        if (activeTab !== "charging-rules") {
            return;
        }
        if (
            Config.config.enableCreatorCleaner === false ||
            Config.config.cleanerHideChargingVideos === false ||
            Config.config.cleanerChargingPaidAutoAllow === false
        ) {
            return;
        }
        void requestPaidChargingSync(false).then((res) => {
            if (!res.skipped) {
                forceRender();
            }
        });
    }, [activeTab]);

    React.useLayoutEffect(() => {
        if (!openMoveMenu) {
            return;
        }
        const menuEl = moveMenuRef.current;
        if (!menuEl) {
            return;
        }
        if (openMoveMenu.focusFirstItem) {
            const firstItem = menuEl.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)');
            if (firstItem) {
                firstItem.focus({ preventScroll: true });
                return;
            }
        }
        menuEl.focus({ preventScroll: true });
    }, [openMoveMenu]);

    React.useEffect(() => {
        if (!openMoveMenu) {
            return undefined;
        }

        const onPointerDown = (event: PointerEvent) => {
            const target = event.target;
            if (
                target instanceof Node &&
                (moveMenuRef.current?.contains(target) || moveTriggerRef.current?.contains(target))
            ) {
                return;
            }
            closeMoveMenu(false);
        };

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                closeMoveMenu(true);
            }
        };

        const onViewportChange = () => {
            closeMoveMenu(false);
        };

        document.addEventListener("pointerdown", onPointerDown);
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("resize", onViewportChange);
        window.addEventListener("scroll", onViewportChange, true);

        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("resize", onViewportChange);
            window.removeEventListener("scroll", onViewportChange, true);
        };
    }, [openMoveMenu, closeMoveMenu]);

    const patternGroupMeta = React.useMemo(() => getPatternGroupMeta(), []);
    const uiGroups = React.useMemo(() => getUiCleanerGroups(), []);
    const playerControlsToggles = React.useMemo(() => getPlayerControlsToggles(), []);
    const playerToolbarIcons = React.useMemo(() => getPlayerToolbarIcons(), []);
    const textFilterToggles = React.useMemo(() => getTextFilterToggles(), []);
    const attributeFilterToggles = React.useMemo(() => getAttributeFilterToggles(), []);
    const playerToggles = React.useMemo(() => getPlayerToggles(), []);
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
        if (toastTimerRef.current !== null) {
            window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
            setToastText(null);
            toastTimerRef.current = null;
        }, 2000);
    }, []);

    React.useEffect(() => {
        const listener = () => forceRender();
        const localListener = (changes: Record<string, chrome.storage.StorageChange>) => {
            if ("cleanerChargingPaidUpList" in changes || "cleanerChargingPaidSyncState" in changes) {
                forceRender();
            }
        };
        Config.configSyncListeners.push(listener);
        Config.configLocalListeners.push(localListener);
        return () => {
            const idx = Config.configSyncListeners.indexOf(listener);
            if (idx >= 0) {
                Config.configSyncListeners.splice(idx, 1);
            }
            const localIdx = Config.configLocalListeners.indexOf(localListener);
            if (localIdx >= 0) {
                Config.configLocalListeners.splice(localIdx, 1);
            }
            if (toastTimerRef.current !== null) {
                window.clearTimeout(toastTimerRef.current);
            }
        };
    }, []);

    const getBool = (key: BooleanCleanerKey, inverted = false): boolean => {
        const raw = readRawConfigBool(key);
        return inverted ? !raw : raw;
    };

    const setBool = (key: BooleanCleanerKey, value: boolean, label?: string, inverted = false) => {
        Config.config[key] = inverted ? !value : value;
        forceRender();
        const stateText = value ? t("bcStateOn", "On") : t("bcStateOff", "Off");
        showToast(label ? `${label}: ${stateText}` : t("bcToastSaved", "Saved & synced"));
    };

    const getItemChecked = (item: ToggleItemDef): boolean => getBool(item.key, Boolean(item.invertedConfig));

    const setItemChecked = (item: ToggleItemDef, nextChecked: boolean) => {
        setBool(item.key, nextChecked, item.title, Boolean(item.invertedConfig));
    };

    const setBulkToggles = (items: readonly ToggleItemDef[], next: boolean, sectionTitle: string) => {
        for (const item of items) {
            Config.config[item.key] = item.invertedConfig ? !next : next;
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

    const rulesViewMode: TextRulesViewMode = normalizeTextRulesViewMode(Config.config.cleanerTextRulesViewMode);

    const handleRulesViewModeChange = (nextMode: TextRulesViewMode) => {
        if (rulesViewMode === nextMode) {
            return;
        }
        setOpenMoveMenu(null);
        Config.config.cleanerTextRulesViewMode = nextMode;
        forceRender();
    };

    const isUiCleanerEnabled = Config.config.enableUiCleaner !== false;
    const isContentCleanerEnabled = Config.config.enableContentCleaner !== false;
    const isCreatorCleanerEnabled = Config.config.enableCreatorCleaner !== false;
    const isChargingCleanerEnabled = isCreatorCleanerEnabled && Config.config.cleanerHideChargingVideos !== false;
    const isVideoCleanerEnabled = !Config.config.disableSkipping;

    const isModuleEnabledForKey = (key: BooleanCleanerKey): boolean => {
        if (
            key === "cleanerFrameStepper" ||
            key === "hideVideoPlayerControls" ||
            key === "hideInfoButtonPlayerControls" ||
            key === "hideStartButtonPlayerControls" ||
            key === "hideUploadButtonPlayerControls" ||
            key === "hideDeleteButtonPlayerControls" ||
            key === "hideSkipButtonPlayerControls" ||
            key === "showTimeWithSkips"
        ) {
            return isVideoCleanerEnabled;
        }
        if (key === "cleanerHideChargingVideos" || key === "cleanerChargingPaidAutoAllow") {
            return isChargingCleanerEnabled;
        }
        if (
            key === "cleanerFilterComments" ||
            key === "cleanerFilterStatuses" ||
            key === "cleanerFilterShortVideos" ||
            key === "cleanerFilterVideoTitles" ||
            key === "cleanerFilterUploaders"
        ) {
            return isContentCleanerEnabled;
        }
        return isUiCleanerEnabled;
    };

    const activeFeatureCount = FEATURE_COUNT_KEYS.filter((k) => isModuleEnabledForKey(k) && getBool(k)).length;

    const activePageGroups = React.useMemo(
        () => (isUiPageTab(activeTab) ? uiGroups.filter((g) => g.page === activeTab) : []),
        [activeTab, uiGroups]
    );
    const activePageToggles = React.useMemo(
        () => activePageGroups.flatMap((g) => g.items),
        [activePageGroups]
    );
    const activePageEnabledCount = activePageToggles.filter((item) => getItemChecked(item)).length;
    const textFilterActiveCount = textFilterToggles.filter((item) => getItemChecked(item)).length;
    const attributeFilterActiveCount = attributeFilterToggles.filter((item) => getItemChecked(item)).length;
    const commonRulesActive =
        getBool("cleanerFilterComments") || getBool("cleanerFilterStatuses") || getBool("cleanerFilterVideoTitles");

    const isRuleGroupActive = (group: PatternGroupKey): boolean => {
        if (group === "common") {
            return commonRulesActive;
        }
        const filterKey = GROUP_TO_TEXT_FILTER_KEY[group];
        return filterKey ? getBool(filterKey) : false;
    };

    const getGroupRules = (group: PatternGroupKey): string[] => {
        const key = PATTERN_KEY_MAP[group];
        return Array.isArray(Config.config[key]) ? Config.config[key] : [];
    };

    const handleAddPattern = (group: PatternGroupKey, e: React.FormEvent) => {
        e.preventDefault();
        const rawDraft = patternDrafts[group] || "";
        const lines = rawDraft
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);

        if (lines.length === 0) {
            setPatternErrors((prev) => ({
                ...prev,
                [group]: t("bcErrEmptyPattern", "Please enter a keyword or blocking rule."),
            }));
            return;
        }

        const existing = getGroupRules(group);
        const nextList = [...existing];
        let added = 0;
        for (const line of lines) {
            const check = validateRegexPattern(line);
            if (!check.ok) {
                const detail = "error" in check ? check.error : "syntax error";
                setPatternErrors((prev) => ({
                    ...prev,
                    [group]: t("bcErrInvalidPattern", `Invalid rule "${line}": ${detail}`, [line, detail]),
                }));
                return;
            }
            if (!nextList.includes(line)) {
                nextList.push(line);
                added++;
            }
        }

        if (added === 0) {
            setPatternErrors((prev) => ({
                ...prev,
                [group]: t("bcErrDuplicatePattern", "This rule already exists in this group."),
            }));
            return;
        }

        Config.config[PATTERN_KEY_MAP[group]] = nextList;
        setPatternDrafts((prev) => ({ ...prev, [group]: "" }));
        setPatternErrors((prev) => ({ ...prev, [group]: "" }));
        forceRender();
        showToast(
            added === 1
                ? t("bcToastAddedPatternOne", "Added blocking rule")
                : t("bcToastAddedPatternMany", `Added ${added} blocking rules`, [String(added)])
        );
    };

    const handleRemovePattern = (group: PatternGroupKey, pattern: string) => {
        const existing = getGroupRules(group);
        const nextList = existing.filter((item) => item !== pattern);
        Config.config[PATTERN_KEY_MAP[group]] = nextList;
        if (openMoveMenu && openMoveMenu.sourceGroup === group && openMoveMenu.pattern === pattern) {
            setOpenMoveMenu(null);
        }
        forceRender();
        showToast(t("bcToastRemovedPattern", "Removed blocking rule"));
    };

    const handleMovePattern = (
        fromGroup: PatternGroupKey,
        toGroup: PatternGroupKey,
        pattern: string
    ) => {
        const result = movePatternBetweenGroups(
            fromGroup,
            toGroup,
            getGroupRules(fromGroup),
            getGroupRules(toGroup),
            pattern
        );
        setOpenMoveMenu(null);
        if (!result.moved) {
            return;
        }

        // Write destination before removing from source so a rule cannot be lost if sync is interrupted.
        Config.config[PATTERN_KEY_MAP[toGroup]] = result.targetList;
        Config.config[PATTERN_KEY_MAP[fromGroup]] = result.sourceList;
        forceRender();

        const sourceTitle = patternGroupMeta[fromGroup].title;
        const targetTitle = patternGroupMeta[toGroup].title;
        if (result.alreadyInTarget) {
            showToast(
                t(
                    "bcToastMovedPatternDuplicate",
                    `Already in ${targetTitle} — removed from ${sourceTitle}`,
                    [targetTitle, sourceTitle]
                )
            );
        } else {
            showToast(t("bcToastMovedPattern", `Moved rule to ${targetTitle}`, [targetTitle]));
        }
    };

    const toggleMoveMenu = (
        sourceGroup: PatternGroupKey,
        pattern: string,
        triggerEl: HTMLButtonElement,
        openedByKeyboard: boolean
    ) => {
        if (
            openMoveMenu &&
            openMoveMenu.sourceGroup === sourceGroup &&
            openMoveMenu.pattern === pattern
        ) {
            moveTriggerRef.current = triggerEl;
            closeMoveMenu(false);
            return;
        }

        const rect = triggerEl.getBoundingClientRect();
        const estimatedMenuHeight = 204;
        const spaceBelow = window.innerHeight - rect.bottom;
        const openUpward = spaceBelow < estimatedMenuHeight && rect.top > spaceBelow;
        const maxRight = Math.max(12, window.innerWidth - 220);
        const right = Math.min(maxRight, Math.max(12, Math.round(window.innerWidth - rect.right)));

        moveTriggerRef.current = triggerEl;
        setOpenMoveMenu({
            sourceGroup,
            pattern,
            top: openUpward ? undefined : Math.max(12, Math.round(rect.bottom + 6)),
            bottom: openUpward ? Math.max(12, Math.round(window.innerHeight - rect.top + 6)) : undefined,
            right,
            openUpward,
            focusFirstItem: openedByKeyboard,
        });
    };

    const handleMoveMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        const menuEl = moveMenuRef.current;
        if (!menuEl) {
            return;
        }
        const items = Array.from(menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'));
        if (items.length === 0) {
            return;
        }
        const currentIndex = items.findIndex((item) => item === document.activeElement);
        if (event.key === "ArrowDown") {
            event.preventDefault();
            const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
            items[nextIndex].focus();
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            const prevIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
            items[prevIndex].focus();
        } else if (event.key === "Home") {
            event.preventDefault();
            items[0].focus();
        } else if (event.key === "End") {
            event.preventDefault();
            items[items.length - 1].focus();
        } else if (event.key === "Tab") {
            closeMoveMenu(false);
        }
    };

    const handleCopyPattern = async (group: PatternGroupKey, pat: string) => {
        const token = `${group}:${pat}`;
        try {
            await navigator.clipboard.writeText(pat);
            setCopiedPatternKey(token);
            window.setTimeout(() => setCopiedPatternKey((curr) => (curr === token ? null : curr)), 1400);
        } catch {
            // Clipboard unavailable in restricted context
        }
    };

    const currentDuration = Number.isFinite(Number(Config.config.cleanerMinVideoDuration))
        ? Math.max(0, Number(Config.config.cleanerMinVideoDuration))
        : 30;
    const currentFps = Number(Config.config.cleanerFrameStepFps) || 60;
    const msPerFrame = (1000 / currentFps).toFixed(1);
    const currentDurationLabel = currentDuration === 0 ? t("bcDurationOff", "Off") : formatDurationLabel(currentDuration);

    const activeMoveMenu =
        openMoveMenu &&
        activeTab === "text-rules" &&
        openMoveMenu.sourceGroup === activeRuleGroup &&
        isRuleGroupActive(openMoveMenu.sourceGroup) &&
        getGroupRules(openMoveMenu.sourceGroup).includes(openMoveMenu.pattern)
            ? openMoveMenu
            : null;

    const renderPatternRowItem = (
        group: PatternGroupKey,
        pat: string,
        viewMode: TextRulesViewMode,
        disabled: boolean
    ): JSX.Element => {
        const copyToken = `${group}:${pat}`;
        const isCopied = copiedPatternKey === copyToken;
        const isMoveMenuOpen =
            Boolean(activeMoveMenu) &&
            activeMoveMenu.sourceGroup === group &&
            activeMoveMenu.pattern === pat;
        const moveLabel = t("bcMoveRule", "Move");
        const moveAriaLabel = t("bcMovePatternAria", `Move rule "${pat}" to another group`, [pat]);
        const copyLabel = isCopied ? t("bcCopied", "Copied") : t("bcCopy", "Copy");
        const removeLabel = t("whitelistRemove", "Remove");

        switch (viewMode) {
            case "list":
                return (
                    <div key={pat} className="bc-pattern-item" data-rule-card-mode="list">
                        <code>{pat}</code>
                        <div className="bc-pattern-actions">
                            <button
                                type="button"
                                className={`bc-mini-btn bc-move-btn ${isMoveMenuOpen ? "bc-move-btn-open" : ""}`}
                                disabled={disabled}
                                aria-haspopup="menu"
                                aria-expanded={isMoveMenuOpen}
                                aria-label={moveAriaLabel}
                                data-move-pattern={pat}
                                onClick={(e) => toggleMoveMenu(group, pat, e.currentTarget, e.detail === 0)}
                            >
                                <span>{moveLabel}</span>
                                <svg
                                    className="bc-move-chevron"
                                    viewBox="0 0 12 12"
                                    fill="none"
                                    aria-hidden="true"
                                >
                                    <path
                                        d="M3 4.5L6 7.5L9 4.5"
                                        stroke="currentColor"
                                        strokeWidth="1.5"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                            </button>
                            <button
                                type="button"
                                className="bc-mini-btn"
                                disabled={disabled}
                                onClick={() => void handleCopyPattern(group, pat)}
                            >
                                {copyLabel}
                            </button>
                            <button
                                type="button"
                                className="bc-remove-btn"
                                disabled={disabled}
                                onClick={() => handleRemovePattern(group, pat)}
                            >
                                {removeLabel}
                            </button>
                        </div>
                    </div>
                );
            case "cards":
                return (
                    <div key={pat} className="bc-pattern-item bc-pattern-item-card" data-rule-card-mode="cards">
                        <code title={pat}>{pat}</code>
                        <div className="bc-pattern-actions bc-pattern-actions-icons">
                            <button
                                type="button"
                                className={`bc-rule-icon-btn ${isMoveMenuOpen ? "bc-move-btn-open" : ""}`}
                                disabled={disabled}
                                aria-haspopup="menu"
                                aria-expanded={isMoveMenuOpen}
                                aria-label={moveAriaLabel}
                                data-bc-tip={moveLabel}
                                data-move-pattern={pat}
                                onClick={(e) => toggleMoveMenu(group, pat, e.currentTarget, e.detail === 0)}
                            >
                                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                    <path
                                        d="M2.5 5.5H10.5M10.5 5.5L8 3M10.5 5.5L8 8M13.5 10.5H5.5M5.5 10.5L8 8M5.5 10.5L8 13"
                                        stroke="currentColor"
                                        strokeWidth="1.45"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                            </button>
                            <button
                                type="button"
                                className={`bc-rule-icon-btn ${isCopied ? "bc-rule-icon-btn-copied" : ""}`}
                                disabled={disabled}
                                aria-label={`${copyLabel}: ${pat}`}
                                data-bc-tip={copyLabel}
                                data-copy-pattern={pat}
                                onClick={() => void handleCopyPattern(group, pat)}
                            >
                                {isCopied ? (
                                    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                        <path
                                            d="M3.5 8.5L6.5 11.5L12.5 4.5"
                                            stroke="currentColor"
                                            strokeWidth="1.65"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        />
                                    </svg>
                                ) : (
                                    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                        <rect
                                            x="5.5"
                                            y="5.5"
                                            width="7.5"
                                            height="7.5"
                                            rx="1.6"
                                            stroke="currentColor"
                                            strokeWidth="1.4"
                                        />
                                        <path
                                            d="M3.5 10.5H3.1C2.49 10.5 2 10.01 2 9.4V3.6C2 2.99 2.49 2.5 3.1 2.5H8.9C9.51 2.5 10 2.99 10 3.6V4"
                                            stroke="currentColor"
                                            strokeWidth="1.4"
                                            strokeLinecap="round"
                                        />
                                    </svg>
                                )}
                            </button>
                            <button
                                type="button"
                                className="bc-rule-icon-btn bc-rule-icon-btn-danger"
                                disabled={disabled}
                                aria-label={`${removeLabel}: ${pat}`}
                                data-bc-tip={removeLabel}
                                data-bc-tip-align="right"
                                data-remove-pattern={pat}
                                onClick={() => handleRemovePattern(group, pat)}
                            >
                                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                    <path
                                        d="M3 4.5H13M6.2 4.5V3.3C6.2 2.86 6.56 2.5 7 2.5H9C9.44 2.5 9.8 2.86 9.8 3.3V4.5M4.4 4.5L5 12.6C5.04 13.11 5.46 13.5 5.97 13.5H10.03C10.54 13.5 10.96 13.11 11 12.6L11.6 4.5"
                                        stroke="currentColor"
                                        strokeWidth="1.4"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                            </button>
                        </div>
                    </div>
                );
            default:
                return assertNever(viewMode);
        }
    };

    const renderInlineRuleEditor = (group: PatternGroupKey, disabled = false) => {
        const list = getGroupRules(group);
        const draft = patternDrafts[group] || "";
        const errorText = patternErrors[group] || "";
        const groupTitle = patternGroupMeta[group].title;
        const listViewLabel = t("bcRulesViewList", "List view");
        const cardsViewLabel = t("bcRulesViewCards", "Compact cards view");

        return (
            <div className={`bc-subpanel bc-inline-rules ${disabled ? "bc-disabled" : ""}`} data-rule-group={group}>
                <div className="bc-inline-rules-head">
                    <div className="bc-inline-rules-meta">
                        <span>
                            {t(
                                "bcCustomPatternsHeading",
                                `${groupTitle} Blocking Rules (${list.length})`,
                                [groupTitle, String(list.length)]
                            )}
                        </span>
                    </div>
                    <div
                        className="bc-rules-view-switcher"
                        role="radiogroup"
                        aria-label={t("bcTextRulesViewModeAria", "Text Rules View Mode")}
                        data-rules-view-switcher="true"
                    >
                        <button
                            type="button"
                            role="radio"
                            aria-checked={rulesViewMode === "list"}
                            aria-label={listViewLabel}
                            data-bc-tip={listViewLabel}
                            data-rules-view-option="list"
                            disabled={disabled}
                            className="bc-rules-view-btn"
                            onClick={() => handleRulesViewModeChange("list")}
                        >
                            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                <path
                                    d="M2.5 4.25H13.5M2.5 8H13.5M2.5 11.75H13.5"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                />
                            </svg>
                        </button>
                        <button
                            type="button"
                            role="radio"
                            aria-checked={rulesViewMode === "cards"}
                            aria-label={cardsViewLabel}
                            data-bc-tip={cardsViewLabel}
                            data-bc-tip-align="right"
                            data-rules-view-option="cards"
                            disabled={disabled}
                            className="bc-rules-view-btn"
                            onClick={() => handleRulesViewModeChange("cards")}
                        >
                            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                <rect x="2.25" y="2.5" width="4.8" height="4.4" rx="1.1" stroke="currentColor" strokeWidth="1.4" />
                                <rect x="8.95" y="2.5" width="4.8" height="4.4" rx="1.1" stroke="currentColor" strokeWidth="1.4" />
                                <rect x="2.25" y="9.1" width="4.8" height="4.4" rx="1.1" stroke="currentColor" strokeWidth="1.4" />
                                <rect x="8.95" y="9.1" width="4.8" height="4.4" rx="1.1" stroke="currentColor" strokeWidth="1.4" />
                            </svg>
                        </button>
                    </div>
                </div>

                <form className="bc-pattern-form" onSubmit={(e) => handleAddPattern(group, e)}>
                    <input
                        type="text"
                        className="bc-text-input"
                        disabled={disabled}
                        placeholder={t(
                            "bcAddPatternPlaceholder",
                            "Enter a keyword or rule to block (e.g. Promo|clickbait)"
                        )}
                        value={draft}
                        onChange={(e) => {
                            const val = e.target.value;
                            setPatternDrafts((prev) => ({ ...prev, [group]: val }));
                            if (errorText) {
                                setPatternErrors((prev) => ({ ...prev, [group]: "" }));
                            }
                        }}
                    />
                    <button type="submit" className="bc-add-btn" disabled={disabled}>
                        {t("bcAddPattern", "Add Rule")}
                    </button>
                </form>
                {errorText && <div className="bc-error">{errorText}</div>}

                {list.length === 0 ? (
                    <div className="bc-inline-empty">
                        {t(
                            "bcNoCustomPatterns",
                            `No blocking rules in ${groupTitle} yet. Add a keyword or rule above.`,
                            [groupTitle]
                        )}
                    </div>
                ) : (
                    <div
                        className={`bc-pattern-list ${rulesViewMode === "cards" ? "bc-pattern-list-cards" : ""}`}
                        data-rules-view={rulesViewMode}
                    >
                        {list.map((pat) => renderPatternRowItem(group, pat, rulesViewMode, disabled))}
                    </div>
                )}
            </div>
        );
    };

    const renderPlayerToolbarIconsSubgrid = () => {
        const showPlayerButtons = getBool("hideVideoPlayerControls", true);
        if (!showPlayerButtons) {
            return null;
        }
        return (
            <div className="bc-player-icons-block">
                <div className="bc-player-icons-header">
                    {t("playerIconsGroupTitle", "Sidebar Panel Controls")}
                </div>
                <div className="bc-player-icons-grid">
                    {playerToolbarIcons.map((iconItem) => {
                        const iconVisible = getBool(iconItem.key, true);
                        return (
                            <div
                                key={iconItem.key}
                                className="bc-player-icon-tile"
                                data-cleaner-key={iconItem.key}
                            >
                                <div className="bc-player-icon-label">
                                    <img
                                        src={iconItem.iconSrc}
                                        className="bc-player-icon-preview"
                                        alt=""
                                    />
                                    <span>{iconItem.label}</span>
                                </div>
                                <label className="switch bc-switch">
                                    <input
                                        type="checkbox"
                                        aria-label={iconItem.label}
                                        checked={iconVisible}
                                        onChange={(e) =>
                                            setBool(iconItem.key, e.target.checked, iconItem.label, true)
                                        }
                                    />
                                    <span className="slider round" />
                                </label>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    const chargingMode: ChargingListMode = normalizeChargingListMode(Config.config.cleanerChargingListMode);
    const chargingList: ChargingUpEntry[] = normalizeChargingUpList(Config.config.cleanerChargingUpList);
    const paidChargingEnabled = getBool("cleanerChargingPaidAutoAllow");
    const paidChargingEntries: PaidChargingUpEntry[] = normalizePaidChargingList(
        Config.local?.cleanerChargingPaidUpList
    );
    const paidChargingSyncState = normalizePaidChargingSyncState(Config.local?.cleanerChargingPaidSyncState);
    const activePaidChargingCount = partitionPaidChargingEntries(paidChargingEntries).active.length;

    const handleChargingModeChange = (nextMode: ChargingListMode) => {
        Config.config.cleanerChargingListMode = nextMode;
        forceRender();
        let label: string;
        switch (nextMode) {
            case "allowlist":
                label = t("bcChargingModeAllowlist", "Allowlist");
                break;
            case "blocklist":
                label = t("bcChargingModeBlocklist", "Blocklist");
                break;
            default:
                label = assertNever(nextMode);
        }
        showToast(t("bcChargingToastMode", `Charge-only mode: ${label}`, [label]));
    };

    const handleChargingListChange = (nextList: ChargingUpEntry[], toastMessage: string) => {
        Config.config.cleanerChargingUpList = normalizeChargingUpList(nextList);
        forceRender();
        showToast(toastMessage);
    };

    const handleTogglePaidAutoAllow = (next: boolean) => {
        setBool(
            "cleanerChargingPaidAutoAllow",
            next,
            t("bcChargingPaidTitle", "Auto-Detected Paid Creators")
        );
        if (next) {
            void requestPaidChargingSync(false).then((res) => {
                if (!res.skipped) {
                    forceRender();
                }
            });
        }
    };

    const handlePaidSyncNow = async () => {
        if (paidSyncing) {
            return;
        }
        setPaidSyncing(true);
        try {
            const response = await requestPaidChargingSync(true);
            forceRender();
            if (response.status === "ok") {
                const count = partitionPaidChargingEntries(response.entries).active.length;
                showToast(
                    t(
                        "bcChargingPaidToastSynced",
                        `Detected ${count} active paid creator(s)`,
                        [String(count)]
                    )
                );
            } else if (response.status === "not-logged-in") {
                showToast(
                    t("bcChargingPaidToastLoggedOut", "Sign in to Bilibili to detect paid creators")
                );
            } else {
                showToast(
                    t("bcChargingPaidToastError", "Failed to sync paid creators from Bilibili")
                );
            }
        } finally {
            setPaidSyncing(false);
        }
    };

    const handleRemovePaidEntry = (entry: PaidChargingUpEntry) => {
        if (!Config.local) {
            return;
        }
        const entryKey = entry.id ? `id:${entry.id}` : `name:${entry.name.toLowerCase()}`;
        const next = paidChargingEntries.filter((item) => {
            const itemKey = item.id ? `id:${item.id}` : `name:${item.name.toLowerCase()}`;
            return itemKey !== entryKey;
        });
        Config.local.cleanerChargingPaidUpList = next;
        forceRender();
        showToast(t("bcChargingToastRemoved", `Removed ${entry.name}`, [entry.name]));
    };

    const handleClearExpiredPaid = () => {
        if (!Config.local) {
            return;
        }
        const nowMs = Date.now();
        const next = paidChargingEntries.filter((item) => isPaidChargingEntryActive(item, nowMs));
        Config.local.cleanerChargingPaidUpList = next;
        forceRender();
        showToast(t("bcChargingPaidToastClearedExpired", "Cleared expired paid creators"));
    };

    const handleClearAllPaid = () => {
        if (!Config.local) {
            return;
        }
        Config.local.cleanerChargingPaidUpList = [];
        forceRender();
        showToast(t("bcChargingPaidToastClearedAll", "Cleared detected paid creators list"));
    };

    const renderChargingControl = () => {
        const disabled = !isChargingCleanerEnabled;
        return (
            <ChargingListControl
                mode={chargingMode}
                list={chargingList}
                activePaidCount={activePaidChargingCount}
                paidAutoAllow={paidChargingEnabled}
                disabled={disabled}
                onModeChange={handleChargingModeChange}
                onListChange={handleChargingListChange}
            />
        );
    };

    const renderDurationControl = () => {
        const disabled = !getBool("cleanerFilterShortVideos");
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

    const viewTitles: Record<CleanerTabId, string> = {
        "ui-header": t("optionsItemUiHeader", "Title Bar Icons"),
        "ui-main": t("optionsItemUiMain", "Main Page"),
        "ui-video": t("optionsItemUiVideo", "Video Page"),
        "ui-dynamic": t("optionsItemUiDynamic", "Dynamic Page"),
        "ui-space": t("optionsItemUiSpace", "Creator Space"),
        "text-rules": t("bcTabTextRules", "Text Rules"),
        "attribute-rules": t("bcTabAttributeRules", "Attribute Rules"),
        "charging-rules": t("bcTabChargingRules", "Charge-Only Rules"),
        "creator-types": t("bcTabCreatorTypes", "Creator Types"),
        "skip-controls": t("optionsItemSkipControls", "Sidebar & Player"),
        player: t("optionsItemFrameStepping", "Frame Stepping"),
    };

    const viewSubtitles: Record<CleanerTabId, string> = {
        "ui-header": t(
            "bcSubtitleUiHeader",
            "Clean up promotional icons, search bar placeholder text, and trending hot-search lists in the top navigation bar."
        ),
        "ui-main": t(
            "bcSubtitleUiMain",
            "Hide sponsored, paid course, and promotional cards from the Bilibili homepage feed."
        ),
        "ui-video": t(
            "bcSubtitleUiVideo",
            "Hide sidebar ad cards, promotional banners, and clutter blocks on video watch pages."
        ),
        "ui-dynamic": t(
            "bcSubtitleUiDynamic",
            "Streamline your dynamic feed width and hide the trending search sidebar."
        ),
        "ui-space": t(
            "bcSubtitleUiSpace",
            "Expand upload filter pills inline on creator pages for faster video browsing."
        ),
        "text-rules": t(
            "bcSubtitleTextRules",
            "Filter comments, dynamic posts, video titles, and uploaders with keywords or regular expressions."
        ),
        "attribute-rules": t(
            "bcSubtitleAttributeRules",
            "Filter recommended videos by attributes such as minimum duration."
        ),
        "charging-rules": t(
            "bcChargingDesc",
            "Hides charge-only (powered-only) videos, dynamic posts, and the Space filter option per creator using Blocklist or Allowlist mode."
        ),
        "creator-types": t(
            "bcSubtitleCreatorTypes",
            "Mark creator categories, vote on shared community tags, and label or hide matching creators across Bilibili."
        ),
        "skip-controls": t(
            "bcSubtitleSkipControls",
            "Customize the right-sidebar video fragment management panel and skip-adjusted duration display on Bilibili watch pages."
        ),
        player: t(
            "bcSubtitleFrameStepping",
            "Step backward or forward one video frame at a time with precision keyboard controls."
        ),
    };

    const activeTextFilterItem =
        activeRuleGroup === "common"
            ? null
            : textFilterToggles.find((item) => item.key === GROUP_TO_TEXT_FILTER_KEY[activeRuleGroup]) ?? null;

    return (
        <div className="bc-prefs">
            <header className="bc-header">
                <div className="bc-header-copy">
                    <h2 className="bc-title">{viewTitles[activeTab]}</h2>
                    <p className="bc-subtitle">{viewSubtitles[activeTab]}</p>
                </div>

                <div className="bc-header-actions">
                    <span className="bc-stat-readout bc-stat-live">
                        {t(
                            "bcActiveCount",
                            `${activeFeatureCount} / ${FEATURE_COUNT_KEYS.length} active`,
                            [String(activeFeatureCount), String(FEATURE_COUNT_KEYS.length)]
                        )}
                    </span>
                </div>
            </header>

            {isUiPageTab(activeTab) && (
                <section
                    id={`bc-panel-${activeTab}`}
                    className="bc-panel"
                    aria-label={viewTitles[activeTab]}
                >
                    {activePageGroups.length > 1 && (
                        <div className="bc-section-bar">
                            <span className="bc-section-summary">
                                {t(
                                    "bcUiSummary",
                                    "Hide banners, promotional icons, and clutter as soon as Bilibili pages open."
                                )}
                            </span>
                            <div className="bc-bulk-actions">
                                <button
                                    type="button"
                                    className="bc-link-btn"
                                    disabled={activePageEnabledCount === activePageToggles.length}
                                    onClick={() =>
                                        setBulkToggles(activePageToggles, true, viewTitles[activeTab])
                                    }
                                >
                                    {t("bcEnableAll", "Enable All")}
                                </button>
                                <button
                                    type="button"
                                    className="bc-link-btn"
                                    disabled={activePageEnabledCount === 0}
                                    onClick={() =>
                                        setBulkToggles(activePageToggles, false, viewTitles[activeTab])
                                    }
                                >
                                    {t("bcDisableAll", "Disable All")}
                                </button>
                            </div>
                        </div>
                    )}

                    <div className="bc-ui-groups">
                        {activePageGroups.map((group) => {
                            const groupActive = group.items.filter((item) => getItemChecked(item)).length;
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
                                        {group.items.length > 1 && (
                                            <div className="bc-bulk-actions">
                                                <button
                                                    type="button"
                                                    className="bc-link-btn"
                                                    disabled={groupActive === group.items.length}
                                                    onClick={() => setBulkToggles(group.items, true, group.title)}
                                                >
                                                    {t("bcEnableAll", "Enable All")}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="bc-link-btn"
                                                    disabled={groupActive === 0}
                                                    onClick={() => setBulkToggles(group.items, false, group.title)}
                                                >
                                                    {t("bcDisableAll", "Disable All")}
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    <div className="bc-ui-group-grid">
                                        {group.items.map((item) => {
                                            const checked = getItemChecked(item);
                                            return (
                                                <div
                                                    key={item.key}
                                                    data-cleaner-key={item.key}
                                                    className={`bc-ui-tile ${checked ? "bc-ui-tile-on" : ""}`}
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
                                                                onChange={(e) =>
                                                                    setItemChecked(item, e.target.checked)
                                                                }
                                                            />
                                                            <span className="slider round" />
                                                        </label>
                                                    </div>
                                                    {item.exampleKey && (
                                                        <UiCleanerExample
                                                            settingKey={item.exampleKey}
                                                            active={checked}
                                                        />
                                                    )}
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

            {activeTab === "text-rules" && (
                <section
                    id="bc-panel-text-rules"
                    className="bc-panel"
                    aria-label={viewTitles["text-rules"]}
                >
                    <div className="bc-section-bar">
                        <span className="bc-section-summary">
                            {t(
                                "bcTextRulesSummary",
                                "Toggle each text filter and manage its keywords or regular expressions directly in one place."
                            )}
                        </span>
                        <div className="bc-bulk-actions">
                            <button
                                type="button"
                                className="bc-link-btn"
                                disabled={textFilterActiveCount === textFilterToggles.length}
                                onClick={() =>
                                    setBulkToggles(textFilterToggles, true, viewTitles["text-rules"])
                                }
                            >
                                {t("bcEnableAll", "Enable All")}
                            </button>
                            <button
                                type="button"
                                className="bc-link-btn"
                                disabled={textFilterActiveCount === 0}
                                onClick={() =>
                                    setBulkToggles(textFilterToggles, false, viewTitles["text-rules"])
                                }
                            >
                                {t("bcDisableAll", "Disable All")}
                            </button>
                        </div>
                    </div>

                    <div
                        className="bc-subtabs"
                        role="tablist"
                        aria-label={t("bcTabTextRules", "Text Rules")}
                    >
                        {PATTERN_GROUP_ORDER.map((group) => {
                            const selected = activeRuleGroup === group;
                            const count = getGroupRules(group).length;
                            const active = isRuleGroupActive(group);
                            return (
                                <button
                                    key={group}
                                    type="button"
                                    role="tab"
                                    aria-selected={selected}
                                    data-rule-tab={group}
                                    className={`bc-subtab ${selected ? "bc-subtab-active" : ""}`}
                                    onClick={() => {
                                        setActiveRuleGroup(group);
                                    }}
                                >
                                    <span
                                        className={`bc-subtab-dot ${active ? "bc-subtab-dot-on" : ""}`}
                                        aria-hidden="true"
                                    />
                                    <span>{patternGroupMeta[group].title}</span>
                                    <span className="bc-count-chip">{count}</span>
                                </button>
                            );
                        })}
                    </div>

                    <div
                        className="bc-card-list"
                        role="tabpanel"
                        data-active-rule-group={activeRuleGroup}
                    >
                        {activeRuleGroup === "common" ? (
                            <div
                                className={`bc-card ${commonRulesActive ? "bc-card-on" : ""}`}
                                data-rule-group-card="common"
                            >
                                <div className="bc-card-row">
                                    <div className="bc-card-copy">
                                        <div className="bc-card-title-row">
                                            <span className="bc-card-title">
                                                {t("bcCommonRulesTitle", "Common Rules")}
                                            </span>
                                            <span className="bc-badge">{t("bcBadgeShared", "Shared")}</span>
                                        </div>
                                        <div className="bc-card-desc">{patternGroupMeta.common.hint}</div>
                                    </div>
                                </div>
                                {renderInlineRuleEditor("common", !commonRulesActive)}
                            </div>
                        ) : (
                            activeTextFilterItem && (
                                <SwitchRow
                                    key={activeTextFilterItem.key}
                                    item={activeTextFilterItem}
                                    checked={getItemChecked(activeTextFilterItem)}
                                    onChange={(val) => setItemChecked(activeTextFilterItem, val)}
                                >
                                    {renderInlineRuleEditor(
                                        activeRuleGroup,
                                        !getItemChecked(activeTextFilterItem)
                                    )}
                                </SwitchRow>
                            )
                        )}
                    </div>
                </section>
            )}

            {activeTab === "attribute-rules" && (
                <section
                    id="bc-panel-attribute-rules"
                    className="bc-panel"
                    aria-label={viewTitles["attribute-rules"]}
                >
                    <div className="bc-section-bar">
                        <span className="bc-section-summary">
                            {t(
                                "bcAttributeRulesSummary",
                                "Filter recommended videos using non-text attributes like minimum video duration."
                            )}
                        </span>
                        {attributeFilterToggles.length > 1 && (
                            <div className="bc-bulk-actions">
                                <button
                                    type="button"
                                    className="bc-link-btn"
                                    disabled={attributeFilterActiveCount === attributeFilterToggles.length}
                                    onClick={() =>
                                        setBulkToggles(
                                            attributeFilterToggles,
                                            true,
                                            viewTitles["attribute-rules"]
                                        )
                                    }
                                >
                                    {t("bcEnableAll", "Enable All")}
                                </button>
                                <button
                                    type="button"
                                    className="bc-link-btn"
                                    disabled={attributeFilterActiveCount === 0}
                                    onClick={() =>
                                        setBulkToggles(
                                            attributeFilterToggles,
                                            false,
                                            viewTitles["attribute-rules"]
                                        )
                                    }
                                >
                                    {t("bcDisableAll", "Disable All")}
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="bc-card-list">
                        {attributeFilterToggles.map((item) => (
                            <SwitchRow
                                key={item.key}
                                item={item}
                                checked={getItemChecked(item)}
                                onChange={(val) => setItemChecked(item, val)}
                            >
                                {item.key === "cleanerFilterShortVideos" && renderDurationControl()}
                            </SwitchRow>
                        ))}
                    </div>
                </section>
            )}

            {activeTab === "charging-rules" && (
                <section
                    id="bc-panel-charging-rules"
                    className="bc-panel"
                    aria-label={viewTitles["charging-rules"]}
                >
                    <div className="bc-card-list">
                        <div
                            className={`bc-card ${isChargingCleanerEnabled ? "bc-card-on" : ""}`}
                            data-cleaner-key="cleanerHideChargingVideos"
                        >
                            <div className="bc-card-row">
                                <div className="bc-card-copy">
                                    <div className="bc-card-title-row">
                                        <span className="bc-card-title">
                                            {t("bcChargingTitle", "Filter Charge-Only Videos & Posts by Creator")}
                                        </span>
                                        <span className="bc-badge">{t("bcBadgePerCreator", "Per UP")}</span>
                                    </div>
                                    <div className="bc-card-desc">
                                        {t(
                                            "bcChargingDesc",
                                            "Hides charge-only (powered-only) videos, dynamic posts, and the Space filter option per creator using Blocklist or Allowlist mode."
                                        )}
                                    </div>
                                </div>
                                <label className="switch bc-switch">
                                    <input
                                        type="checkbox"
                                        aria-label={t("bcToggleChargingFeature", "Enable Charge-Only Rules")}
                                        checked={getBool("cleanerHideChargingVideos")}
                                        disabled={!isCreatorCleanerEnabled}
                                        onChange={(e) => {
                                            Config.config.cleanerHideChargingVideos = e.target.checked;
                                            forceRender();
                                            showToast(t("bcToastSaved", "Settings saved"));
                                        }}
                                    />
                                    <span className="slider round" />
                                </label>
                            </div>
                            {renderChargingControl()}
                        </div>

                        <PaidChargingCard
                            cleanerEnabled={isChargingCleanerEnabled}
                            enabled={paidChargingEnabled}
                            entries={paidChargingEntries}
                            syncState={paidChargingSyncState}
                            syncing={paidSyncing}
                            onToggleEnabled={handleTogglePaidAutoAllow}
                            onSyncNow={() => void handlePaidSyncNow()}
                            onRemoveEntry={handleRemovePaidEntry}
                            onClearExpired={handleClearExpiredPaid}
                            onClearAll={handleClearAllPaid}
                        />
                    </div>
                </section>
            )}

            {activeTab === "creator-types" && (
                <section
                    id="bc-panel-creator-types"
                    className="bc-panel"
                    aria-label={viewTitles["creator-types"]}
                >
                    <CreatorTypesControl onToast={showToast} />
                </section>
            )}

            {activeTab === "skip-controls" && (
                <section
                    id="bc-panel-skip-controls"
                    className="bc-panel"
                    aria-label={viewTitles["skip-controls"]}
                >
                    <div className="bc-card-list" data-ui-group="player-controls">
                        {playerControlsToggles.map((item) => (
                            <SwitchRow
                                key={item.key}
                                item={item}
                                checked={getItemChecked(item)}
                                onChange={(val) => setItemChecked(item, val)}
                            >
                                {item.key === "hideVideoPlayerControls" && renderPlayerToolbarIconsSubgrid()}
                            </SwitchRow>
                        ))}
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
                                "Press Comma (,) or Period (.) on any Bilibili video to step one frame at a time."
                            )}
                        </span>
                    </div>

                    <div className="bc-card-list">
                        {playerToggles.map((item) => (
                            <SwitchRow
                                key={item.key}
                                item={item}
                                checked={getItemChecked(item)}
                                onChange={(val) => setItemChecked(item, val)}
                            >
                                {item.key === "cleanerFrameStepper" && renderFpsControl()}
                            </SwitchRow>
                        ))}
                    </div>
                </section>
            )}

            <div className={`bc-toast ${toastText ? "bc-toast-visible" : ""}`} role="status" aria-live="polite">
                {toastText && (
                    <>
                        <span className="bc-toast-dot" />
                        <span>{toastText}</span>
                    </>
                )}
            </div>

            {activeMoveMenu &&
                typeof document !== "undefined" &&
                document.body &&
                createPortal(
                    <div
                        ref={moveMenuRef}
                        tabIndex={-1}
                        role="menu"
                        aria-label={t("bcMoveRuleMenuTitle", "Move to")}
                        className={`bc-move-menu ${activeMoveMenu.openUpward ? "bc-move-menu-up" : ""}`}
                        style={{
                            top: activeMoveMenu.top,
                            bottom: activeMoveMenu.bottom,
                            right: activeMoveMenu.right,
                        }}
                        onKeyDown={handleMoveMenuKeyDown}
                    >
                        <div className="bc-move-menu-head">{t("bcMoveRuleMenuTitle", "Move to")}</div>
                        <div className="bc-move-menu-list">
                            {PATTERN_GROUP_ORDER.filter((group) => group !== activeMoveMenu.sourceGroup).map(
                                (targetGroup) => {
                                    const targetRules = getGroupRules(targetGroup);
                                    const trimmedPattern = activeMoveMenu.pattern.trim();
                                    const alreadyInTarget = targetRules.some(
                                        (item) => typeof item === "string" && item.trim() === trimmedPattern
                                    );
                                    const targetActive = isRuleGroupActive(targetGroup);
                                    return (
                                        <button
                                            key={targetGroup}
                                            type="button"
                                            role="menuitem"
                                            data-move-target={targetGroup}
                                            className="bc-move-menu-item"
                                            onClick={() =>
                                                handleMovePattern(
                                                    activeMoveMenu.sourceGroup,
                                                    targetGroup,
                                                    activeMoveMenu.pattern
                                                )
                                            }
                                        >
                                            <span className="bc-move-menu-label">
                                                <span
                                                    className={`bc-subtab-dot ${targetActive ? "bc-subtab-dot-on" : ""}`}
                                                    aria-hidden="true"
                                                />
                                                <span>{patternGroupMeta[targetGroup].title}</span>
                                            </span>
                                            {alreadyInTarget ? (
                                                <span className="bc-move-menu-tag">
                                                    {t("bcRuleAlreadyExistsShort", "Exists")}
                                                </span>
                                            ) : (
                                                <span className="bc-move-menu-count">{targetRules.length}</span>
                                            )}
                                        </button>
                                    );
                                }
                            )}
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
}

export function mountCleanerPreferences(
    container: HTMLElement | null,
    initialTab: CleanerTabId = "ui-header"
): CleanerPreferencesHandle | null {
    if (!container) {
        return null;
    }
    const root = createRoot(container);
    let currentTab: CleanerTabId = initialTab;

    const render = () => {
        root.render(<CleanerPreferences activeTab={currentTab} />);
    };

    render();

    return {
        setActiveTab(tab: CleanerTabId) {
            currentTab = tab;
            render();
        },
    };
}
