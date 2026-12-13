import * as React from "react";
import { createRoot } from "react-dom/client";
import Config from "../../config";
import {
    ChargingListMode,
    ChargingUpEntry,
    formatDurationLabel,
    normalizeChargingListMode,
    normalizeChargingUpList,
    PatternGroupKey,
    testSampleAgainstGroup,
    validateRegexPattern,
} from "../../content/cleanerCore";
import { ChargingListControl } from "./ChargingListControl";
import { UiCleanerExample, UiCleanerExampleKey } from "./UiCleanerExamples";
import { translate as t } from "../../utils/i18n";

export type UiPageTabId = "ui-main" | "ui-player" | "ui-dynamic" | "ui-space";
export type CleanerTabId = UiPageTabId | "filters" | "patterns" | "player";

export function isUiPageTab(tab: CleanerTabId): tab is UiPageTabId {
    return tab === "ui-main" || tab === "ui-player" || tab === "ui-dynamic" || tab === "ui-space";
}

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
    | "cleanerSpaceExpandMoreFilter"
    | "cleanerHideChargingVideos"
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
    | "showTimeWithSkips"
    | "cleanPopup";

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

type CleanerResetKey =
    | BooleanCleanerKey
    | PatternConfigKey
    | "cleanerChargingListMode"
    | "cleanerChargingUpList"
    | "cleanerMinVideoDuration"
    | "cleanerFrameStepFps";

const PATTERN_GROUP_ORDER: readonly PatternGroupKey[] = ["common", "comment", "status", "video", "up"];

const ALL_CLEANER_KEYS: readonly CleanerResetKey[] = [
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
    "cleanerSpaceExpandMoreFilter",
    "cleanerHideChargingVideos",
    "cleanerChargingListMode",
    "cleanerChargingUpList",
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
    "hideVideoPlayerControls",
    "hideInfoButtonPlayerControls",
    "hideStartButtonPlayerControls",
    "hideUploadButtonPlayerControls",
    "hideDeleteButtonPlayerControls",
    "hideSkipButtonPlayerControls",
    "showTimeWithSkips",
    "cleanPopup",
];

function cloneConfigDefault<T>(value: T): T {
    if (value !== null && typeof value === "object") {
        return typeof structuredClone === "function"
            ? structuredClone(value)
            : JSON.parse(JSON.stringify(value));
    }
    return value;
}

function resetCleanerConfigKey<K extends CleanerResetKey>(key: K): void {
    Config.config[key] = cloneConfigDefault(Config.syncDefaults[key]);
}

interface ToggleItemDef {
    key: BooleanCleanerKey;
    tab: CleanerTabId;
    sectionLabel: string;
    title: string;
    description: string;
    badge?: string;
    keywords?: string;
    independentOfMaster?: boolean;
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
            label: t("playerIconInfo", "Info / Popup Icon"),
        },
        {
            key: "hideStartButtonPlayerControls",
            iconSrc: "../icons/PlayerStartIconSponsorBlocker.svg",
            label: t("playerIconStart", "Start / Stop Segment Icon"),
        },
        {
            key: "hideUploadButtonPlayerControls",
            iconSrc: "../icons/PlayerUploadIconSponsorBlocker.svg",
            label: t("playerIconUpload", "Submit Segments Icon"),
        },
        {
            key: "hideDeleteButtonPlayerControls",
            iconSrc: "../icons/PlayerDeleteIconSponsorBlocker.svg",
            label: t("playerIconDelete", "Clear Segments Icon"),
        },
        {
            key: "hideSkipButtonPlayerControls",
            iconSrc: "../icons/skipIcon.svg",
            label: t("playerIconSkip", "Skip Segment Icon"),
        },
    ];
}

function getUiCleanerGroups(): readonly UiCleanerGroupDef[] {
    const mainPageLabel = t("optionsItemUiMain", "Main Page");
    const playerPageLabel = t("optionsItemUiPlayer", "Player Page");
    const dynamicPageLabel = t("optionsItemUiDynamic", "Dynamic Page");
    const spacePageLabel = t("optionsItemUiSpace", "Creator Space");

    const navGroupTitle = t("bcUiGroupNavTitle", "Top Navigation Bar Icons");
    const homeAdsGroupTitle = t("bcUiGroupHomeAdsTitle", "Homepage Feed Ad & Promo Cards");
    const playerElementsGroupTitle = t("bcUiGroupPlayerElementsTitle", "Watch Page Sidebar & Banners");
    const dynamicGroupTitle = t("bcUiGroupDynamicTitle", "Dynamic Feed Layout");
    const spaceGroupTitle = t("bcUiGroupSpaceTitle", "Creator Space");

    return [
        {
            id: "nav",
            page: "ui-main",
            title: navGroupTitle,
            description: t(
                "bcUiGroupNavDesc",
                "Individually hide promotional icons and trending placeholders in the Bilibili header bar."
            ),
            items: [
                {
                    key: "cleanerHideNavApp",
                    tab: "ui-main",
                    sectionLabel: `${mainPageLabel} · ${navGroupTitle}`,
                    title: t("bcHideNavAppTitle", "App Download Icon"),
                    description: t("bcHideNavAppDesc", "Hides the Download App icon and QR code popup."),
                    keywords: "main home navbar header icon app download popup qr",
                    exampleKey: "cleanerHideNavApp",
                },
                {
                    key: "cleanerHideNavMatch",
                    tab: "ui-main",
                    sectionLabel: `${mainPageLabel} · ${navGroupTitle}`,
                    title: t("bcHideNavMatchTitle", "Esports Match Icon"),
                    description: t("bcHideNavMatchDesc", "Hides the Esports Match navigation icon."),
                    keywords: "main home navbar header icon match esports",
                    exampleKey: "cleanerHideNavMatch",
                },
                {
                    key: "cleanerHideNavShow",
                    tab: "ui-main",
                    sectionLabel: `${mainPageLabel} · ${navGroupTitle}`,
                    title: t("bcHideNavShowTitle", "Member Shop / Show Icon"),
                    description: t("bcHideNavShowDesc", "Hides the Member Shop / Show navigation icon."),
                    keywords: "main home navbar header icon show shop mall",
                    exampleKey: "cleanerHideNavShow",
                },
                {
                    key: "cleanerHideNavGame",
                    tab: "ui-main",
                    sectionLabel: `${mainPageLabel} · ${navGroupTitle}`,
                    title: t("bcHideNavGameTitle", "Game Center Icon"),
                    description: t("bcHideNavGameDesc", "Hides the Game Center navigation icon."),
                    keywords: "main home navbar header icon game center",
                    exampleKey: "cleanerHideNavGame",
                },
                {
                    key: "cleanerHideNavLocation",
                    tab: "ui-main",
                    sectionLabel: `${mainPageLabel} · ${navGroupTitle}`,
                    title: t("bcHideNavLocationTitle", "Event & Promo Entry Icon"),
                    description: t("bcHideNavLocationDesc", "Hides seasonal campaign and event entry icons."),
                    keywords: "main home navbar header icon location event promo",
                    exampleKey: "cleanerHideNavLocation",
                },
                {
                    key: "cleanerHideSearchPlaceholder",
                    tab: "ui-main",
                    sectionLabel: `${mainPageLabel} · ${navGroupTitle}`,
                    title: t("bcHideSearchPlaceholderTitle", "Search Bar Placeholder"),
                    description: t(
                        "bcHideSearchPlaceholderDesc",
                        "Hides trending promotional text inside the search box."
                    ),
                    keywords: "main home search box placeholder trending keywords navbar",
                    exampleKey: "cleanerHideSearchPlaceholder",
                },
            ],
        },
        {
            id: "home-ads",
            page: "ui-main",
            title: homeAdsGroupTitle,
            description: t(
                "bcUiGroupHomeAdsDesc",
                "Individually hide sponsored, paid course, and promotional cards in homepage feeds."
            ),
            items: [
                {
                    key: "cleanerHideFeedAd",
                    tab: "ui-main",
                    sectionLabel: `${mainPageLabel} · ${homeAdsGroupTitle}`,
                    title: t("bcHideFeedAdTitle", "Sponsored Feed Ad Cards"),
                    description: t("bcHideFeedAdDesc", "Hides sponsored ad cards in homepage feeds."),
                    keywords: "main home feed ad sponsored card",
                    exampleKey: "cleanerHideFeedAd",
                },
                {
                    key: "cleanerHideFeedCheese",
                    tab: "ui-main",
                    sectionLabel: `${mainPageLabel} · ${homeAdsGroupTitle}`,
                    title: t("bcHideFeedCheeseTitle", "Paid Course Cards"),
                    description: t("bcHideFeedCheeseDesc", "Hides paid course promo cards in homepage feeds."),
                    keywords: "main home feed course paid promo card",
                    exampleKey: "cleanerHideFeedCheese",
                },
                {
                    key: "cleanerHideFeedAdCreative",
                    tab: "ui-main",
                    sectionLabel: `${mainPageLabel} · ${homeAdsGroupTitle}`,
                    title: t("bcHideFeedAdCreativeTitle", "Promotional Feed Cards"),
                    description: t("bcHideFeedAdCreativeDesc", "Hides native promotional cards in homepage feeds."),
                    keywords: "main home feed promo ad card",
                    exampleKey: "cleanerHideFeedAdCreative",
                },
            ],
        },
        {
            id: "player-elements",
            page: "ui-player",
            title: playerElementsGroupTitle,
            description: t(
                "bcUiGroupPlayerElementsDesc",
                "Individually hide sidebar ad cards, promotional banners, and clutter blocks on video watch pages."
            ),
            items: [
                {
                    key: "cleanerHideVideoAdSmall",
                    tab: "ui-player",
                    sectionLabel: `${playerPageLabel} · ${playerElementsGroupTitle}`,
                    title: t("bcHideVideoAdSmallTitle", "Sidebar Small Ad Cards"),
                    description: t("bcHideVideoAdSmallDesc", "Hides compact ad cards on video watch sidebars."),
                    keywords: "player watch sidebar video small ad card",
                    exampleKey: "cleanerHideVideoAdSmall",
                },
                {
                    key: "cleanerHideVideoGameSmall",
                    tab: "ui-player",
                    sectionLabel: `${playerPageLabel} · ${playerElementsGroupTitle}`,
                    title: t("bcHideVideoGameSmallTitle", "Sidebar Small Game Cards"),
                    description: t("bcHideVideoGameSmallDesc", "Hides compact game promo cards on video watch sidebars."),
                    keywords: "player watch sidebar video small game card",
                    exampleKey: "cleanerHideVideoGameSmall",
                },
                {
                    key: "cleanerHideVideoResourceList",
                    tab: "ui-player",
                    sectionLabel: `${playerPageLabel} · ${playerElementsGroupTitle}`,
                    title: t("bcHideVideoResourceListTitle", "Resource List Panel"),
                    description: t("bcHideVideoResourceListDesc", "Hides the promotional resource list section."),
                    keywords: "player watch video resource list sidebar",
                    exampleKey: "cleanerHideVideoResourceList",
                },
                {
                    key: "cleanerHideVideoCopyright",
                    tab: "ui-player",
                    sectionLabel: `${playerPageLabel} · ${playerElementsGroupTitle}`,
                    title: t("bcHideVideoCopyrightTitle", "Copyright Badge"),
                    description: t("bcHideVideoCopyrightDesc", "Hides the copyright notice tag under the video title."),
                    keywords: "player watch video copyright tag badge",
                    exampleKey: "cleanerHideVideoCopyright",
                },
                {
                    key: "cleanerHideVideoVipEntry",
                    tab: "ui-player",
                    sectionLabel: `${playerPageLabel} · ${playerElementsGroupTitle}`,
                    title: t("bcHideVideoVipEntryTitle", "VIP Entry Banner"),
                    description: t("bcHideVideoVipEntryDesc", "Hides the Big VIP promotional entry banner."),
                    keywords: "player watch video vip banner entry promo",
                    exampleKey: "cleanerHideVideoVipEntry",
                },
                {
                    key: "cleanerHideVideoNote",
                    tab: "ui-player",
                    sectionLabel: `${playerPageLabel} · ${playerElementsGroupTitle}`,
                    title: t("bcHideVideoNoteTitle", "Video Notes Entry"),
                    description: t("bcHideVideoNoteDesc", "Hides the video notes prompt block."),
                    keywords: "player watch video note notes",
                    exampleKey: "cleanerHideVideoNote",
                },
                {
                    key: "cleanerHideVideoPortButton",
                    tab: "ui-player",
                    sectionLabel: `${playerPageLabel} · ${playerElementsGroupTitle}`,
                    title: t("bcHideVideoPortButtonTitle", "Extra Action Button"),
                    description: t("bcHideVideoPortButtonDesc", "Hides the extra third-party button under the player."),
                    keywords: "player watch video action button",
                    exampleKey: "cleanerHideVideoPortButton",
                },
            ],
        },
        {
            id: "dynamic",
            page: "ui-dynamic",
            title: dynamicGroupTitle,
            description: t(
                "bcUiGroupDynamicDesc",
                "Individually adjust the dynamic feed layout and trending sidebar."
            ),
            items: [
                {
                    key: "cleanerDynamicCompactWidth",
                    tab: "ui-dynamic",
                    sectionLabel: dynamicPageLabel,
                    title: t("bcDynamicCompactWidthTitle", "Compact Centered Layout"),
                    description: t(
                        "bcDynamicCompactWidthDesc",
                        "Centers the dynamic feed at 45% width for cleaner reading."
                    ),
                    keywords: "dynamic feed compact center width layout",
                    exampleKey: "cleanerDynamicCompactWidth",
                },
                {
                    key: "cleanerDynamicHideTrending",
                    tab: "ui-dynamic",
                    sectionLabel: dynamicPageLabel,
                    title: t("bcDynamicHideTrendingTitle", "Trending Search Sidebar"),
                    description: t(
                        "bcDynamicHideTrendingDesc",
                        "Hides the trending topics card in the dynamic feed sidebar."
                    ),
                    keywords: "dynamic feed trending search sidebar",
                    exampleKey: "cleanerDynamicHideTrending",
                },
            ],
        },
        {
            id: "space",
            page: "ui-space",
            title: spaceGroupTitle,
            description: t(
                "bcUiGroupSpaceDesc",
                "Streamline filter controls on creator upload pages."
            ),
            items: [
                {
                    key: "cleanerSpaceExpandMoreFilter",
                    tab: "ui-space",
                    sectionLabel: spacePageLabel,
                    title: t("bcSpaceExpandMoreTitle", "Inline Space Video Filters"),
                    description: t(
                        "bcSpaceExpandMoreDesc",
                        "Replaces the More Filters button on creator upload pages with inline filter pills separated by a vertical divider."
                    ),
                    keywords: "space creator upload more filter inline divider",
                    exampleKey: "cleanerSpaceExpandMoreFilter",
                },
            ],
        },
    ];
}

function getPlayerControlsToggles(): readonly ToggleItemDef[] {
    const playerPageLabel = t("optionsItemUiPlayer", "Player Page");
    const controlsTitle = t("optionSectionPlayerAndButtons", "Player & Popup");
    const sectionLabel = `${playerPageLabel} · ${controlsTitle}`;
    const subIconKeywords = getPlayerToolbarIcons()
        .map((icon) => icon.label)
        .join(" ");
    const isSafari = typeof navigator !== "undefined" && navigator.vendor === "Apple Computer, Inc.";

    const items: ToggleItemDef[] = [
        {
            key: "hideVideoPlayerControls",
            tab: "ui-player",
            sectionLabel,
            title: t("showButtons", "Show Buttons On Bilibili Player"),
            description: t(
                "hideButtonsDescription",
                "Show or hide segment submission controls on the Bilibili video player."
            ),
            keywords: `player toolbar buttons icons info start stop upload submit clear skip controls ${subIconKeywords}`,
            independentOfMaster: true,
            invertedConfig: true,
        },
        {
            key: "showTimeWithSkips",
            tab: "ui-player",
            sectionLabel,
            title: t("showTimeWithSkips", "Show Time With Skips Removed"),
            description: t(
                "showTimeWithSkipsDescription",
                "Displays the total video duration minus skipped segments in brackets next to the player timestamp."
            ),
            keywords: "player time duration skips brackets timestamp seek bar",
            independentOfMaster: true,
        },
    ];

    if (!isSafari) {
        items.push({
            key: "cleanPopup",
            tab: "ui-player",
            sectionLabel,
            title: t("cleanPopup", "Compact popup"),
            description: t(
                "bcCleanPopupDesc",
                "Hides top header controls inside the extension popup for a more compact layout."
            ),
            keywords: "popup compact clean header controls",
            independentOfMaster: true,
        });
    }

    return items;
}

function getFilterToggles(): readonly ToggleItemDef[] {
    const sectionLabel = t("bcTabFilters", "Content Filters");
    return [
        {
            key: "cleanerHideChargingVideos",
            tab: "filters",
            sectionLabel,
            title: t("bcChargingTitle", "Filter Charge-Only Videos by Creator"),
            description: t(
                "bcChargingDesc",
                "Hides charge-only (powered-only) videos and the Space filter option per creator using Blocklist or Allowlist mode."
            ),
            badge: t("bcBadgePerCreator", "Per UP"),
            keywords: "charge charging powered exclusive up blocklist allowlist space",
        },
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

const FPS_OPTIONS: readonly number[] = [24, 30, 60, 120];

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
    "cleanerSpaceExpandMoreFilter",
    "cleanerHideChargingVideos",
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

function readRawConfigBool(key: BooleanCleanerKey): boolean {
    const raw = Config.config[key];
    if (typeof raw === "boolean") return raw;
    return Boolean(Config.syncDefaults[key]);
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
    activeTab = "ui-main",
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
    const playerControlsToggles = React.useMemo(() => getPlayerControlsToggles(), []);
    const playerToolbarIcons = React.useMemo(() => getPlayerToolbarIcons(), []);
    const filterToggles = React.useMemo(() => getFilterToggles(), []);
    const playerToggles = React.useMemo(() => getPlayerToggles(), []);
    const allSearchableToggles = React.useMemo(
        () => [...uiToggles, ...playerControlsToggles, ...filterToggles, ...playerToggles],
        [uiToggles, playerControlsToggles, filterToggles, playerToggles]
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
            const target = e.target instanceof HTMLElement ? e.target : null;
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

    const masterEnabled = readRawConfigBool("enableUiCleaner");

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

    const armResetConfirm = () => {
        setConfirmReset(true);
        if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = window.setTimeout(() => {
            setConfirmReset(false);
            resetTimerRef.current = null;
        }, 5000);
    };

    const handleResetDefaults = () => {
        for (const key of ALL_CLEANER_KEYS) {
            resetCleanerConfigKey(key);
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

    const activePageGroups = React.useMemo(
        () => (isUiPageTab(activeTab) ? uiGroups.filter((g) => g.page === activeTab) : []),
        [activeTab, uiGroups]
    );
    const activePageToggles = React.useMemo(
        () => activePageGroups.flatMap((g) => g.items),
        [activePageGroups]
    );
    const activePageEnabledCount = activePageToggles.filter((item) => masterEnabled && getItemChecked(item)).length;
    const filterActiveCount = filterToggles.filter((item) => masterEnabled && getItemChecked(item)).length;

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

    const renderPlayerToolbarIconsSubgrid = () => {
        const showPlayerButtons = getBool("hideVideoPlayerControls", true);
        if (!showPlayerButtons) return null;
        return (
            <div className="bc-player-icons-block">
                <div className="bc-player-icons-header">
                    {t("playerIconsGroupTitle", "Player Control Icons")}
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

    const handleChargingModeChange = (nextMode: ChargingListMode) => {
        Config.config.cleanerChargingListMode = nextMode;
        forceRender();
        const label =
            nextMode === "allowlist"
                ? t("bcChargingModeAllowlist", "Allowlist")
                : t("bcChargingModeBlocklist", "Blocklist");
        showToast(t("bcChargingToastMode", `Charge-only mode: ${label}`, [label]));
    };

    const handleChargingListChange = (nextList: ChargingUpEntry[], toastMessage: string) => {
        Config.config.cleanerChargingUpList = normalizeChargingUpList(nextList);
        forceRender();
        showToast(toastMessage);
    };

    const renderChargingControl = () => {
        const disabled = !masterEnabled || !getBool("cleanerHideChargingVideos");
        return (
            <ChargingListControl
                mode={chargingMode}
                list={chargingList}
                disabled={disabled}
                onModeChange={handleChargingModeChange}
                onListChange={handleChargingListChange}
            />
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
        "ui-main": t("optionsItemUiMain", "Main Page"),
        "ui-player": t("optionsItemUiPlayer", "Player Page"),
        "ui-dynamic": t("optionsItemUiDynamic", "Dynamic Page"),
        "ui-space": t("optionsItemUiSpace", "Creator Space"),
        filters: t("bcTabFilters", "Content Filters"),
        patterns: t("bcTabPatterns", "Blocking Rules"),
        player: t("optionsItemFrameStepping", "Frame Stepping"),
    };
    const viewSubtitles: Record<CleanerTabId, string> = {
        "ui-main": t(
            "bcSubtitleUiMain",
            "Clean up top navigation bar icons, search placeholders, and sponsored cards on the Bilibili homepage."
        ),
        "ui-player": t(
            "bcSubtitleUiPlayer",
            "Hide watch-page sidebar promotions and banners, and customize player toolbar buttons and popup controls."
        ),
        "ui-dynamic": t(
            "bcSubtitleUiDynamic",
            "Streamline your dynamic feed width and hide the trending search sidebar."
        ),
        "ui-space": t(
            "bcSubtitleUiSpace",
            "Expand upload filter pills inline on creator pages for faster video browsing."
        ),
        filters: t(
            "bcSubtitleFilters",
            "Automatically filter charge-only videos per creator, short videos, spam comments, dynamic posts, and unwanted recommendations."
        ),
        patterns: t(
            "bcSubtitlePatterns",
            "Add keywords or regular expressions for comments, dynamic posts, video titles, and uploaders, and test them live."
        ),
        player: t(
            "bcSubtitleFrameStepping",
            "Step backward or forward one video frame at a time with precision keyboard controls."
        ),
    };

    return (
        <div className="bc-prefs">
            <header className="bc-header">
                <div className="bc-header-copy">
                    <h2 className="bc-title">{viewTitles[activeTab]}</h2>
                    <p className="bc-subtitle">{viewSubtitles[activeTab]}</p>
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
                            {searchMatches.map((item) => {
                                const checked = getItemChecked(item);
                                const disabled = !item.independentOfMaster && !masterEnabled;
                                return (
                                    <SwitchRow
                                        key={item.key}
                                        item={item}
                                        showSectionTag
                                        checked={checked}
                                        disabled={disabled}
                                        onChange={(val) => setItemChecked(item, val)}
                                    >
                                        {item.exampleKey && (
                                            <div className="bc-search-example-wrap">
                                                <UiCleanerExample
                                                    settingKey={item.exampleKey}
                                                    active={!disabled && checked}
                                                />
                                            </div>
                                        )}
                                        {item.key === "hideVideoPlayerControls" && renderPlayerToolbarIconsSubgrid()}
                                        {renderFilterRulesLink(item.key)}
                                        {item.key === "cleanerHideChargingVideos" && renderChargingControl()}
                                        {item.key === "cleanerFilterShortVideos" && renderDurationControl()}
                                        {item.key === "cleanerFrameStepper" && renderFpsControl()}
                                    </SwitchRow>
                                );
                            })}
                        </div>
                    )}
                </section>
            ) : (
                <>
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
                                            disabled={!masterEnabled || activePageEnabledCount === activePageToggles.length}
                                            onClick={() =>
                                                setBulkToggles(activePageToggles, true, viewTitles[activeTab])
                                            }
                                        >
                                            {t("bcEnableAll", "Enable All")}
                                        </button>
                                        <button
                                            type="button"
                                            className="bc-link-btn"
                                            disabled={!masterEnabled || activePageEnabledCount === 0}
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
                                    const groupActive = group.items.filter(
                                        (item) => masterEnabled && getItemChecked(item)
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
                                                {group.items.length > 1 && (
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
                                                )}
                                            </div>

                                            <div className="bc-ui-group-grid">
                                                {group.items.map((item) => {
                                                    const checked = getItemChecked(item);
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
                                                                            setItemChecked(item, e.target.checked)
                                                                        }
                                                                    />
                                                                    <span className="slider round" />
                                                                </label>
                                                            </div>
                                                            {item.exampleKey && (
                                                                <UiCleanerExample
                                                                    settingKey={item.exampleKey}
                                                                    active={effectiveOn}
                                                                />
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })}

                                {activeTab === "ui-player" && (
                                    <div className="bc-ui-group" data-ui-group="player-controls">
                                        <div className="bc-ui-group-head">
                                            <div>
                                                <div className="bc-ui-group-title-row">
                                                    <h3 className="bc-ui-group-title">
                                                        {t("optionSectionPlayerAndButtons", "Player & Popup")}
                                                    </h3>
                                                </div>
                                                <div className="bc-ui-group-desc">
                                                    {t(
                                                        "bcPlayerControlsGroupDesc",
                                                        "Control extension buttons on the Bilibili player toolbar, skip-adjusted duration display, and popup header."
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="bc-card-list">
                                            {playerControlsToggles.map((item) => (
                                                <SwitchRow
                                                    key={item.key}
                                                    item={item}
                                                    checked={getItemChecked(item)}
                                                    onChange={(val) => setItemChecked(item, val)}
                                                >
                                                    {item.key === "hideVideoPlayerControls" &&
                                                        renderPlayerToolbarIconsSubgrid()}
                                                </SwitchRow>
                                            ))}
                                        </div>
                                    </div>
                                )}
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
                                        checked={getItemChecked(item)}
                                        disabled={!masterEnabled}
                                        onChange={(val) => setItemChecked(item, val)}
                                    >
                                        {renderFilterRulesLink(item.key)}
                                        {item.key === "cleanerHideChargingVideos" && renderChargingControl()}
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
                                {PATTERN_GROUP_ORDER.map((group) => {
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
                                        checked={getItemChecked(item)}
                                        onChange={(val) => setItemChecked(item, val)}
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
    initialTab: CleanerTabId = "ui-main",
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
