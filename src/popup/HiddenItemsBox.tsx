import * as React from "react";
import Config from "../config";
import type { StorageChangesObject } from "../config/config";
import {
    assertNever,
    ChargingListMode,
    groupHiddenPageItems,
    HIDDEN_CLEANER_GROUPS,
    HiddenCleanerGroup,
    HiddenItemKind,
    HiddenItemReason,
    HiddenPageItem,
    HiddenRuleSource,
    normalizeHiddenPageItems,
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

interface HiddenItemDisplay {
    kindLabel: string;
    primaryText: string;
    reasonTitle: string;
    ruleChip?: string;
    reasonDetail?: string;
}

function formatHiddenItemDisplay(item: HiddenPageItem): HiddenItemDisplay {
    const kindLabel = getKindLabel(item.kind);
    const uiCopy = getUiReasonCopy(item.reason);
    if (uiCopy) {
        if (item.label) {
            return {
                kindLabel,
                primaryText: item.label,
                reasonTitle: uiCopy.section,
                reasonDetail: uiCopy.title,
            };
        }
        return {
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
            if (creator) {
                detailParts.push(`${t("bcHiddenDetailCreator", "Creator")}: ${creator}`);
            }
            if (item.isRepostOrigin) {
                detailParts.push(t("bcHiddenDetailRepostOrigin", "Reposted creator"));
            }
            return {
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
                          `Duration ${item.durationText} < ${item.minDurationText} min`,
                          [item.durationText, item.minDurationText]
                      )
                    : item.detail;
            const detailParts: string[] = [];
            if (durationDetail) detailParts.push(durationDetail);
            if (item.creatorName) {
                detailParts.push(`${t("bcHiddenDetailCreator", "Creator")}: ${item.creatorName}`);
            }
            return {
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
            if (item.creatorName) {
                detailParts.push(`${t("bcHiddenDetailCreator", "Creator")}: ${item.creatorName}`);
            }
            return {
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
                kindLabel,
                primaryText: item.label || creator || baseReason,
                reasonTitle: `${baseReason} \u00b7 ${groupLabel}`,
                ruleChip: pattern ? `${t("bcHiddenDetailRule", "Rule")}: /${pattern}/` : undefined,
                reasonDetail: creator ? `${t("bcHiddenDetailCreator", "Creator")}: ${creator}` : undefined,
            };
        }
        case "content-status": {
            const baseReason = t("bcHiddenReasonStatus", "Post rule");
            const groupLabel = getRuleGroupLabel(item.ruleSource, t("bcGroupStatus", "Dynamic Posts"));
            const pattern = item.rulePattern || item.detail;
            const creator = formatCreatorSummary(item.creatorName, item.creatorId);
            return {
                kindLabel,
                primaryText: item.label || baseReason,
                reasonTitle: `${baseReason} \u00b7 ${groupLabel}`,
                ruleChip: pattern ? `${t("bcHiddenDetailRule", "Rule")}: /${pattern}/` : undefined,
                reasonDetail: creator ? `${t("bcHiddenDetailCreator", "Creator")}: ${creator}` : undefined,
            };
        }
        case "content-comment": {
            const baseReason = t("bcHiddenReasonComment", "Comment rule");
            const groupLabel = getRuleGroupLabel(item.ruleSource, t("bcGroupComment", "Comments"));
            const pattern = item.rulePattern || item.detail;
            return {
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
                kindLabel,
                primaryText: item.label || kindLabel,
                reasonTitle: t("optionsGroupUiCleaner", "UI Cleaner"),
            };
        default:
            return assertNever(reason);
    }
}

export const HiddenItemsBox = React.forwardRef<HiddenItemsBoxHandle, HiddenItemsBoxProps>(
    function HiddenItemsBox({ sendTabMessage }, ref) {
        const [items, setItems] = React.useState<HiddenPageItem[]>([]);
        const [supported, setSupported] = React.useState<boolean>(false);
        const [expandedGroups, setExpandedGroups] = React.useState<Record<HiddenCleanerGroup, boolean>>({
            ui: false,
            content: false,
            video: false,
        });
        const [refreshNonce, setRefreshNonce] = React.useState<number>(0);

        const triggerRefresh = React.useCallback(() => {
            setRefreshNonce((n) => n + 1);
        }, []);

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
            let delayedTimer: number | null = null;
            const handleConfigSync = (changes?: StorageChangesObject) => {
                if (changes && !Object.keys(changes).some((key) => WATCHED_CONFIG_KEYS.has(key))) {
                    return;
                }
                if (delayedTimer !== null) {
                    window.clearTimeout(delayedTimer);
                }
                delayedTimer = window.setTimeout(() => {
                    delayedTimer = null;
                    triggerRefresh();
                }, 220);
            };

            Config.configSyncListeners.push(handleConfigSync);
            return () => {
                if (delayedTimer !== null) {
                    window.clearTimeout(delayedTimer);
                }
                const idx = Config.configSyncListeners.indexOf(handleConfigSync);
                if (idx >= 0) Config.configSyncListeners.splice(idx, 1);
            };
        }, [triggerRefresh]);

        const groupedItems = React.useMemo(() => groupHiddenPageItems(items), [items]);

        const toggleGroup = React.useCallback((group: HiddenCleanerGroup) => {
            setExpandedGroups((prev) => ({
                ...prev,
                [group]: !prev[group],
            }));
        }, []);

        if (!supported) {
            return null;
        }

        const sectionLabel = t("bcPopupHiddenTitle", "Hidden on this page");
        const moduleOffLabel = t("bcPopupModuleOff", "Off");

        return (
            <div className="sbHiddenGroups" role="region" aria-label={sectionLabel}>
                {HIDDEN_CLEANER_GROUPS.map((group) => {
                    const groupItems = groupedItems[group];
                    const count = groupItems.length;
                    const expanded = expandedGroups[group];
                    const enabled = isCleanerGroupEnabled(group);
                    const titleLabel = getCleanerGroupLabel(group);
                    const drawerId = `sb-hidden-drawer-${group}`;

                    return (
                        <section
                            key={group}
                            className={"sbCard sbHiddenBox" + (!enabled ? " is-module-off" : "")}
                            data-cleaner-group={group}
                            aria-label={titleLabel}
                        >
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
                                    {!enabled && <span className="sbHiddenBox-paused">{moduleOffLabel}</span>}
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

                            {expanded && (
                                <div id={drawerId} className="sbHiddenDrawer">
                                    {count === 0 ? (
                                        <div className="sbHiddenEmpty">{getCleanerGroupEmptyText(group)}</div>
                                    ) : (
                                        <ul className="sbHiddenList">
                                            {groupItems.map((item) => {
                                                const { kindLabel, primaryText, reasonTitle, ruleChip, reasonDetail } =
                                                    formatHiddenItemDisplay(item);
                                                return (
                                                    <li key={item.id} className="sbHiddenItem">
                                                        <div className="sbHiddenItem-top">
                                                            <span className={`sbHiddenKind sbHiddenKind-${item.kind}`}>
                                                                {kindLabel}
                                                            </span>
                                                            <span className="sbHiddenItem-label" title={primaryText}>
                                                                {primaryText}
                                                            </span>
                                                        </div>
                                                        <div className="sbHiddenItem-reason" title={reasonTitle}>
                                                            {reasonTitle}
                                                        </div>
                                                        {(ruleChip || reasonDetail) && (
                                                            <div className="sbHiddenItem-meta">
                                                                {ruleChip && (
                                                                    <span className="sbHiddenItem-rule" title={ruleChip}>
                                                                        {ruleChip}
                                                                    </span>
                                                                )}
                                                                {reasonDetail && (
                                                                    <span
                                                                        className="sbHiddenItem-detail"
                                                                        title={reasonDetail}
                                                                    >
                                                                        {reasonDetail}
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
                            )}
                        </section>
                    );
                })}
            </div>
        );
    }
);

export default HiddenItemsBox;
