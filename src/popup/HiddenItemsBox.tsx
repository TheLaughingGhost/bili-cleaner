import * as React from "react";
import Config from "../config";
import type { StorageChangesObject } from "../config/config";
import {
    assertNever,
    HiddenItemKind,
    HiddenItemReason,
    HiddenPageItem,
    normalizeHiddenPageItems,
} from "../content/cleanerCore";
import type { Message } from "../messageTypes";
import { translate as t } from "../utils/i18n";

interface HiddenItemsBoxProps {
    sendTabMessage: (data: Message, callback?: (response: unknown) => void) => void;
}

export interface HiddenItemsBoxHandle {
    refresh: () => void;
}

const DRAWER_ID = "sb-hidden-items-drawer";

const WATCHED_CONFIG_KEYS = new Set<string>([
    "enableUiCleaner",
    "enableContentCleaner",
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
        default:
            return assertNever(kind);
    }
}

function getReasonLabel(reason: HiddenItemReason): string {
    switch (reason) {
        case "ui-nav-app":
            return t("bcHideNavAppTitle", "App Download Icon");
        case "ui-nav-match":
            return t("bcHideNavMatchTitle", "Esports Match Icon");
        case "ui-nav-show":
            return t("bcHideNavShowTitle", "Member Shop / Show Icon");
        case "ui-nav-game":
            return t("bcHideNavGameTitle", "Game Center Icon");
        case "ui-nav-location":
            return t("bcHideNavLocationTitle", "Event & Promo Entry Icon");
        case "ui-search-placeholder":
            return t("bcHideSearchPlaceholderTitle", "Search Bar Placeholder");
        case "ui-search-trending":
            return t("bcHideSearchTrendingTitle", "Search Popover Trending");
        case "ui-feed-ad":
            return t("bcHideFeedAdTitle", "Sponsored Feed Ad Cards");
        case "ui-feed-cheese":
            return t("bcHideFeedCheeseTitle", "Paid Course Cards");
        case "ui-feed-ad-creative":
            return t("bcHideFeedAdCreativeTitle", "Promotional Feed Cards");
        case "ui-video-ad-small":
            return t("bcHideVideoAdSmallTitle", "Sidebar Small Ad Cards");
        case "ui-video-game-small":
            return t("bcHideVideoGameSmallTitle", "Sidebar Small Game Cards");
        case "ui-video-resource-list":
            return t("bcHideVideoResourceListTitle", "Resource List Panel");
        case "ui-video-copyright":
            return t("bcHideVideoCopyrightTitle", "Copyright Badge");
        case "ui-video-vip-entry":
            return t("bcHideVideoVipEntryTitle", "VIP Entry Banner");
        case "ui-video-note":
            return t("bcHideVideoNoteTitle", "Video Notes Entry");
        case "ui-video-port-button":
            return t("bcHideVideoPortButtonTitle", "Extra Action Button");
        case "ui-dynamic-trending":
            return t("bcDynamicHideTrendingTitle", "Trending Search Sidebar");
        case "content-charging":
            return t("bcHiddenReasonCharging", "Charge-only");
        case "content-charging-selector":
            return t("bcHiddenReasonChargingSelector", "Charge-only filter");
        case "content-duration":
            return t("bcHiddenReasonDuration", "Short video");
        case "content-title":
            return t("bcHiddenReasonTitle", "Title rule");
        case "content-uploader":
            return t("bcHiddenReasonUploader", "Uploader rule");
        case "content-status":
            return t("bcHiddenReasonStatus", "Post rule");
        case "content-comment":
            return t("bcHiddenReasonComment", "Comment rule");
        case "sponsor-dynamic":
            return t("bcHiddenReasonSponsorDynamic", "Sponsored post");
        case "sponsor-comment":
            return t("bcHiddenReasonSponsorComment", "Sponsored comment");
        default:
            return assertNever(reason);
    }
}

function formatItemDetail(item: HiddenPageItem): string {
    if (!item.detail) return "";
    if (item.kind === "sponsor") {
        if (item.detail === "dynamicSponsor_forward_sponsor") {
            return t("category_dynamicSponsor_forward_sponsor", "Forwarded Sponsor");
        }
        if (item.detail === "dynamicSponsor_suspicion_sponsor") {
            return t("category_dynamicSponsor_suspicion_sponsor", "Suspected Sponsor");
        }
        if (item.detail === "dynamicSponsor_sponsor") {
            return "";
        }
    }
    return item.detail;
}

function formatHiddenItemDisplay(item: HiddenPageItem): {
    kindLabel: string;
    primaryText: string;
    reasonLine: string;
} {
    const kindLabel = getKindLabel(item.kind);
    const reasonLabel = getReasonLabel(item.reason);
    const detail = formatItemDetail(item);

    if (item.label) {
        return {
            kindLabel,
            primaryText: item.label,
            reasonLine: detail ? `${reasonLabel} \u00b7 ${detail}` : reasonLabel,
        };
    }

    let fallbackReasonLine = detail || reasonLabel;
    if (item.kind === "ui") {
        fallbackReasonLine = t("optionsGroupUiCleaner", "UI Cleaner");
    } else if (item.kind === "sponsor" && !detail) {
        fallbackReasonLine = t("bcHiddenKindSponsor", "Sponsor");
    }

    return {
        kindLabel,
        primaryText: reasonLabel,
        reasonLine: fallbackReasonLine,
    };
}

export const HiddenItemsBox = React.forwardRef<HiddenItemsBoxHandle, HiddenItemsBoxProps>(
    function HiddenItemsBox({ sendTabMessage }, ref) {
        const [items, setItems] = React.useState<HiddenPageItem[]>([]);
        const [supported, setSupported] = React.useState<boolean>(false);
        const [expanded, setExpanded] = React.useState<boolean>(false);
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

        if (!supported) {
            return null;
        }

        const count = items.length;
        const titleLabel = t("bcPopupHiddenTitle", "Hidden on this page");

        return (
            <section className="sbHiddenBox" aria-label={titleLabel}>
                <button
                    type="button"
                    className="sbHiddenBox-toggle"
                    aria-expanded={expanded}
                    aria-controls={DRAWER_ID}
                    onClick={() => setExpanded((prev) => !prev)}
                >
                    <span className="sbHiddenBox-titleGroup">
                        <span className="sbHiddenBox-title">{titleLabel}</span>
                        <span className={"sbHiddenBox-count" + (count === 0 ? " is-zero" : "")}>{count}</span>
                    </span>
                    <span className={"sbHiddenBox-caret" + (expanded ? " open" : "")} aria-hidden="true">
                        &#9662;
                    </span>
                </button>

                {expanded && (
                    <div id={DRAWER_ID} className="sbHiddenDrawer">
                        {count === 0 ? (
                            <div className="sbHiddenEmpty">
                                {t("bcPopupHiddenEmpty", "No items hidden on this page.")}
                            </div>
                        ) : (
                            <ul className="sbHiddenList">
                                {items.map((item) => {
                                    const { kindLabel, primaryText, reasonLine } = formatHiddenItemDisplay(item);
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
                                            <div className="sbHiddenItem-reason" title={reasonLine}>
                                                {reasonLine}
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                )}
            </section>
        );
    }
);

export default HiddenItemsBox;
