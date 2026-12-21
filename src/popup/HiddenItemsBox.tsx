import * as React from "react";
import Config from "../config";
import type { StorageChangesObject } from "../config/config";
import {
    assertNever,
    buildBilibiliSpaceUrl,
    ChargingListMode,
    formatBilibiliOriginHostPath,
    groupHiddenPageItems,
    HIDDEN_CLEANER_GROUPS,
    HiddenCleanerGroup,
    HiddenItemKind,
    HiddenItemReason,
    HiddenPageItem,
    HiddenRuleSource,
    isCompactUiIconReason,
    isUiIconReason,
    normalizeHiddenPageItems,
    OriginSvgIcon,
    OriginSvgShape,
    VideoSegmentAction,
} from "../content/cleanerCore";
import type { Message } from "../messageTypes";
import { translate as t } from "../utils/i18n";

interface HiddenItemsBoxProps {
    sendTabMessage: (data: Message, callback?: (response: unknown) => void) => void;
}

export interface HiddenItemsBoxHandle {
    refresh: () => void;
}

const WATCHED_CONFIG_KEYS = new Set<string>([
    "enableUiCleaner",
    "enableContentCleaner",
    "disableSkipping",
    "categorySelections",
    "muteSegments",
    "fullVideoSegments",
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
    "cleanerDynamicHideTrending",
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
    "dynamicAndCommentSponsorBlocker",
    "dynamicSponsorBlock",
    "dynamicSponsorSelections",
]);

function getCleanerGroupLabel(group: HiddenCleanerGroup): string {
    switch (group) {
        case "ui":
            return t("optionsGroupUiCleaner", "UI Cleaner");
        case "content":
            return t("optionsGroupContentCleaner", "Content Cleaner");
        case "video":
            return t("optionsGroupVideoCleaner", "Video Cleaner");
        default:
            return assertNever(group);
    }
}

function getCleanerGroupEmptyText(group: HiddenCleanerGroup): string {
    switch (group) {
        case "ui":
            return t("bcPopupHiddenUiEmpty", "No UI elements hidden on this page.");
        case "content":
            return t("bcPopupHiddenContentEmpty", "No content items hidden on this page.");
        case "video":
            return t("bcPopupHiddenVideoEmpty", "No video segments active on this page.");
        default:
            return assertNever(group);
    }
}

function isCleanerGroupEnabled(group: HiddenCleanerGroup): boolean {
    const cfg = Config.config;
    if (!cfg) return true;
    switch (group) {
        case "ui":
            return cfg.enableUiCleaner !== false;
        case "content":
            return cfg.enableContentCleaner !== false;
        case "video":
            return !cfg.disableSkipping;
        default:
            return assertNever(group);
    }
}

function readAllModuleEnabledStates(): Record<HiddenCleanerGroup, boolean> {
    return {
        ui: isCleanerGroupEnabled("ui"),
        content: isCleanerGroupEnabled("content"),
        video: isCleanerGroupEnabled("video"),
    };
}

function setCleanerGroupEnabled(group: HiddenCleanerGroup, enabled: boolean): void {
    if (!Config.config) return;
    switch (group) {
        case "ui":
            Config.config.enableUiCleaner = enabled;
            break;
        case "content":
            Config.config.enableContentCleaner = enabled;
            break;
        case "video":
            Config.config.disableSkipping = !enabled;
            break;
        default:
            assertNever(group);
    }
}

function renderCleanerGroupIcon(group: HiddenCleanerGroup): JSX.Element {
    switch (group) {
        case "ui":
            return (
                <svg className="sbHiddenBox-icon" viewBox="0 0 20 20" width="14" height="14" fill="none" aria-hidden="true">
                    <rect x="2.5" y="3.8" width="15" height="12.4" rx="2.2" stroke="currentColor" strokeWidth="1.6" />
                    <path d="M2.5 8.2h15" stroke="currentColor" strokeWidth="1.5" />
                    <circle cx="5.6" cy="6" r="0.85" fill="currentColor" />
                    <circle cx="8.4" cy="6" r="0.85" fill="currentColor" />
                </svg>
            );
        case "content":
            return (
                <svg className="sbHiddenBox-icon" viewBox="0 0 20 20" width="14" height="14" fill="none" aria-hidden="true">
                    <path d="M3.5 5.5h13M5.5 10h9M7.8 14.5h4.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
            );
        case "video":
            return (
                <svg className="sbHiddenBox-icon" viewBox="0 0 20 20" width="14" height="14" fill="none" aria-hidden="true">
                    <path d="M3.5 5.6l5.6 4.4-5.6 4.4V5.6ZM10.8 5.6l5.7 4.4-5.7 4.4V5.6Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                </svg>
            );
        default:
            return assertNever(group);
    }
}

type UiIconTone = "nav" | "search" | "trend" | "warn";

function getUiIconTone(reason: HiddenItemReason): UiIconTone {
    switch (reason) {
        case "ui-nav-app":
        case "ui-nav-match":
        case "ui-nav-show":
        case "ui-nav-game":
        case "ui-nav-location":
            return "nav";
        case "ui-search-placeholder":
        case "ui-video-note":
        case "ui-video-port-button":
        case "ui-video-resource-list":
            return "search";
        case "ui-search-trending":
        case "ui-dynamic-trending":
        case "ui-video-vip-entry":
            return "trend";
        case "ui-video-copyright":
            return "warn";
        case "ui-feed-ad":
        case "ui-feed-cheese":
        case "ui-feed-ad-creative":
        case "ui-video-ad-small":
        case "ui-video-game-small":
        case "content-charging":
        case "content-charging-selector":
        case "content-duration":
        case "content-title":
        case "content-uploader":
        case "content-status":
        case "content-comment":
        case "sponsor-dynamic":
        case "sponsor-comment":
        case "video-segment":
            return "nav";
        default:
            return assertNever(reason);
    }
}

function renderUiReasonGlyph(reason: HiddenItemReason): JSX.Element {
    switch (reason) {
        case "ui-nav-app":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <rect x="5.2" y="2.5" width="9.6" height="15" rx="2" stroke="currentColor" strokeWidth="1.55" />
                    <path d="M10 6.5v5M7.8 9.6L10 11.8l2.2-2.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M8.5 14.8h3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
            );
        case "ui-nav-match":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <path d="M6.2 3.5h7.6v4.3a3.8 3.8 0 0 1-7.6 0V3.5Z" stroke="currentColor" strokeWidth="1.55" />
                    <path d="M6.2 5.2H4.1a1.4 1.4 0 0 0-1.4 1.4v.5a2.4 2.4 0 0 0 2.4 2.4h1.1M13.8 5.2h2.1a1.4 1.4 0 0 1 1.4 1.4v.5a2.4 2.4 0 0 1-2.4 2.4h-1.1" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
                    <path d="M10 11.8v3.4M7.2 16.5h5.6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
                </svg>
            );
        case "ui-nav-show":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <path d="M4.2 6.8h11.6l-.9 9.2a1.5 1.5 0 0 1-1.5 1.3H6.6a1.5 1.5 0 0 1-1.5-1.3l-.9-9.2Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" />
                    <path d="M7.3 6.8V5.6a2.7 2.7 0 0 1 5.4 0v1.2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
                </svg>
            );
        case "ui-nav-game":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <path d="M4.8 6.5h10.4a2.8 2.8 0 0 1 2.7 3.3l-.7 3.7a2.1 2.1 0 0 1-3.5 1.1l-1.5-1.4H7.8l-1.5 1.4a2.1 2.1 0 0 1-3.5-1.1l-.7-3.7a2.8 2.8 0 0 1 2.7-3.3Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" />
                    <path d="M6.8 9.2v2.6M5.5 10.5h2.6" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
                    <circle cx="13.1" cy="9.7" r="0.9" fill="currentColor" />
                    <circle cx="14.7" cy="11.3" r="0.9" fill="currentColor" />
                </svg>
            );
        case "ui-nav-location":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <path d="M10 2.7l1.9 4.5 4.9.5-3.7 3.2 1.1 4.8L10 13.2l-4.2 2.5 1.1-4.8-3.7-3.2 4.9-.5L10 2.7Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                </svg>
            );
        case "ui-search-placeholder":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <circle cx="8.8" cy="8.8" r="5.3" stroke="currentColor" strokeWidth="1.6" />
                    <path d="M12.9 12.9l3.8 3.8M6.6 8.8h4.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
            );
        case "ui-search-trending":
        case "ui-dynamic-trending":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <path d="M10.4 2.7c.4 2.5-1.5 3.8-1.5 5.6 0 1.1.8 1.9 1.8 1.9 1.2 0 2.1-1.1 2.2-2.7 1.8 1.4 2.8 3.3 2.8 5.4a5.7 5.7 0 0 1-11.4 0c0-3.3 2.3-5.8 4.4-7.8.6-.6 1.2-1.4 1.7-2.4Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" />
                </svg>
            );
        case "ui-video-copyright":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <circle cx="10" cy="10" r="6.8" stroke="currentColor" strokeWidth="1.6" />
                    <path d="M5.4 5.4l9.2 9.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
            );
        case "ui-video-vip-entry":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <path d="M3.2 14.5L4.5 6.4l3.6 3.1L10 5l1.9 4.5 3.6-3.1 1.3 8.1H3.2Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" />
                    <path d="M4.2 16.8h11.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
            );
        case "ui-video-note":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <rect x="3.8" y="3" width="12.4" height="14" rx="2" stroke="currentColor" strokeWidth="1.55" />
                    <path d="M6.8 7.2h6.4M6.8 10.3h6.4M6.8 13.4h4.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
            );
        case "ui-video-port-button":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <path d="M11 4h5v5M16 4l-6.5 6.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M14.5 11.6v3.1a1.5 1.5 0 0 1-1.5 1.5H5.3a1.5 1.5 0 0 1-1.5-1.5V7a1.5 1.5 0 0 1 1.5-1.5h3.1" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
                </svg>
            );
        case "ui-video-resource-list":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <rect x="3.2" y="3.5" width="13.6" height="13" rx="2" stroke="currentColor" strokeWidth="1.55" />
                    <path d="M6.5 7.4h7M6.5 10.4h7M6.5 13.4h4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
            );
        case "ui-feed-ad":
        case "ui-feed-cheese":
        case "ui-feed-ad-creative":
        case "ui-video-ad-small":
        case "ui-video-game-small":
        case "content-charging":
        case "content-charging-selector":
        case "content-duration":
        case "content-title":
        case "content-uploader":
        case "content-status":
        case "content-comment":
        case "sponsor-dynamic":
        case "sponsor-comment":
        case "video-segment":
            return (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
                    <rect x="3" y="4.2" width="14" height="11.6" rx="2" stroke="currentColor" strokeWidth="1.55" />
                    <path d="M3 8.2h14" stroke="currentColor" strokeWidth="1.5" />
                </svg>
            );
        default:
            return assertNever(reason);
    }
}

function renderOriginSvgShape(shape: OriginSvgShape, index: number): JSX.Element {
    const commonProps = {
        fill: shape.fill,
        stroke: shape.stroke,
        strokeWidth: shape.strokeWidth,
        fillRule: shape.fillRule,
        clipRule: shape.clipRule,
        strokeLinecap: shape.strokeLinecap,
        strokeLinejoin: shape.strokeLinejoin,
    };
    switch (shape.tag) {
        case "path":
            return <path key={index} d={shape.d} {...commonProps} />;
        case "circle":
            return <circle key={index} cx={shape.cx} cy={shape.cy} r={shape.r} {...commonProps} />;
        case "rect":
            return (
                <rect
                    key={index}
                    x={shape.x}
                    y={shape.y}
                    width={shape.width}
                    height={shape.height}
                    rx={shape.rx}
                    ry={shape.ry}
                    {...commonProps}
                />
            );
        case "line":
            return <line key={index} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} {...commonProps} />;
        case "polyline":
            return <polyline key={index} points={shape.points} {...commonProps} />;
        case "polygon":
            return <polygon key={index} points={shape.points} {...commonProps} />;
        case "ellipse":
            return <ellipse key={index} cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} {...commonProps} />;
        default:
            return assertNever(shape.tag);
    }
}

function renderOriginSvg(icon: OriginSvgIcon, size: number): JSX.Element {
    return (
        <svg
            className="sbHiddenIconTile-originSvg"
            viewBox={icon.viewBox}
            width={size}
            height={size}
            fill="none"
            aria-hidden="true"
            data-origin-svg="true"
        >
            {icon.shapes.map((shape, index) => renderOriginSvgShape(shape, index))}
        </svg>
    );
}

const UiOriginIconTile: React.FC<{
    reason: HiddenItemReason;
    iconUrl?: string;
    originSvg?: OriginSvgIcon;
    title?: string;
    variant?: "row" | "grid";
}> = ({ reason, iconUrl, originSvg, title, variant = "row" }) => {
    const [imgFailed, setImgFailed] = React.useState(false);

    React.useEffect(() => {
        setImgFailed(false);
    }, [iconUrl]);

    const tone = getUiIconTone(reason);
    const useImg = Boolean(iconUrl && !imgFailed);
    const useOriginSvg = !useImg && Boolean(originSvg);
    const sourceTag = useImg ? "img" : useOriginSvg ? "svg" : "glyph";
    const svgSize = variant === "grid" ? 20 : 16;

    return (
        <span
            className={
                `sbHiddenIconTile sbHiddenIconTile-tone-${tone}` +
                (variant === "grid" ? " sbHiddenIconTile-grid" : "") +
                (useImg ? " is-origin-img" : "")
            }
            data-icon-source={sourceTag}
            title={title}
            aria-hidden="true"
        >
            {useImg && iconUrl ? (
                <img
                    className="sbHiddenIconTile-img"
                    src={iconUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                />
            ) : useOriginSvg && originSvg ? (
                renderOriginSvg(originSvg, svgSize)
            ) : (
                renderUiReasonGlyph(reason)
            )}
        </span>
    );
};

function renderExternalLinkIcon(): JSX.Element {
    return (
        <svg className="sbHiddenItem-linkIcon" viewBox="0 0 12 12" width="11" height="11" fill="none" aria-hidden="true">
            <path
                d="M7 2.25h2.75V5M9.75 2.25L5.5 6.5M8.75 7.25v1.5a1 1 0 0 1-1 1h-4.5a1 1 0 0 1-1-1v-4.5a1 1 0 0 1 1-1h1.5"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

function renderPlayStatIcon(): JSX.Element {
    return (
        <svg viewBox="0 0 14 14" width="11" height="11" fill="none" aria-hidden="true">
            <rect x="1.5" y="2.5" width="11" height="9" rx="2" stroke="currentColor" strokeWidth="1.25" />
            <path d="M5.75 5.15l3.2 1.85-3.2 1.85V5.15Z" fill="currentColor" />
        </svg>
    );
}

function getKindLabel(kind: HiddenItemKind): string {
    switch (kind) {
        case "ui":
            return t("bcHiddenKindUi", "UI");
        case "video":
            return t("bcHiddenKindVideo", "Video");
        case "status":
            return t("bcHiddenKindStatus", "Post");
        case "comment":
            return t("bcHiddenKindComment", "Comment");
        case "selector":
            return t("bcHiddenKindSelector", "Filter");
        case "sponsor":
            return t("bcHiddenKindSponsor", "Sponsor");
        case "segment":
            return t("bcHiddenKindSegment", "Segment");
        default:
            return assertNever(kind);
    }
}

interface UiReasonCopy {
    section: string;
    title: string;
    desc: string;
}

function getUiReasonCopy(reason: HiddenItemReason): UiReasonCopy | null {
    const headerSection = t("optionsItemUiHeader", "Title Bar Icons");
    const mainSection = t("optionsItemUiMain", "Main Page");
    const videoSection = t("optionsItemUiVideo", "Video Page");
    const dynamicSection = t("optionsItemUiDynamic", "Dynamic Page");

    switch (reason) {
        case "ui-nav-app":
            return {
                section: headerSection,
                title: t("bcHideNavAppTitle", "App Download Icon"),
                desc: t("bcHideNavAppDesc", "Hides the Download App icon and QR code popup."),
            };
        case "ui-nav-match":
            return {
                section: headerSection,
                title: t("bcHideNavMatchTitle", "Esports Match Icon"),
                desc: t("bcHideNavMatchDesc", "Hides the Esports Match navigation icon."),
            };
        case "ui-nav-show":
            return {
                section: headerSection,
                title: t("bcHideNavShowTitle", "Member Shop / Show Icon"),
                desc: t("bcHideNavShowDesc", "Hides the Member Shop / Show navigation icon."),
            };
        case "ui-nav-game":
            return {
                section: headerSection,
                title: t("bcHideNavGameTitle", "Game Center Icon"),
                desc: t("bcHideNavGameDesc", "Hides the Game Center navigation icon."),
            };
        case "ui-nav-location":
            return {
                section: headerSection,
                title: t("bcHideNavLocationTitle", "Event & Promo Entry Icon"),
                desc: t("bcHideNavLocationDesc", "Hides seasonal campaign and event entry icons."),
            };
        case "ui-search-placeholder":
            return {
                section: headerSection,
                title: t("bcHideSearchPlaceholderTitle", "Search Bar Placeholder"),
                desc: t("bcHideSearchPlaceholderDesc", "Hides trending promotional text inside the search box."),
            };
        case "ui-search-trending":
            return {
                section: headerSection,
                title: t("bcHideSearchTrendingTitle", "Search Popover Trending"),
                desc: t(
                    "bcHideSearchTrendingDesc",
                    "Hides the trending hot-search section inside the search bar popover while keeping search history and suggestions."
                ),
            };
        case "ui-feed-ad":
            return {
                section: mainSection,
                title: t("bcHideFeedAdTitle", "Sponsored Feed Ad Cards"),
                desc: t("bcHideFeedAdDesc", "Hides sponsored ad cards in homepage feeds."),
            };
        case "ui-feed-cheese":
            return {
                section: mainSection,
                title: t("bcHideFeedCheeseTitle", "Paid Course Cards"),
                desc: t("bcHideFeedCheeseDesc", "Hides paid course promo cards in homepage feeds."),
            };
        case "ui-feed-ad-creative":
            return {
                section: mainSection,
                title: t("bcHideFeedAdCreativeTitle", "Promotional Feed Cards"),
                desc: t("bcHideFeedAdCreativeDesc", "Hides native promotional cards in homepage feeds."),
            };
        case "ui-video-ad-small":
            return {
                section: videoSection,
                title: t("bcHideVideoAdSmallTitle", "Sidebar Small Ad Cards"),
                desc: t("bcHideVideoAdSmallDesc", "Hides compact ad cards on video watch sidebars."),
            };
        case "ui-video-game-small":
            return {
                section: videoSection,
                title: t("bcHideVideoGameSmallTitle", "Sidebar Small Game Cards"),
                desc: t("bcHideVideoGameSmallDesc", "Hides compact game promo cards on video watch sidebars."),
            };
        case "ui-video-resource-list":
            return {
                section: videoSection,
                title: t("bcHideVideoResourceListTitle", "Resource List Panel"),
                desc: t("bcHideVideoResourceListDesc", "Hides the promotional resource list section."),
            };
        case "ui-video-copyright":
            return {
                section: videoSection,
                title: t("bcHideVideoCopyrightTitle", "Copyright Badge"),
                desc: t("bcHideVideoCopyrightDesc", "Hides the copyright notice tag under the video title."),
            };
        case "ui-video-vip-entry":
            return {
                section: videoSection,
                title: t("bcHideVideoVipEntryTitle", "VIP Entry Banner"),
                desc: t("bcHideVideoVipEntryDesc", "Hides the Big VIP promotional entry banner."),
            };
        case "ui-video-note":
            return {
                section: videoSection,
                title: t("bcHideVideoNoteTitle", "Video Notes Entry"),
                desc: t("bcHideVideoNoteDesc", "Hides the video notes prompt block."),
            };
        case "ui-video-port-button":
            return {
                section: videoSection,
                title: t("bcHideVideoPortButtonTitle", "Extra Action Button"),
                desc: t("bcHideVideoPortButtonDesc", "Hides the extra third-party button under the player."),
            };
        case "ui-dynamic-trending":
            return {
                section: dynamicSection,
                title: t("bcDynamicHideTrendingTitle", "Trending Search Sidebar"),
                desc: t("bcDynamicHideTrendingDesc", "Hides the trending topics card in the dynamic feed sidebar."),
            };
        case "content-charging":
        case "content-charging-selector":
        case "content-duration":
        case "content-title":
        case "content-uploader":
        case "content-status":
        case "content-comment":
        case "sponsor-dynamic":
        case "sponsor-comment":
        case "video-segment":
            return null;
        default:
            return assertNever(reason);
    }
}

function getRuleGroupLabel(source: HiddenRuleSource | undefined, specificGroupLabel: string): string {
    if (!source) return specificGroupLabel;
    switch (source) {
        case "common":
            return t("bcCommonRulesTitle", "Common Rules");
        case "custom":
            return specificGroupLabel;
        default:
            return assertNever(source);
    }
}

function getChargingModeReasonTag(mode: ChargingListMode | undefined): string {
    if (!mode) return "";
    switch (mode) {
        case "blocklist":
            return t("bcChargingModeBlocklist", "Blocklist");
        case "allowlist":
            return t("bcHiddenDetailNotInAllowlist", "Not in Allowlist");
        default:
            return assertNever(mode);
    }
}

function getVideoSegmentActionLabel(action: VideoSegmentAction | undefined): string {
    if (!action) return t("optionsGroupVideoCleaner", "Video Cleaner");
    switch (action) {
        case "auto-skip":
            return t("autoSkip", "Auto Skip");
        case "manual-skip":
            return t("manualSkip", "Manual Skip");
        case "mute":
            return t("bcHiddenVideoActionMute", "Mute");
        case "poi-auto":
            return t("autoSkip_POI", "Auto skip to the start");
        case "poi-manual":
            return t("manualSkip_POI", "Ask when video loads");
        case "full":
            return t("bcHiddenVideoActionFull", "Full Video");
        case "overlay":
            return t("showOverlay", "Show In Seek Bar");
        default:
            return assertNever(action);
    }
}

function formatCreatorSummary(name?: string, id?: string, fallbackDetail?: string): string {
    const cleanName = name?.trim() ?? "";
    const cleanId = id?.trim() ?? "";
    if (cleanName && cleanId && cleanName !== `UID ${cleanId}`) {
        return `${cleanName} (UID ${cleanId})`;
    }
    if (cleanName) return cleanName;
    if (cleanId) return `UID ${cleanId}`;
    return fallbackDetail?.trim() ?? "";
}

function hasOriginMetadataStrip(item: HiddenPageItem): boolean {
    if (isUiIconReason(item.reason)) return false;
    return Boolean(item.creatorName || item.creatorId || item.viewsText || item.publishText);
}

interface HiddenItemDisplay {
    isIconRow: boolean;
    kindLabel: string;
    primaryText: string;
    reasonTitle: string;
    ruleChip?: string;
    reasonDetail?: string;
    originHostPath?: string;
    originCountText?: string;
}

function formatHiddenItemDisplay(item: HiddenPageItem): HiddenItemDisplay {
    const kindLabel = getKindLabel(item.kind);
    const hasOriginStrip = hasOriginMetadataStrip(item);
    const uiCopy = getUiReasonCopy(item.reason);
    if (uiCopy) {
        if (isUiIconReason(item.reason)) {
            const primaryText = item.label || uiCopy.title;
            const showRuleInReason = Boolean(item.label && item.label !== uiCopy.title);
            const reasonTitle = showRuleInReason
                ? `${uiCopy.title} \u00b7 ${uiCopy.section}`
                : uiCopy.section;
            const originHostPath = item.url ? formatBilibiliOriginHostPath(item.url) : undefined;
            const originCountText =
                item.originCount !== undefined && item.originCount > 0
                    ? t("bcHiddenOriginItemsCount", `${item.originCount} items`, [String(item.originCount)])
                    : undefined;
            const reasonDetail = item.detail || (!item.label && !item.url ? uiCopy.desc : undefined);
            return {
                isIconRow: true,
                kindLabel,
                primaryText,
                reasonTitle,
                reasonDetail,
                originHostPath: originHostPath || undefined,
                originCountText,
            };
        }
        if (item.label) {
            return {
                isIconRow: false,
                kindLabel,
                primaryText: item.label,
                reasonTitle: `${uiCopy.title} \u00b7 ${uiCopy.section}`,
            };
        }
        return {
            isIconRow: false,
            kindLabel,
            primaryText: uiCopy.title,
            reasonTitle: uiCopy.section,
            reasonDetail: uiCopy.desc,
        };
    }

    const reason = item.reason;
    switch (reason) {
        case "content-charging":
        case "content-charging-selector": {
            const baseReason =
                reason === "content-charging"
                    ? t("bcHiddenReasonCharging", "Charge-only")
                    : t("bcHiddenReasonChargingSelector", "Charge-only filter");
            const modeTag = getChargingModeReasonTag(item.chargingMode);
            const creator = formatCreatorSummary(item.creatorName, item.creatorId, item.detail);
            const detailParts: string[] = [];
            if (!hasOriginStrip && creator) {
                detailParts.push(`${t("bcHiddenDetailCreator", "Creator")}: ${creator}`);
            }
            if (item.isRepostOrigin) {
                detailParts.push(t("bcHiddenDetailRepostOrigin", "Reposted creator"));
            }
            return {
                isIconRow: false,
                kindLabel,
                primaryText: item.label || baseReason,
                reasonTitle: modeTag ? `${baseReason} \u00b7 ${modeTag}` : baseReason,
                reasonDetail: detailParts.length > 0 ? detailParts.join(" \u00b7 ") : undefined,
            };
        }
        case "content-duration": {
            const baseReason = t("bcHiddenReasonDuration", "Short video");
            const attrGroup = t("bcTabAttributeRules", "Attribute Rules");
            const durationDetail =
                item.durationText && item.minDurationText
                    ? t(
                          "bcHiddenDetailDuration",
                          `Duration ${item.durationText} (min ${item.minDurationText})`,
                          [item.durationText, item.minDurationText]
                      )
                    : item.detail;
            const detailParts: string[] = [];
            if (durationDetail) detailParts.push(durationDetail);
            if (!hasOriginStrip && item.creatorName) {
                detailParts.push(`${t("bcHiddenDetailCreator", "Creator")}: ${item.creatorName}`);
            }
            return {
                isIconRow: false,
                kindLabel,
                primaryText: item.label || baseReason,
                reasonTitle: `${baseReason} \u00b7 ${attrGroup}`,
                reasonDetail: detailParts.length > 0 ? detailParts.join(" \u00b7 ") : undefined,
            };
        }
        case "content-title": {
            const baseReason = t("bcHiddenReasonTitle", "Title rule");
            const groupLabel = getRuleGroupLabel(item.ruleSource, t("bcGroupVideo", "Video Titles"));
            const pattern = item.rulePattern || item.detail;
            const detailParts: string[] = [];
            if (item.matchField === "tag") {
                detailParts.push(t("bcHiddenDetailMatchedTag", "Matched tag"));
            }
            if (!hasOriginStrip && item.creatorName) {
                detailParts.push(`${t("bcHiddenDetailCreator", "Creator")}: ${item.creatorName}`);
            }
            return {
                isIconRow: false,
                kindLabel,
                primaryText: item.label || baseReason,
                reasonTitle: `${baseReason} \u00b7 ${groupLabel}`,
                ruleChip: pattern ? `${t("bcHiddenDetailRule", "Rule")}: /${pattern}/` : undefined,
                reasonDetail: detailParts.length > 0 ? detailParts.join(" \u00b7 ") : undefined,
            };
        }
        case "content-uploader": {
            const baseReason = t("bcHiddenReasonUploader", "Uploader rule");
            const groupLabel = t("bcGroupUp", "Uploaders");
            const pattern = item.rulePattern || item.detail;
            const creator = formatCreatorSummary(item.creatorName, item.creatorId);
            return {
                isIconRow: false,
                kindLabel,
                primaryText: item.label || creator || baseReason,
                reasonTitle: `${baseReason} \u00b7 ${groupLabel}`,
                ruleChip: pattern ? `${t("bcHiddenDetailRule", "Rule")}: /${pattern}/` : undefined,
                reasonDetail: !hasOriginStrip && creator ? `${t("bcHiddenDetailCreator", "Creator")}: ${creator}` : undefined,
            };
        }
        case "content-status": {
            const baseReason = t("bcHiddenReasonStatus", "Post rule");
            const groupLabel = getRuleGroupLabel(item.ruleSource, t("bcGroupStatus", "Dynamic Posts"));
            const pattern = item.rulePattern || item.detail;
            const creator = formatCreatorSummary(item.creatorName, item.creatorId);
            return {
                isIconRow: false,
                kindLabel,
                primaryText: item.label || baseReason,
                reasonTitle: `${baseReason} \u00b7 ${groupLabel}`,
                ruleChip: pattern ? `${t("bcHiddenDetailRule", "Rule")}: /${pattern}/` : undefined,
                reasonDetail: !hasOriginStrip && creator ? `${t("bcHiddenDetailCreator", "Creator")}: ${creator}` : undefined,
            };
        }
        case "content-comment": {
            const baseReason = t("bcHiddenReasonComment", "Comment rule");
            const groupLabel = getRuleGroupLabel(item.ruleSource, t("bcGroupComment", "Comments"));
            const pattern = item.rulePattern || item.detail;
            return {
                isIconRow: false,
                kindLabel,
                primaryText: item.label || baseReason,
                reasonTitle: `${baseReason} \u00b7 ${groupLabel}`,
                ruleChip: pattern ? `${t("bcHiddenDetailRule", "Rule")}: /${pattern}/` : undefined,
            };
        }
        case "sponsor-dynamic": {
            const sponsorGroup = t("bcHiddenSourceSponsorBlock", "Sponsor Block");
            const cat = item.sponsorCategory || item.detail;
            let title = t("bcHiddenReasonSponsorDynamic", "Sponsored post");
            let detail = t("bcHiddenDetailSponsorGoods", "Contains promotional goods card");
            if (cat === "dynamicSponsor_forward_sponsor") {
                title = t("category_dynamicSponsor_forward_sponsor", "Forwarded Sponsor");
                detail = t("bcHiddenDetailSponsorForward", "Forwarded promotional goods link");
            } else if (cat === "dynamicSponsor_suspicion_sponsor") {
                title = t("category_dynamicSponsor_suspicion_sponsor", "Suspected Sponsor");
                detail = item.sponsorMatches
                    ? t("bcHiddenDetailSponsorKeywords", `Matched keywords: ${item.sponsorMatches}`, [
                          item.sponsorMatches,
                      ])
                    : t("category_dynamicSponsor_suspicion_sponsor_description", "Suspected promotional post");
            }
            return {
                isIconRow: false,
                kindLabel,
                primaryText: item.label || title,
                reasonTitle: `${title} \u00b7 ${sponsorGroup}`,
                reasonDetail: detail,
            };
        }
        case "sponsor-comment": {
            const sponsorGroup = t("bcHiddenSourceSponsorBlock", "Sponsor Block");
            const title = t("bcHiddenReasonSponsorComment", "Sponsored comment");
            return {
                isIconRow: false,
                kindLabel,
                primaryText: item.label || title,
                reasonTitle: `${title} \u00b7 ${sponsorGroup}`,
                reasonDetail: t("bcHiddenDetailSponsorComment", "Comment contains promotional goods link"),
            };
        }
        case "video-segment": {
            const categoryKey = item.segmentCategory || "sponsor";
            const categoryLabel = t(`category_${categoryKey}`, categoryKey);
            const actionLabel = getVideoSegmentActionLabel(item.segmentAction);
            const rangeText = item.segmentTimeRange || item.label || "";
            return {
                isIconRow: false,
                kindLabel,
                primaryText: categoryLabel,
                reasonTitle: actionLabel,
                ruleChip: rangeText || undefined,
            };
        }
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
            return {
                isIconRow: isUiIconReason(reason),
                kindLabel,
                primaryText: item.label || kindLabel,
                reasonTitle: t("optionsGroupUiCleaner", "UI Cleaner"),
            };
        default:
            return assertNever(reason);
    }
}

function renderPrimaryLabel(primaryText: string, url: string | undefined): JSX.Element {
    if (url) {
        const openHint = t("bcHiddenOriginOpenLink", "Open on Bilibili");
        return (
            <a
                className="sbHiddenItem-label sbHiddenItem-link"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                title={`${primaryText} — ${openHint}`}
            >
                <span className="sbHiddenItem-linkText">{primaryText}</span>
                {renderExternalLinkIcon()}
            </a>
        );
    }
    return (
        <span className="sbHiddenItem-label" title={primaryText}>
            {primaryText}
        </span>
    );
}

function renderOriginMetadataRow(item: HiddenPageItem): JSX.Element | null {
    if (!hasOriginMetadataStrip(item)) return null;

    const upBadgeLabel = t("bcHiddenOriginUp", "UP");
    const cleanName = item.creatorName?.trim() ?? "";
    const cleanId = item.creatorId?.trim() ?? "";
    const displayName = cleanName || (cleanId ? `UID ${cleanId}` : "");
    const spaceUrl = buildBilibiliSpaceUrl(cleanId);
    const showInlineUid = Boolean(
        cleanId &&
            cleanName &&
            cleanName !== `UID ${cleanId}` &&
            (item.reason === "content-charging" ||
                item.reason === "content-charging-selector" ||
                item.reason === "content-uploader")
    );
    const creatorTooltip = formatCreatorSummary(cleanName, cleanId);

    return (
        <div className="sbHiddenOriginMeta">
            {displayName && (
                <span className="sbHiddenOriginUp" title={creatorTooltip || displayName}>
                    <span className="sbHiddenUpTag">{upBadgeLabel}</span>
                    {spaceUrl ? (
                        <a
                            className="sbHiddenOriginUpName"
                            href={spaceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {displayName}
                        </a>
                    ) : (
                        <span className="sbHiddenOriginUpName">{displayName}</span>
                    )}
                    {showInlineUid && <span className="sbHiddenOriginUid">UID {cleanId}</span>}
                </span>
            )}
            {item.viewsText && (
                <span className="sbHiddenOriginStat">
                    {renderPlayStatIcon()}
                    <span>{item.viewsText}</span>
                </span>
            )}
            {item.publishText && (
                <span className="sbHiddenOriginStat">
                    {(displayName || item.viewsText) && (
                        <span className="sbHiddenOriginDot" aria-hidden="true">
                            {"\u00b7"}
                        </span>
                    )}
                    <span>{item.publishText}</span>
                </span>
            )}
        </div>
    );
}

export const HiddenItemsBox = React.forwardRef<HiddenItemsBoxHandle, HiddenItemsBoxProps>(
    function HiddenItemsBox({ sendTabMessage }, ref) {
        const [items, setItems] = React.useState<HiddenPageItem[]>([]);
        const [supported, setSupported] = React.useState<boolean>(false);
        const [moduleEnabled, setModuleEnabled] = React.useState<Record<HiddenCleanerGroup, boolean>>(() =>
            readAllModuleEnabledStates()
        );
        const [expandedGroups, setExpandedGroups] = React.useState<Record<HiddenCleanerGroup, boolean>>({
            ui: false,
            content: false,
            video: false,
        });
        const [refreshNonce, setRefreshNonce] = React.useState<number>(0);
        const delayedRefreshTimerRef = React.useRef<number | null>(null);

        const triggerRefresh = React.useCallback(() => {
            setRefreshNonce((n) => n + 1);
        }, []);

        const scheduleDelayedRefresh = React.useCallback(() => {
            if (delayedRefreshTimerRef.current !== null) {
                window.clearTimeout(delayedRefreshTimerRef.current);
            }
            delayedRefreshTimerRef.current = window.setTimeout(() => {
                delayedRefreshTimerRef.current = null;
                triggerRefresh();
            }, 220);
        }, [triggerRefresh]);

        React.useImperativeHandle(
            ref,
            () => ({
                refresh: triggerRefresh,
            }),
            [triggerRefresh]
        );

        const sendTabMessageRef = React.useRef(sendTabMessage);
        sendTabMessageRef.current = sendTabMessage;

        React.useEffect(() => {
            let mounted = true;
            sendTabMessageRef.current({ message: "getPageHiddenItems" }, (raw) => {
                void chrome.runtime.lastError;
                if (!mounted) return;
                if (!raw || typeof raw !== "object" || !("items" in raw) || !Array.isArray(raw.items)) {
                    setSupported(false);
                    setItems([]);
                    return;
                }
                setSupported(true);
                setItems(normalizeHiddenPageItems(raw.items));
            });
            return () => {
                mounted = false;
            };
        }, [refreshNonce]);

        React.useEffect(() => {
            const handleConfigSync = (changes?: StorageChangesObject) => {
                if (
                    !changes ||
                    "enableUiCleaner" in changes ||
                    "enableContentCleaner" in changes ||
                    "disableSkipping" in changes
                ) {
                    setModuleEnabled(readAllModuleEnabledStates());
                }
                if (changes && !Object.keys(changes).some((key) => WATCHED_CONFIG_KEYS.has(key))) {
                    return;
                }
                scheduleDelayedRefresh();
            };

            Config.configSyncListeners.push(handleConfigSync);
            return () => {
                if (delayedRefreshTimerRef.current !== null) {
                    window.clearTimeout(delayedRefreshTimerRef.current);
                    delayedRefreshTimerRef.current = null;
                }
                const idx = Config.configSyncListeners.indexOf(handleConfigSync);
                if (idx >= 0) Config.configSyncListeners.splice(idx, 1);
            };
        }, [scheduleDelayedRefresh]);

        const groupedItems = React.useMemo(() => groupHiddenPageItems(items), [items]);

        const toggleGroup = React.useCallback((group: HiddenCleanerGroup) => {
            setExpandedGroups((prev) => ({
                ...prev,
                [group]: !prev[group],
            }));
        }, []);

        const handleToggleModule = React.useCallback(
            (group: HiddenCleanerGroup) => {
                const nextEnabled = !isCleanerGroupEnabled(group);
                setModuleEnabled((prev) => ({
                    ...prev,
                    [group]: nextEnabled,
                }));
                setCleanerGroupEnabled(group, nextEnabled);
                if (supported) {
                    scheduleDelayedRefresh();
                }
            },
            [scheduleDelayedRefresh, supported]
        );

        const sectionLabel = t("bcPopupHiddenTitle", "Hidden on this page");

        return (
            <div className="sbHiddenGroups" role="region" aria-label={sectionLabel}>
                {HIDDEN_CLEANER_GROUPS.map((group) => {
                    const groupItems = groupedItems[group];
                    const count = groupItems.length;
                    const expanded = supported && expandedGroups[group];
                    const enabled = moduleEnabled[group];
                    const titleLabel = getCleanerGroupLabel(group);
                    const toggleAriaLabel = t("bcPopupToggleModule", `Toggle ${titleLabel}`, [titleLabel]);
                    const drawerId = `sb-hidden-drawer-${group}`;

                    return (
                        <section
                            key={group}
                            className={"sbCard sbHiddenBox" + (!enabled ? " is-module-off" : "")}
                            data-cleaner-group={group}
                            aria-label={titleLabel}
                        >
                            <div className="sbHiddenBox-header">
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={enabled}
                                    aria-label={toggleAriaLabel}
                                    title={toggleAriaLabel}
                                    className={"sbModuleSwitch sbHiddenBox-switch" + (enabled ? " on" : "")}
                                    data-cleaner-switch={group}
                                    onClick={() => handleToggleModule(group)}
                                />
                                {supported ? (
                                    <button
                                        type="button"
                                        className="sbHiddenBox-toggle"
                                        aria-expanded={expanded}
                                        aria-controls={drawerId}
                                        onClick={() => toggleGroup(group)}
                                    >
                                        <span className="sbHiddenBox-titleGroup">
                                            {renderCleanerGroupIcon(group)}
                                            <span className="sbHiddenBox-title">{titleLabel}</span>
                                        </span>
                                        <span className="sbHiddenBox-right">
                                            <span className={"sbHiddenBox-count" + (count === 0 ? " is-zero" : "")}>
                                                {count}
                                            </span>
                                            <svg
                                                className={"sbHiddenBox-caret" + (expanded ? " open" : "")}
                                                width="14"
                                                height="14"
                                                viewBox="0 0 16 16"
                                                fill="none"
                                                aria-hidden="true"
                                            >
                                                <path
                                                    d="M4 6.25L8 10.25L12 6.25"
                                                    stroke="currentColor"
                                                    strokeWidth="1.6"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                />
                                            </svg>
                                        </span>
                                    </button>
                                ) : (
                                    <div className="sbHiddenBox-static">
                                        <span className="sbHiddenBox-titleGroup">
                                            {renderCleanerGroupIcon(group)}
                                            <span className="sbHiddenBox-title">{titleLabel}</span>
                                        </span>
                                    </div>
                                )}
                            </div>

                            {expanded && (
                                <div id={drawerId} className="sbHiddenDrawer">
                                    {count === 0 ? (
                                        <div className="sbHiddenEmpty">
                                            {!enabled
                                                ? t("bcPopupModulePausedNotice", `${titleLabel} is turned off.`, [
                                                      titleLabel,
                                                  ])
                                                : getCleanerGroupEmptyText(group)}
                                        </div>
                                    ) : (() => {
                                        const compactIcons = groupItems.filter((item) =>
                                            isCompactUiIconReason(item.reason)
                                        );
                                        const listItems = groupItems.filter(
                                            (item) => !isCompactUiIconReason(item.reason)
                                        );
                                        const gridLayoutClass =
                                            compactIcons.length === 1
                                                ? " is-single"
                                                : compactIcons.length === 2
                                                ? " is-pair"
                                                : "";
                                        const openHint = t("bcHiddenOriginOpenLink", "Open on Bilibili");

                                        return (
                                            <div className="sbHiddenDrawerBody">
                                                {compactIcons.length > 0 && (
                                                    <ul className={"sbHiddenIconGrid" + gridLayoutClass}>
                                                        {compactIcons.map((item) => {
                                                            const display = formatHiddenItemDisplay(item);
                                                            const subCaption =
                                                                display.originHostPath ||
                                                                display.reasonDetail ||
                                                                display.reasonTitle;
                                                            const tooltipParts = [
                                                                display.primaryText,
                                                                display.reasonTitle,
                                                            ];
                                                            if (display.reasonDetail) {
                                                                tooltipParts.push(display.reasonDetail);
                                                            }
                                                            if (display.originCountText) {
                                                                tooltipParts.push(display.originCountText);
                                                            }
                                                            if (item.url) {
                                                                tooltipParts.push(`${item.url} (${openHint})`);
                                                            }
                                                            const tileTooltip = tooltipParts.join("\n");
                                                            const tileContent = (
                                                                <>
                                                                    {(item.originBadge ||
                                                                        item.originCount ||
                                                                        item.url) && (
                                                                        <span className="sbHiddenIconCard-corner">
                                                                            {item.originBadge ? (
                                                                                <span className="sbHiddenIconBadge">
                                                                                    {item.originBadge}
                                                                                </span>
                                                                            ) : item.originCount ? (
                                                                                <span className="sbHiddenIconBadge is-count">
                                                                                    {item.originCount}
                                                                                </span>
                                                                            ) : null}
                                                                            {item.url && renderExternalLinkIcon()}
                                                                        </span>
                                                                    )}
                                                                    <UiOriginIconTile
                                                                        reason={item.reason}
                                                                        iconUrl={item.originIconUrl}
                                                                        originSvg={item.originSvg}
                                                                        variant="grid"
                                                                    />
                                                                    <span className="sbHiddenItem-label sbHiddenIconCard-label">
                                                                        {display.primaryText}
                                                                    </span>
                                                                    {subCaption && (
                                                                        <span className="sbHiddenIconCard-sub">
                                                                            {subCaption}
                                                                        </span>
                                                                    )}
                                                                    {display.reasonDetail &&
                                                                        display.originHostPath && (
                                                                            <span className="sbHiddenIconCard-preview">
                                                                                {display.reasonDetail}
                                                                            </span>
                                                                        )}
                                                                </>
                                                            );

                                                            return (
                                                                <li
                                                                    key={item.id}
                                                                    className="sbHiddenItem sbHiddenIconCard"
                                                                    data-hidden-reason={item.reason}
                                                                >
                                                                    {item.url ? (
                                                                        <a
                                                                            className="sbHiddenIconCard-surface is-link"
                                                                            href={item.url}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            title={tileTooltip}
                                                                        >
                                                                            {tileContent}
                                                                        </a>
                                                                    ) : (
                                                                        <div
                                                                            className="sbHiddenIconCard-surface"
                                                                            title={tileTooltip}
                                                                        >
                                                                            {tileContent}
                                                                        </div>
                                                                    )}
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                )}

                                                {listItems.length > 0 && (
                                                    <ul className="sbHiddenList">
                                                        {listItems.map((item) => {
                                                            const display = formatHiddenItemDisplay(item);
                                                            if (display.isIconRow) {
                                                                return (
                                                                    <li
                                                                        key={item.id}
                                                                        className="sbHiddenItem sbHiddenItem-iconRow"
                                                                        data-hidden-reason={item.reason}
                                                                    >
                                                                        <UiOriginIconTile
                                                                            reason={item.reason}
                                                                            iconUrl={item.originIconUrl}
                                                                            originSvg={item.originSvg}
                                                                            title={display.primaryText}
                                                                        />
                                                                        <div className="sbHiddenIconBody">
                                                                            <div className="sbHiddenItem-top">
                                                                                {renderPrimaryLabel(
                                                                                    display.primaryText,
                                                                                    item.url
                                                                                )}
                                                                                {display.originCountText && (
                                                                                    <span className="sbHiddenOriginCount">
                                                                                        {display.originCountText}
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                            <div
                                                                                className="sbHiddenItem-reason"
                                                                                title={display.reasonTitle}
                                                                            >
                                                                                {display.reasonTitle}
                                                                            </div>
                                                                            {(display.originHostPath ||
                                                                                display.reasonDetail) && (
                                                                                <div className="sbHiddenItem-meta">
                                                                                    {display.originHostPath &&
                                                                                        item.url && (
                                                                                            <a
                                                                                                className="sbHiddenOriginHost"
                                                                                                href={item.url}
                                                                                                target="_blank"
                                                                                                rel="noopener noreferrer"
                                                                                                title={item.url}
                                                                                            >
                                                                                                {display.originHostPath}
                                                                                            </a>
                                                                                        )}
                                                                                    {display.reasonDetail && (
                                                                                        <span
                                                                                            className="sbHiddenItem-detail"
                                                                                            title={display.reasonDetail}
                                                                                        >
                                                                                            {display.reasonDetail}
                                                                                        </span>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </li>
                                                                );
                                                            }

                                                            return (
                                                                <li
                                                                    key={item.id}
                                                                    className="sbHiddenItem"
                                                                    data-hidden-reason={item.reason}
                                                                >
                                                                    <div className="sbHiddenItem-top">
                                                                        <span
                                                                            className={`sbHiddenKind sbHiddenKind-${item.kind}`}
                                                                        >
                                                                            {display.kindLabel}
                                                                        </span>
                                                                        {renderPrimaryLabel(
                                                                            display.primaryText,
                                                                            item.url
                                                                        )}
                                                                        {item.durationText && (
                                                                            <span className="sbHiddenDuration">
                                                                                {item.durationText}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    {renderOriginMetadataRow(item)}
                                                                    <div
                                                                        className="sbHiddenItem-reason"
                                                                        title={display.reasonTitle}
                                                                    >
                                                                        {display.reasonTitle}
                                                                    </div>
                                                                    {(display.ruleChip || display.reasonDetail) && (
                                                                        <div className="sbHiddenItem-meta">
                                                                            {display.ruleChip && (
                                                                                <span
                                                                                    className="sbHiddenItem-rule"
                                                                                    title={display.ruleChip}
                                                                                >
                                                                                    {display.ruleChip}
                                                                                </span>
                                                                            )}
                                                                            {display.reasonDetail && (
                                                                                <span
                                                                                    className="sbHiddenItem-detail"
                                                                                    title={display.reasonDetail}
                                                                                >
                                                                                    {display.reasonDetail}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                )}
                                            </div>
                                        );
                                    })()}
                                </div>
                            )}
                        </section>
                    );
                })}
            </div>
        );
    }
);

export default HiddenItemsBox;
