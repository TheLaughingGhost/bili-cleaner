import Config from "../config";
import {
    assertNever,
    buildBilibiliDynamicUrl,
    CleanerFilterConfig,
    CompiledCleanerPatterns,
    compileAllCleanerPatterns,
    evaluateStatusCard,
    evaluateVideoCard,
    extractCanonicalCoverKey,
    extractDurationFromCandidates,
    extractSpaceUidFromUrl,
    FilterDecision,
    findMatchingPatternWithSource,
    getNextPaidChargingExpiryMs,
    HiddenItemReason,
    HiddenPageItem,
    normalizeBilibiliImageUrl,
    normalizeBilibiliOriginUrl,
    normalizeBilibiliStatusUrl,
    normalizeBilibiliVideoUrl,
    normalizeChargingListMode,
    normalizeComparableTitle,
    normalizeOriginSvgIcon,
    normalizePaidChargingUpList,
    OriginSvgIcon,
    OriginSvgShape,
    parseDurationSeconds,
    shouldHideChargingForUploader,
    truncateHiddenLabel,
} from "./cleanerCore";
import { requestPaidChargingSync } from "../utils/paidChargingSync";
import { translate as translateMessage } from "../utils/i18n";
import { fetchCreatorTypesByIds } from "../requests/creatorTypes";
import {
    CreatorTypeMark,
    EffectiveCreatorTypeMark,
    evaluateCreatorTypesForUploader,
    getCreatorTypeMeta,
    hasAnyCreatorTypeActionEnabled,
    normalizeCreatorUid,
} from "./creatorTypesCore";

const FILTERED_ATTR = "data-bc-filtered";
const FILTERED_KIND_ATTR = "data-bc-filtered-kind";
const CREATOR_BADGE_CONTAINER_ATTR = "data-bc-creator-badges";
const CREATOR_BADGE_SIG_ATTR = "data-bc-badge-sig";
const CREATOR_BADGE_SCOPE_ATTR = "data-bc-badge-scope";

const ENDING_RELATED_ITEM_SELECTOR = "a.bpx-player-ending-related-item, .bpx-player-ending-related-item";
const ENDING_RELATED_IMG_SELECTOR = ".bpx-player-ending-related-item-img";
const ENDING_RELATED_TITLE_SELECTOR = ".bpx-player-ending-related-item-title";
const PLAYER_NOISE_WRAPPER_SELECTOR =
    ".bpx-player-dm-wrap, .bpx-player-row-dm-wrap, .bpx-player-control-wrap, .bpx-player-progress-wrap, .bpx-player-subtitle-wrap, .bpx-player-ending-related-item-countdown";
const PLAYER_ENDING_CONTEXT_SELECTOR =
    ".bpx-player-ending-related, .bpx-player-ending-related-item, .bpx-player-ending-panel, .bpx-player-ending-wrap";

const OUTER_VIDEO_CARD_SELECTOR =
    "div.upload-video-card, div.items__item, div.video-list__item, div.masterpiece-block__item, div.feed-card, div.col_3.col_xs_1_5.col_md_2.col_xl_1_7.mb_x40, div.video-page-card-small, li.small-item, div.small-item, a.bpx-player-ending-related-item, div.bpx-player-ending-related-item";
const STANDALONE_VIDEO_CARD_SELECTOR = "div.bili-video-card, div.video-card";
const CARD_GRID_CONTAINER_SELECTOR =
    ".video-list, .video-list__content, .video-list-box, .items, .masterpiece-block, .container, .bili-grid, .feed-list, .video-body, .section-wrap__content, .lists-content, .bpx-player-ending-related, main, section";
const KNOWN_CARD_WRAPPER_SELECTOR =
    ".items__item, .video-list__item, .masterpiece-block__item, .feed-card, .bili-feed-card";

const DIRECT_DURATION_SELECTOR = "span.duration, .bili-video-card__stats__duration, span.length, .duration, .duration-time";
const COVER_STAT_SELECTOR = ".bili-cover-card__stat";
const VIDEO_LINK_SELECTOR =
    'a[href*="/video/"], a[href*="/bangumi/play/"], a[href*="/cheese/play/"], a[href*="bvid="]';
const VIEW_STAT_SELECTOR =
    ".bili-video-card__stats--item, .bili-cover-card__stat, .bili-dyn-card-video__stat__item, .video-page-card-small .playinfo, .playinfo";
const PUBLISH_DATE_SELECTOR =
    ".bili-video-card__info--date, .bili-video-card__subtitle, .bili-dyn-time, span.time, .pubdate";
const TITLE_SELECTOR =
    ".bili-video-card__title, .bili-video-card__info--tit, .bili-dyn-card-video__title, .bpx-player-ending-related-item-title, p.title, a.title, .title";
const TAG_SELECTOR = ".bili-cover-card__tag, .bili-video-card__info--icon-text, .charge-tag";
const CHARGING_CARD_SELECTOR =
    '.charge-tag, .sic-BDC-battery_charge_simple_fill, [class*="battery_charge"], [class*="charge-tag"], .upower-tag, .charging-tag';
const CHARGING_FILTER_ICON_SELECTOR =
    '.sic-BDC-battery_charge_simple_fill, [class*="battery_charge"], [class*="upower"], [class*="charge-tag"]';
// ASCII-escaped Unicode matchers for Bilibili charge-only ("powered-only") labels (keeps source code 0-CJK).
const CHARGING_CARD_TEXT_RE =
    /\u5145\u7535\u4e13\u5c5e|\u5145\u96fb\u5c08\u5c6c|\u5145\u7535\u4e13\u4eab|\u5145\u96fb\u5c08\u4eab|\u5145\u7535\u62a2\u5148|\u5145\u96fb\u6436\u5148|power-up\s+exclusive/i;
const CHARGING_FILTER_TEXT_RE = /\u5145\u7535|\u5145\u96fb|upower|charging/i;
// Compact numeric view counts such as "12.5w" (10k unit), "856", "3.2K"
const VIEW_COUNT_TEXT_RE = /^\d[\d.,]*\s*(?:[\u4e07\u842c\u4ebf\u5104kKmM]\+?)?(?:\u64ad\u653e|\u6b21)?$/;

const STATUS_ITEM_SELECTOR = "div.bili-dyn-list__item";
const STATUS_INNER_SELECTOR = ".bili-dyn-item";
const STATUS_AUTHOR_NAME_SELECTOR =
    ".bili-dyn-item__header .bili-dyn-title__text, .bili-dyn-item__header .bili-dyn-title";
const STATUS_AUTHOR_LINK_SELECTOR =
    '.bili-dyn-item__avatar a[href*="space.bilibili.com/"], .bili-dyn-item__header a[href*="space.bilibili.com/"]';
const STATUS_REPOST_SELECTOR = ".bili-dyn-content__orig.reference, .bili-dyn-content__orig__author, .dyn-orig-author";
const STATUS_ORIG_AUTHOR_NAME_SELECTOR =
    ".dyn-orig-author__name, .bili-dyn-content__orig__author .bili-dyn-title__text";
const STATUS_ORIG_AUTHOR_LINK_SELECTOR =
    '.bili-dyn-content__orig__author a[href*="space.bilibili.com/"], .dyn-orig-author a[href*="space.bilibili.com/"]';
const STATUS_CHARGING_SELECTOR =
    '.dyn-blocked-mask, .bili-dyn-card-blocked, .bili-dyn-upower-common, .bili-dyn-upower-lottery, .bili-dyn-upower-lottery__card, [class*="bili-dyn-upower"], a.bili-dyn-card-common[href*="/upower/"], .bili-dyn-card-common a[href*="/upower/"]';
const STATUS_CHARGING_BADGE_SELECTOR =
    ".bili-dyn-card-video__badge, .bili-dyn-card-archive__badge, .bili-cover-card__tag, .bili-video-card__info--icon-text, .charge-tag, .bili-dyn-item__tag, .bili-dyn-tag, .bili-dyn-tag__text";
const STATUS_VIDEO_BADGE_SELECTOR = ".bili-dyn-card-video__badge, .bili-dyn-card-archive__badge";
const STATUS_SUMMARY_SELECTOR =
    ".bili-dyn-card-video__title, .bili-dyn-upower-common__title, .dyn-card-opus__title, .bili-rich-text__content, .dyn-card-opus__summary, .dyn-blocked-mask";
const STATUS_CHARGING_BADGE_TEXT_RE =
    /\u5145\u7535\u4e13\u5c5e|\u5145\u96fb\u5c08\u5c6c|\u5145\u7535\u4e13\u4eab|\u5145\u96fb\u5c08\u4eab|\u5145\u7535\u62a2\u5148|\u5145\u96fb\u6436\u5148|\u5145\u7535\u52a8\u6001|\u5145\u96fb\u52d5\u614b/i;
const STATUS_EARLY_ACCESS_TEXT_RE = /^(?:\u62a2\u5148\u770b|\u6436\u5148\u770b)$/;
const STATUS_USERID_ATTR = "data-bc-userid";
const STATUS_ORIG_USERID_ATTR = "data-bc-orig-userid";
const STATUS_CHARGING_ATTR = "data-bc-dyn-charging";
const STATUS_DYN_ID_ATTR = "data-bc-dyn-id";
const STATUS_DYN_URL_ATTR = "data-bc-dyn-url";
const LEGACY_USERID_ATTR = "bilisponsor-userid";

const UPLOADER_SELECTOR =
    "span.bili-video-card__info--author, .bili-video-card__author, .bili-video-card__info--owner, .upname .name, .upname a, span.name, .up-name, .author";
const UPLOADER_LINK_SELECTOR = 'a[href*="space.bilibili.com/"]';
const SPACE_OWNER_SELECTOR = ".upinfo-detail__top .nickname, .upinfo-detail .nickname, .upinfo__main .nickname, #h-name";
const SEARCH_INPUT_SELECTOR =
    "#nav-searchform input, #nav_searchform input, .bili-header input.nav-search-input, .bili-header__bar input.nav-search-input, .center-search-container input.nav-search-input, .center-search__bar input.nav-search-input, .nav-search-content input.nav-search-input, .search-input-wrap input.search-input-el, .search-header input.search-input-el";
const EXCLUDED_SPACE_SEARCH_SELECTOR = ".space-navbar, .nav-bar-search, .space-search";
const SEARCH_PANEL_SELECTOR = ".search-panel, .nav-search-panel, .search-panel-popover, .search-pannel";
const SEARCH_KEPT_SECTION_SELECTOR = ".history, .suggestions, .search-history, .search-suggestions";
const SEARCH_KEPT_ITEM_SELECTOR = ".history-item, .suggest-item, .suggest_item, .suggestion-item, .suggestions > *";
const SEARCH_KEPT_CONTENT_SELECTOR =
    ".history, .history-item, .suggestions, .suggest-item, .suggest_item, .suggestion-item";
const SEARCH_TRENDING_SELECTOR =
    '.trending, .trendings-single, .trendings-double, .trendings-col, .trending-wrap, .trending-header, .trending-item, .hot-search, [class*="trending"], [class*="hot-search"], [class*="hotSearch"]';
const SEARCH_TRENDING_HEADING_SELECTOR = ".header, .title, h1, h2, h3, h4, span, div";
// ASCII-escaped Unicode matcher for Bilibili hot-search section headers (keeps source code 0-CJK).
const SEARCH_TRENDING_TEXT_RE = /\u70ed\u641c|\u71b1\u641c|trending/i;
const SEARCH_HOST_WRAPPER_SELECTOR =
    ".center-search__bar, .center-search-container, .search-input-wrap, .search-header, .search-bar-ctnr";
const SEARCH_MUTATION_CONTEXT_SELECTOR =
    "#nav-searchform, #nav_searchform, .bili-header, .center-search-container, .center-search__bar, .nav-search-content, .nav-search-input, .search-panel, .nav-search-panel, .search-panel-popover, .search-pannel, .trending, .trendings-single, .trendings-double, .suggestions, .suggest-item, .history, .history-item, .search-input-wrap, .search-header";
const SAVED_TITLE_ATTR = "data-bc-saved-title";
const SAVED_PLACEHOLDER_ATTR = "data-bc-saved-placeholder";
const PLACEHOLDER_HIDDEN_ATTR = "data-bc-placeholder-hidden";
const EMPTY_PANEL_ATTR = "data-bc-empty-panel";
const SAVED_INLINE_DISPLAY_ATTR = "data-bc-saved-display";
const SHADOW_STYLE_ATTR = "data-bc-shadow-style";
const SPONSOR_HIDDEN_ATTR = "data-bc-sponsor-hidden";
const SPONSOR_CATEGORY_ATTR = "data-bc-sponsor-category";
const SPONSOR_MATCHES_ATTR = "data-bc-sponsor-matches";

const CSS_FLAG_MAP: ReadonlyArray<readonly [keyof typeof Config.config, string]> = [
    ["cleanerHideNavApp", "data-bc-hide-nav-app"],
    ["cleanerHideNavMatch", "data-bc-hide-nav-match"],
    ["cleanerHideNavShow", "data-bc-hide-nav-show"],
    ["cleanerHideNavGame", "data-bc-hide-nav-game"],
    ["cleanerHideNavLocation", "data-bc-hide-nav-location"],
    ["cleanerHideSearchPlaceholder", "data-bc-hide-search-placeholder"],
    ["cleanerHideSearchTrending", "data-bc-hide-search-trending"],
    ["cleanerHideFeedAd", "data-bc-hide-feed-ad"],
    ["cleanerHideFeedCheese", "data-bc-hide-feed-cheese"],
    ["cleanerHideFeedAdCreative", "data-bc-hide-feed-ad-creative"],
    ["cleanerHideVideoAdSmall", "data-bc-hide-video-ad-small"],
    ["cleanerHideVideoGameSmall", "data-bc-hide-video-game-small"],
    ["cleanerHideVideoResourceList", "data-bc-hide-video-resource-list"],
    ["cleanerHideVideoCopyright", "data-bc-hide-video-copyright"],
    ["cleanerHideVideoVipEntry", "data-bc-hide-video-vip-entry"],
    ["cleanerHideVideoNote", "data-bc-hide-video-note"],
    ["cleanerHideVideoPortButton", "data-bc-hide-video-port-button"],
    ["cleanerDynamicCompactWidth", "data-bc-dynamic-compact-width"],
    ["cleanerDynamicHideTrending", "data-bc-dynamic-hide-trending"],
    ["cleanerSpaceExpandMoreFilter", "data-bc-space-expand-more"],
];

const UI_CSS_HIDE_COUNT_RULES: ReadonlyArray<readonly [keyof typeof Config.config, string, HiddenItemReason]> = [
    ["cleanerHideNavApp", '.v-popover-wrap:has([href="//app.bilibili.com/"]), .v-popover-wrap:has([href="//app.bilibili.com"])', "ui-nav-app"],
    ["cleanerHideNavMatch", '.v-popover-wrap:has([href="//www.bilibili.com/match/home/"])', "ui-nav-match"],
    [
        "cleanerHideNavShow",
        '.v-popover-wrap:has([href="//show.bilibili.com/platform/home.html?msource=pc_web"])',
        "ui-nav-show",
    ],
    ["cleanerHideNavGame", '.v-popover-wrap:has([href="//game.bilibili.com/platform"])', "ui-nav-game"],
    ["cleanerHideNavLocation", ".v-popover-wrap:has(.loc-entry)", "ui-nav-location"],
    [
        "cleanerHideFeedAd",
        "div.col_3.col_xs_1_5.col_md_2.col_xl_1_7.mb_x40:has(.bili-video-card__info--ad)",
        "ui-feed-ad",
    ],
    [
        "cleanerHideFeedCheese",
        "div.col_3.col_xs_1_5.col_md_2.col_xl_1_7.mb_x40:has(.bili-video-card__info--cheese)",
        "ui-feed-cheese",
    ],
    [
        "cleanerHideFeedAdCreative",
        "div.col_3.col_xs_1_5.col_md_2.col_xl_1_7.mb_x40:has(.bili-video-card__info--ad-creative)",
        "ui-feed-ad-creative",
    ],
    [
        "cleanerHideVideoAdSmall",
        "div.video-card-ad-small, div.video-page-special-card-small, div.video-page-operator-card-small",
        "ui-video-ad-small",
    ],
    ["cleanerHideVideoGameSmall", "div.video-page-game-card-small", "ui-video-game-small"],
    ["cleanerHideVideoResourceList", "div.video-resource-list", "ui-video-resource-list"],
    ["cleanerHideVideoCopyright", "div.copyright.item", "ui-video-copyright"],
    ["cleanerHideVideoVipEntry", "div.vip-entry", "ui-video-vip-entry"],
    ["cleanerHideVideoNote", "div.video-note", "ui-video-note"],
    ["cleanerHideVideoPortButton", "#bsbPortButton", "ui-video-port-button"],
    [
        "cleanerDynamicHideTrending",
        "div.bili-dyn-home--member > aside section:has(.bili-dyn-search-trendings), .bili-dyn-search-trendings",
        "ui-dynamic-trending",
    ],
];

const CLEANER_CONFIG_KEYS = new Set<string>([
    "enableUiCleaner",
    "enableContentCleaner",
    "disableSkipping",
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
    "enableCreatorCleaner",
    "cleanerHideChargingVideos",
    "cleanerChargingListMode",
    "cleanerChargingUpList",
    "cleanerChargingPaidAutoAllow",
    "cleanerEnableCreatorTypes",
    "cleanerCreatorTypeActions",
    "cleanerCreatorTypeMinVotes",
    "cleanerCreatorTypeLocalMarks",
    "cleanerCreatorTypeAllowList",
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
]);

type HiddenItemMeta = Omit<HiddenPageItem, "id">;

let compiledPatterns: CompiledCleanerPatterns = compileAllCleanerPatterns({});
let processedStatusFingerprints = new WeakMap<Element, string>();
let processedVideoFingerprints = new WeakMap<Element, string>();
let processedCommentFingerprints = new WeakMap<Element, string>();
const filteredElementMeta = new WeakMap<Element, HiddenItemMeta>();
const cardHideTargets = new WeakMap<Element, Element>();
const elementStableIds = new WeakMap<Element, number>();
let nextElementStableId = 1;
const observedShadowRoots = new WeakSet<ShadowRoot>();

function getElementStableId(el: Element): number {
    let id = elementStableIds.get(el);
    if (id === undefined) {
        id = nextElementStableId++;
        elementStableIds.set(el, id);
    }
    return id;
}

let rootObserver: MutationObserver | null = null;
let fallbackInterval: number | null = null;
let scheduledTimer: number | null = null;
let frameStepperBound = false;
let lastReportedHiddenSignature: string | null = null;

const CREATOR_TYPE_CONTENT_TTL_MS = 10 * 60 * 1000;
const CREATOR_TYPE_BATCH_LIMIT = 40;
const creatorTypesByUid = new Map<string, CreatorTypeMark[]>();
const creatorTypesFetchedAt = new Map<string, number>();
const pendingCreatorTypeUids = new Set<string>();
let creatorTypeFetchTimer: number | null = null;
let creatorTypeFetchInFlight = false;
let creatorTypesRevision = 0;
let creatorTypesMessageBound = false;

function formatCreatorTypeBadgeLabel(mark: EffectiveCreatorTypeMark): string {
    const meta = getCreatorTypeMeta(mark.creatorType);
    const label = translateMessage(meta.labelKey, meta.defaultLabel);
    if (mark.votes > 1) {
        return `${label} +${mark.votes}`;
    }
    return label;
}

function formatCreatorTypeDetail(
    upName: string | null,
    upId: string | null,
    mark: EffectiveCreatorTypeMark
): string {
    const meta = getCreatorTypeMeta(mark.creatorType);
    const typeLabel = translateMessage(meta.labelKey, meta.defaultLabel);
    const creatorLabel = formatChargingDetail(upName, upId);
    if (creatorLabel) {
        return `${creatorLabel} \u00b7 ${typeLabel}`;
    }
    return typeLabel;
}

function enqueueCreatorTypesLookup(rawUid: string | null | undefined): void {
    const cfg = Config.config;
    if (!cfg || !hasAnyCreatorTypeActionEnabled(cfg)) {
        return;
    }
    const uid = normalizeCreatorUid(rawUid);
    if (!uid) {
        return;
    }
    const fetchedAt = creatorTypesFetchedAt.get(uid);
    if (fetchedAt !== undefined && Date.now() - fetchedAt < CREATOR_TYPE_CONTENT_TTL_MS) {
        return;
    }
    pendingCreatorTypeUids.add(uid);
    if (creatorTypeFetchTimer !== null || creatorTypeFetchInFlight) {
        return;
    }
    if (typeof window === "undefined") {
        return;
    }
    creatorTypeFetchTimer = window.setTimeout(() => {
        creatorTypeFetchTimer = null;
        void flushPendingCreatorTypesLookup();
    }, 90);
}

async function flushPendingCreatorTypesLookup(): Promise<void> {
    if (creatorTypeFetchInFlight || pendingCreatorTypeUids.size === 0) {
        return;
    }
    const cfg = Config.config;
    if (!cfg || !hasAnyCreatorTypeActionEnabled(cfg)) {
        pendingCreatorTypeUids.clear();
        return;
    }

    const batch: string[] = [];
    for (const uid of pendingCreatorTypeUids) {
        batch.push(uid);
        pendingCreatorTypeUids.delete(uid);
        if (batch.length >= CREATOR_TYPE_BATCH_LIMIT) {
            break;
        }
    }
    if (batch.length === 0) {
        return;
    }

    creatorTypeFetchInFlight = true;
    try {
        const fetched = await fetchCreatorTypesByIds(batch, false);
        const now = Date.now();
        let changed = false;
        for (let i = 0; i < batch.length; i++) {
            const uid = batch[i];
            const nextMarks = Array.isArray(fetched[uid]) ? fetched[uid] : [];
            const prevMarks = creatorTypesByUid.get(uid);
            creatorTypesFetchedAt.set(uid, now);
            creatorTypesByUid.set(uid, nextMarks);
            if (!prevMarks || prevMarks.length !== nextMarks.length || nextMarks.length > 0) {
                changed = true;
            }
        }
        if (changed) {
            creatorTypesRevision++;
            scheduleCleanerPass();
        }
    } finally {
        creatorTypeFetchInFlight = false;
        if (pendingCreatorTypeUids.size > 0 && typeof window !== "undefined") {
            creatorTypeFetchTimer = window.setTimeout(() => {
                creatorTypeFetchTimer = null;
                void flushPendingCreatorTypesLookup();
            }, 60);
        }
    }
}

function clearCreatorTypeBadgesInScope(root: ParentNode, scope: string): void {
    const existing = root.querySelectorAll(`[${CREATOR_BADGE_CONTAINER_ATTR}="on"][${CREATOR_BADGE_SCOPE_ATTR}="${scope}"]`);
    for (let i = 0; i < existing.length; i++) {
        existing[i].remove();
    }
}

function clearAllCreatorTypeBadges(): void {
    if (typeof document === "undefined") {
        return;
    }
    const existing = document.querySelectorAll(`[${CREATOR_BADGE_CONTAINER_ATTR}="on"]`);
    for (let i = 0; i < existing.length; i++) {
        existing[i].remove();
    }
}

function syncCreatorTypeBadgesOnHost(
    anchorEl: Element | null,
    scope: string,
    marks: readonly EffectiveCreatorTypeMark[],
    isHeader = false
): void {
    if (!anchorEl || !anchorEl.parentElement) {
        return;
    }
    const existingSibling = anchorEl.nextElementSibling;
    const existing =
        existingSibling &&
        existingSibling.getAttribute(CREATOR_BADGE_CONTAINER_ATTR) === "on" &&
        existingSibling.getAttribute(CREATOR_BADGE_SCOPE_ATTR) === scope
            ? existingSibling
            : null;

    if (marks.length === 0) {
        if (existing) {
            existing.remove();
        }
        return;
    }

    const sigParts: string[] = [];
    for (let i = 0; i < marks.length; i++) {
        const m = marks[i];
        sigParts.push(`${m.creatorType}:${m.votes}:${formatCreatorTypeBadgeLabel(m)}`);
    }
    const sig = sigParts.join("|");
    if (existing && existing.getAttribute(CREATOR_BADGE_SIG_ATTR) === sig) {
        return;
    }

    const container = existing ?? document.createElement("span");
    container.className = isHeader ? "bc-creator-type-badges bc-creator-type-badges--header" : "bc-creator-type-badges";
    container.setAttribute(CREATOR_BADGE_CONTAINER_ATTR, "on");
    container.setAttribute(CREATOR_BADGE_SCOPE_ATTR, scope);
    container.setAttribute(CREATOR_BADGE_SIG_ATTR, sig);

    while (container.firstChild) {
        container.removeChild(container.firstChild);
    }

    const maxPills = isHeader ? 5 : 3;
    const count = Math.min(marks.length, maxPills);
    for (let i = 0; i < count; i++) {
        const mark = marks[i];
        const meta = getCreatorTypeMeta(mark.creatorType);
        const displayText = formatCreatorTypeBadgeLabel(mark);
        const titleText = `${translateMessage(meta.labelKey, meta.defaultLabel)} (${mark.votes >= 0 ? `+${mark.votes}` : String(mark.votes)})`;
        const pill = document.createElement("span");
        pill.className = "bc-creator-type-pill";
        pill.setAttribute("data-bc-creator-type", mark.creatorType);
        pill.setAttribute("data-bc-ct-text", displayText);
        pill.setAttribute("aria-label", titleText);
        pill.setAttribute("title", titleText);
        pill.style.setProperty("--bc-ct-color", meta.color);
        container.appendChild(pill);
    }

    if (!existing) {
        anchorEl.insertAdjacentElement("afterend", container);
    }
}

function isCreatorBadgeMutationRecord(record: MutationRecord): boolean {
    const target = record.target;
    const targetEl = target instanceof Element ? target : target.parentElement;
    if (targetEl?.closest(`[${CREATOR_BADGE_CONTAINER_ATTR}="on"]`)) {
        return true;
    }
    if (record.type === "childList") {
        const total = record.addedNodes.length + record.removedNodes.length;
        if (total === 0) {
            return false;
        }
        for (let i = 0; i < record.addedNodes.length; i++) {
            const node = record.addedNodes[i];
            if (!(node instanceof Element) || node.getAttribute(CREATOR_BADGE_CONTAINER_ATTR) !== "on") {
                return false;
            }
        }
        for (let i = 0; i < record.removedNodes.length; i++) {
            const node = record.removedNodes[i];
            if (!(node instanceof Element) || node.getAttribute(CREATOR_BADGE_CONTAINER_ATTR) !== "on") {
                return false;
            }
        }
        return true;
    }
    return false;
}

function syncSpaceAndWatchHeaderCreatorBadges(): void {
    const cfg = Config.config;
    if (!cfg || !hasAnyCreatorTypeActionEnabled(cfg)) {
        clearCreatorTypeBadgesInScope(document, "page-header");
        return;
    }

    const spaceOwner = getSpaceOwnerInfo();
    if (spaceOwner.isSpacePage && spaceOwner.id) {
        enqueueCreatorTypesLookup(spaceOwner.id);
        const evalResult = evaluateCreatorTypesForUploader(
            spaceOwner.id,
            creatorTypesByUid.get(spaceOwner.id),
            cfg
        );
        const headerMarks: EffectiveCreatorTypeMark[] = [];
        const seenTypes = new Set<string>();
        if (evalResult.hideMark) {
            seenTypes.add(evalResult.hideMark.creatorType);
            headerMarks.push(evalResult.hideMark);
        }
        for (let i = 0; i < evalResult.badgeMarks.length; i++) {
            const mark = evalResult.badgeMarks[i];
            if (!seenTypes.has(mark.creatorType)) {
                seenTypes.add(mark.creatorType);
                headerMarks.push(mark);
            }
        }
        const ownerEl = document.querySelector(SPACE_OWNER_SELECTOR);
        syncCreatorTypeBadgesOnHost(ownerEl, "page-header", headerMarks, true);
        return;
    }

    // Watch page uploader header
    const upLink = document.querySelector<HTMLAnchorElement>(
        '.up-info-container a.up-name[href*="space.bilibili.com/"], .up-info__detail a.up-name[href*="space.bilibili.com/"]'
    );
    if (upLink) {
        const uid = extractSpaceUidFromUrl(upLink.getAttribute("href"));
        if (uid) {
            enqueueCreatorTypesLookup(uid);
            const evalResult = evaluateCreatorTypesForUploader(uid, creatorTypesByUid.get(uid), cfg);
            const headerMarks: EffectiveCreatorTypeMark[] = [];
            const seenTypes = new Set<string>();
            if (evalResult.hideMark) {
                seenTypes.add(evalResult.hideMark.creatorType);
                headerMarks.push(evalResult.hideMark);
            }
            for (let i = 0; i < evalResult.badgeMarks.length; i++) {
                const mark = evalResult.badgeMarks[i];
                if (!seenTypes.has(mark.creatorType)) {
                    seenTypes.add(mark.creatorType);
                    headerMarks.push(mark);
                }
            }
            syncCreatorTypeBadgesOnHost(upLink, "page-header", headerMarks, true);
            return;
        }
    }

    clearCreatorTypeBadgesInScope(document, "page-header");
}

function setupCreatorTypesMessageListener(): void {
    if (creatorTypesMessageBound || typeof chrome === "undefined" || !chrome.runtime?.onMessage) {
        return;
    }
    creatorTypesMessageBound = true;
    chrome.runtime.onMessage.addListener((request: unknown) => {
        if (!request || typeof request !== "object") {
            return;
        }
        const msg = "message" in request ? request.message : undefined;
        if (msg !== "creatorTypesUpdated") {
            return;
        }
        const creatorId =
            "creatorId" in request ? normalizeCreatorUid(request.creatorId) : "";
        if (creatorId) {
            creatorTypesFetchedAt.delete(creatorId);
            void fetchCreatorTypesByIds([creatorId], true).then((fetched) => {
                creatorTypesByUid.set(creatorId, Array.isArray(fetched[creatorId]) ? fetched[creatorId] : []);
                creatorTypesFetchedAt.set(creatorId, Date.now());
                creatorTypesRevision++;
                applyUiCleanerState(true);
            });
        } else {
            creatorTypesFetchedAt.clear();
            creatorTypesRevision++;
            applyUiCleanerState(true);
        }
    });
}

interface FrameCallbackVideo {
    currentTime: number;
    pause: () => void;
    requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
    cancelVideoFrameCallback?: (handle: number) => void;
}

function isFrameCallbackVideo(node: unknown): node is FrameCallbackVideo {
    return (
        typeof node === "object" &&
        node !== null &&
        "pause" in node &&
        typeof node.pause === "function" &&
        "currentTime" in node &&
        typeof node.currentTime === "number"
    );
}

let activeSeekToken = 0;
let activeFrameCallbackId: number | null = null;
let activeSeekVideo: FrameCallbackVideo | null = null;

function debugLog(message: string, details: Record<string, unknown>): void {
    if (Config.config?.cleanerDebugLog) {
        console.log(`[Bili-Cleaner] ${message}`, details);
    }
}

function resetMemoizedNodes(): void {
    processedStatusFingerprints = new WeakMap<Element, string>();
    processedVideoFingerprints = new WeakMap<Element, string>();
    processedCommentFingerprints = new WeakMap<Element, string>();
}

type FilteredKind = "video" | "status" | "comment" | "selector" | "ui-trending";

const HEADER_SHADOW_HOST_SELECTOR = "header, #biliMainHeader, #bili-header-container, #app, bili-header";

function ensureSearchShadowStyles(shadowRoot: ShadowRoot): void {
    if (shadowRoot.querySelector(`style[${SHADOW_STYLE_ATTR}="on"]`)) return;
    const style = document.createElement("style");
    style.setAttribute(SHADOW_STYLE_ATTR, "on");
    style.textContent =
        `[${FILTERED_ATTR}="on"] { display: none !important; }\n` +
        `input[${PLACEHOLDER_HIDDEN_ATTR}="on"]::placeholder,\n` +
        `input[${PLACEHOLDER_HIDDEN_ATTR}="on"]::-webkit-input-placeholder,\n` +
        `input[${PLACEHOLDER_HIDDEN_ATTR}="on"]::-moz-placeholder {\n` +
        `  color: transparent !important;\n` +
        `  -webkit-text-fill-color: transparent !important;\n` +
        `  opacity: 0 !important;\n` +
        `}\n`;
    shadowRoot.appendChild(style);
}

function collectSearchRoots(): Array<Document | ShadowRoot> {
    const roots: Array<Document | ShadowRoot> = [document];
    const seen = new Set<Document | ShadowRoot>(roots);

    const inspectElement = (el: Element | null, depth: number): void => {
        if (!el || depth > 2) return;
        const sr = el.shadowRoot;
        if (sr && !seen.has(sr)) {
            seen.add(sr);
            roots.push(sr);
            ensureSearchShadowStyles(sr);
            observeShadowRoot(sr, true);
            const nested = sr.querySelectorAll(HEADER_SHADOW_HOST_SELECTOR);
            for (let i = 0; i < nested.length; i++) {
                inspectElement(nested[i], depth + 1);
            }
        }
    };

    const candidates = document.querySelectorAll(HEADER_SHADOW_HOST_SELECTOR);
    for (let i = 0; i < candidates.length; i++) {
        inspectElement(candidates[i], 0);
    }
    if (document.body) {
        const bodyChildren = document.body.children;
        for (let i = 0; i < bodyChildren.length; i++) {
            inspectElement(bodyChildren[i], 0);
        }
    }
    return roots;
}

function queryAllInSearchRoots(
    selector: string,
    precomputedRoots?: ReadonlyArray<Document | ShadowRoot>
): Element[] {
    const roots = precomputedRoots ?? collectSearchRoots();
    const results: Element[] = [];
    const seen = new Set<Element>();
    for (let r = 0; r < roots.length; r++) {
        const matches = roots[r].querySelectorAll(selector);
        for (let i = 0; i < matches.length; i++) {
            const el = matches[i];
            if (!seen.has(el)) {
                seen.add(el);
                results.push(el);
            }
        }
    }
    return results;
}

function applyInlineHiddenState(el: Element, hidden: boolean): void {
    if (!(el instanceof HTMLElement)) return;
    if (hidden) {
        if (!el.hasAttribute(SAVED_INLINE_DISPLAY_ATTR)) {
            const prevDisplay = el.style.getPropertyValue("display");
            const prevPriority = el.style.getPropertyPriority("display");
            // Never capture an existing "none" (e.g. framework v-show state) so unhiding never clobbers visibility.
            const saved = prevDisplay && prevDisplay !== "none" ? `${prevDisplay}|${prevPriority}` : "";
            el.setAttribute(SAVED_INLINE_DISPLAY_ATTR, saved);
        }
        el.hidden = true;
        el.style.setProperty("display", "none", "important");
    } else {
        el.hidden = false;
        if (el.hasAttribute(SAVED_INLINE_DISPLAY_ATTR)) {
            const saved = el.getAttribute(SAVED_INLINE_DISPLAY_ATTR) ?? "";
            el.removeAttribute(SAVED_INLINE_DISPLAY_ATTR);
            if (saved) {
                const sep = saved.indexOf("|");
                const val = sep >= 0 ? saved.slice(0, sep) : saved;
                const prio = sep >= 0 ? saved.slice(sep + 1) : "";
                if (val && val !== "none") {
                    el.style.setProperty("display", val, prio);
                } else {
                    el.style.removeProperty("display");
                }
            } else {
                el.style.removeProperty("display");
            }
        } else {
            el.style.removeProperty("display");
        }
    }
}

function mapDecisionToHiddenReason(reason: NonNullable<FilterDecision["reason"]>): HiddenItemReason {
    switch (reason) {
        case "charging":
            return "content-charging";
        case "duration":
            return "content-duration";
        case "title":
            return "content-title";
        case "uploader":
            return "content-uploader";
        case "status":
            return "content-status";
        default:
            return assertNever(reason);
    }
}

function formatChargingDetail(upName: string | null, upId: string | null): string | undefined {
    const cleanName = upName?.trim();
    if (cleanName) return cleanName;
    const cleanId = upId?.trim();
    return cleanId ? `UID ${cleanId}` : undefined;
}

function formatClockDuration(seconds: number): string {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hours > 0) {
        return `${hours}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function setElementFiltered(
    el: Element,
    hidden: boolean,
    kind: FilteredKind,
    inlineHide = false,
    meta?: HiddenItemMeta
): void {
    if (hidden) {
        if (el.getAttribute(FILTERED_ATTR) !== "on" || el.getAttribute(FILTERED_KIND_ATTR) !== kind) {
            el.setAttribute(FILTERED_ATTR, "on");
            el.setAttribute(FILTERED_KIND_ATTR, kind);
        }
        if (meta) {
            filteredElementMeta.set(el, meta);
        }
        if (inlineHide) {
            applyInlineHiddenState(el, true);
        }
    } else {
        filteredElementMeta.delete(el);
        const hasInlineFallback = el.hasAttribute(SAVED_INLINE_DISPLAY_ATTR);
        if (el.hasAttribute(FILTERED_ATTR) || hasInlineFallback) {
            el.removeAttribute(FILTERED_ATTR);
            el.removeAttribute(FILTERED_KIND_ATTR);
            if (inlineHide || hasInlineFallback) {
                applyInlineHiddenState(el, false);
            }
        }
    }
}

function ensureFilteredElementsVisuallyHidden(targets: ReadonlyArray<Element>): void {
    if (targets.length === 0 || typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
        return;
    }
    const stillVisible: Element[] = [];
    for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        if (target.getAttribute(FILTERED_ATTR) === "on" && window.getComputedStyle(target).display !== "none") {
            stillVisible.push(target);
        }
    }
    for (let i = 0; i < stillVisible.length; i++) {
        applyInlineHiddenState(stillVisible[i], true);
    }
}

function clearFilteredKind(kind: FilteredKind): void {
    if (kind === "comment") {
        const containers = document.getElementsByTagName("bili-comments");
        for (let i = 0; i < containers.length; i++) {
            const root = containers[i].shadowRoot;
            if (!root) {
                continue;
            }
            const marked = root.querySelectorAll(`[${FILTERED_ATTR}="on"]`);
            for (let j = 0; j < marked.length; j++) {
                setElementFiltered(marked[j], false, "comment", true);
            }
        }
        return;
    }

    if (kind === "ui-trending") {
        const marked = queryAllInSearchRoots(`[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="ui-trending"]`);
        for (let i = 0; i < marked.length; i++) {
            setElementFiltered(marked[i], false, "ui-trending", false);
        }
        const emptyHosts = queryAllInSearchRoots(`[${EMPTY_PANEL_ATTR}="on"]`);
        for (let i = 0; i < emptyHosts.length; i++) {
            emptyHosts[i].removeAttribute(EMPTY_PANEL_ATTR);
        }
        return;
    }

    const marked = document.querySelectorAll(`[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="${kind}"]`);
    for (let i = 0; i < marked.length; i++) {
        setElementFiltered(marked[i], false, kind, false);
    }
}

function clearAllFilteredElements(): void {
    clearFilteredKind("video");
    clearFilteredKind("status");
    clearFilteredKind("comment");
    clearFilteredKind("selector");
    clearFilteredKind("ui-trending");
    clearAllCreatorTypeBadges();
}

function observeShadowRoot(shadowRoot: ShadowRoot | null, immediateSearch = false): void {
    if (!shadowRoot || observedShadowRoots.has(shadowRoot)) return;
    observedShadowRoots.add(shadowRoot);
    const observer = new MutationObserver(() => {
        if (immediateSearch) {
            syncSearchUi();
        }
        scheduleCleanerPass();
    });
    observer.observe(
        shadowRoot,
        immediateSearch
            ? {
                  childList: true,
                  subtree: true,
                  attributes: true,
                  attributeFilter: ["title", "placeholder", "class", "style"],
              }
            : { childList: true, subtree: true }
    );
}

function removeComments(): void {
    if (Config.config?.enableContentCleaner === false || Config.config?.cleanerFilterComments === false) {
        clearFilteredKind("comment");
        return;
    }
    const containers = document.getElementsByTagName("bili-comments");
    for (let i = 0; i < containers.length; i++) {
        const containerRoot = containers[i].shadowRoot;
        if (!containerRoot) continue;
        observeShadowRoot(containerRoot);

        const threads = containerRoot.querySelectorAll("bili-comment-thread-renderer");
        for (let t = 0; t < threads.length; t++) {
            const thread = threads[t];
            const threadRoot = thread.shadowRoot;
            if (!threadRoot) continue;
            observeShadowRoot(threadRoot);

            const renderers = threadRoot.querySelectorAll("bili-comment-renderer");
            if (renderers.length === 0) continue;

            const texts: string[] = [];
            for (let r = 0; r < renderers.length; r++) {
                const renderRoot = renderers[r].shadowRoot;
                if (!renderRoot) continue;
                const richTexts = renderRoot.querySelectorAll("bili-rich-text");
                for (let k = 0; k < richTexts.length; k++) {
                    const contentEl = richTexts[k].shadowRoot?.getElementById("contents");
                    const text = contentEl?.textContent?.trim() ?? "";
                    if (text) texts.push(text);
                }
            }

            if (texts.length === 0) continue;
            const fingerprint = texts.join("\0");
            if (processedCommentFingerprints.get(thread) === fingerprint) continue;
            processedCommentFingerprints.set(thread, fingerprint);

            let matched: { pattern: RegExp; ruleSource: "common" | "custom" } | null = null;
            for (let j = 0; j < texts.length; j++) {
                const hit = findMatchingPatternWithSource(texts[j], compiledPatterns.comment, compiledPatterns.common);
                if (hit) {
                    matched = hit;
                    break;
                }
            }

            if (matched) {
                debugLog("filtered comment", {
                    pattern: matched.pattern.source,
                    source: matched.ruleSource,
                    text: texts[0],
                });
                setElementFiltered(thread, true, "comment", true, {
                    kind: "comment",
                    reason: "content-comment",
                    label: truncateHiddenLabel(texts[0], 72),
                    detail: matched.pattern.source,
                    ruleSource: matched.ruleSource,
                    matchField: "comment",
                    rulePattern: matched.pattern.source,
                });
            } else {
                setElementFiltered(thread, false, "comment", true);
            }
        }
    }
}

function readNumericAttr(el: Element | null, attrName: string): string | null {
    const raw = el?.getAttribute(attrName)?.trim() ?? "";
    return /^[1-9]\d*$/.test(raw) ? raw : null;
}

function extractStatusUploaderId(status: Element, spaceOwnerId: string | null): string | null {
    const inner = status.querySelector(STATUS_INNER_SELECTOR);
    const bcUid = readNumericAttr(inner, STATUS_USERID_ATTR) ?? readNumericAttr(status, STATUS_USERID_ATTR);
    if (bcUid) return bcUid;

    const legacyUid = readNumericAttr(status.querySelector(".bili-dyn-item__avatar"), LEGACY_USERID_ATTR);
    if (legacyUid) return legacyUid;

    const linkEl = status.querySelector<HTMLAnchorElement>(STATUS_AUTHOR_LINK_SELECTOR);
    if (linkEl) {
        const uid = extractSpaceUidFromUrl(linkEl.getAttribute("href"));
        if (uid) return uid;
    }

    return spaceOwnerId;
}

function readElementTextExcluding(root: Element, excludeSelector: string): string {
    if (!root.querySelector(excludeSelector)) {
        return root.textContent?.trim() ?? "";
    }
    let out = "";
    const stack: Node[] = Array.from(root.childNodes).reverse();
    while (stack.length > 0) {
        const node = stack.pop();
        if (!node) continue;
        if (node.nodeType === Node.TEXT_NODE) {
            out += node.nodeValue ?? "";
        } else if (node instanceof Element) {
            if (node.matches(excludeSelector)) continue;
            for (let i = node.childNodes.length - 1; i >= 0; i--) {
                stack.push(node.childNodes[i]);
            }
        }
    }
    return out.trim();
}

function extractStatusUploader(status: Element, spaceOwnerName: string | null): string | null {
    const authorEl = status.querySelector(STATUS_AUTHOR_NAME_SELECTOR);
    const name = authorEl
        ? readElementTextExcluding(authorEl, "#dynamicSponsorLabel, #commentSponsorLabel")
        : "";
    if (name) return name;
    return spaceOwnerName;
}

function isStatusRepost(status: Element): boolean {
    return Boolean(status.querySelector(STATUS_REPOST_SELECTOR));
}

function extractStatusOrigUploaderId(status: Element): string | null {
    const inner = status.querySelector(STATUS_INNER_SELECTOR);
    const bcUid = readNumericAttr(inner, STATUS_ORIG_USERID_ATTR) ?? readNumericAttr(status, STATUS_ORIG_USERID_ATTR);
    if (bcUid) return bcUid;

    const legacyUid = readNumericAttr(status.querySelector(".dyn-orig-author__face"), LEGACY_USERID_ATTR);
    if (legacyUid) return legacyUid;

    const linkEl = status.querySelector<HTMLAnchorElement>(STATUS_ORIG_AUTHOR_LINK_SELECTOR);
    if (linkEl) {
        const uid = extractSpaceUidFromUrl(linkEl.getAttribute("href"));
        if (uid) return uid;
    }

    return null;
}

function extractStatusOrigUploader(status: Element): string | null {
    const origAuthorEl = status.querySelector(STATUS_ORIG_AUTHOR_NAME_SELECTOR);
    const raw = origAuthorEl?.textContent?.trim() ?? "";
    const cleaned = raw.replace(/^@+/, "").trim();
    return cleaned || null;
}

function isStatusCharging(status: Element): boolean {
    if (
        status.getAttribute(STATUS_CHARGING_ATTR) === "1" ||
        status.querySelector(STATUS_INNER_SELECTOR)?.getAttribute(STATUS_CHARGING_ATTR) === "1"
    ) {
        return true;
    }
    if (status.querySelector(STATUS_CHARGING_SELECTOR)) return true;
    if (status.querySelector(CHARGING_CARD_SELECTOR)) return true;

    const badges = status.querySelectorAll(STATUS_CHARGING_BADGE_SELECTOR);
    for (let i = 0; i < badges.length; i++) {
        const badge = badges[i];
        const text = badge.textContent?.trim() ?? "";
        if (!text) continue;
        if (STATUS_CHARGING_BADGE_TEXT_RE.test(text)) return true;
        if (badge.matches(STATUS_VIDEO_BADGE_SELECTOR) && STATUS_EARLY_ACCESS_TEXT_RE.test(text)) {
            return true;
        }
    }

    return false;
}

function extractStatusSummaryLabel(
    status: Element,
    upName: string | null,
    origUpName: string | null,
    isRepost: boolean,
    fallbackText: string
): string {
    const summaryEl = status.querySelector(STATUS_SUMMARY_SELECTOR);
    const snippet = truncateHiddenLabel(summaryEl?.textContent, 56);
    const author = upName?.trim() || (isRepost ? origUpName?.trim() : "") || "";
    if (author && snippet) {
        return truncateHiddenLabel(`${author}: ${snippet}`, 72);
    }
    if (snippet) return truncateHiddenLabel(snippet, 72);
    if (author) return truncateHiddenLabel(author, 72);
    return truncateHiddenLabel(fallbackText, 72);
}

function extractStatusDetailUrl(status: Element): string | undefined {
    const inner = status.matches(STATUS_INNER_SELECTOR)
        ? status
        : status.querySelector(STATUS_INNER_SELECTOR);

    const hydratedUrl =
        normalizeBilibiliStatusUrl(inner?.getAttribute(STATUS_DYN_URL_ATTR)) ??
        normalizeBilibiliStatusUrl(status.getAttribute(STATUS_DYN_URL_ATTR));
    if (hydratedUrl) return hydratedUrl;

    const hydratedId =
        buildBilibiliDynamicUrl(inner?.getAttribute(STATUS_DYN_ID_ATTR)) ??
        buildBilibiliDynamicUrl(status.getAttribute(STATUS_DYN_ID_ATTR));
    if (hydratedId) return hydratedId;

    const readDomStatusUrl = (ignoreRepost: boolean): string | undefined => {
        const dataUrlNodes = status.querySelectorAll("[data-url]");
        for (let i = 0; i < dataUrlNodes.length; i++) {
            const node = dataUrlNodes[i];
            if (ignoreRepost && node.closest(".reference")) continue;
            const normalized = normalizeBilibiliStatusUrl(node.getAttribute("data-url"));
            if (normalized) return normalized;
        }
        const anchors = status.querySelectorAll<HTMLAnchorElement>('a[href*="/opus/"], a[href*="t.bilibili.com/"]');
        for (let i = 0; i < anchors.length; i++) {
            const anchor = anchors[i];
            if (ignoreRepost && anchor.closest(".reference")) continue;
            const normalized = normalizeBilibiliStatusUrl(anchor.getAttribute("href"));
            if (normalized) return normalized;
        }
        const idAttrNodes = [status, inner, ...Array.from(status.querySelectorAll("[data-dyn-id], [data-id]"))];
        for (let i = 0; i < idAttrNodes.length; i++) {
            const node = idAttrNodes[i];
            if (!node) continue;
            if (ignoreRepost && node !== status && node !== inner && node.closest(".reference")) continue;
            const rawId = node.getAttribute("data-dyn-id") ?? node.getAttribute("data-id") ?? "";
            if (/^[1-9]\d{9,24}$/.test(rawId.trim())) {
                const url = buildBilibiliDynamicUrl(rawId);
                if (url) return url;
            }
        }
        return undefined;
    };

    return readDomStatusUrl(true) ?? readDomStatusUrl(false) ?? extractCardVideoUrl(status);
}

function isChargingCleanerActive(
    cfg: (Partial<CleanerFilterConfig> & { enableCreatorCleaner?: boolean }) | null | undefined
): boolean {
    if (!cfg) {
        return false;
    }
    return cfg.enableCreatorCleaner !== false && cfg.cleanerHideChargingVideos !== false;
}

function buildEffectiveFilterConfig(
    cfg: Partial<CleanerFilterConfig> & { enableCreatorCleaner?: boolean }
): Partial<CleanerFilterConfig> {
    const contentEnabled = cfg.enableContentCleaner !== false;
    return {
        enableContentCleaner: contentEnabled,
        cleanerHideChargingVideos: isChargingCleanerActive(cfg),
        cleanerChargingListMode: cfg.cleanerChargingListMode,
        cleanerChargingUpList: cfg.cleanerChargingUpList,
        cleanerChargingPaidAutoAllow: cfg.cleanerChargingPaidAutoAllow !== false,
        cleanerChargingPaidUpList: normalizePaidChargingUpList(Config.local?.cleanerChargingPaidUpList),
        cleanerFilterStatuses: contentEnabled && cfg.cleanerFilterStatuses !== false,
        cleanerFilterShortVideos: contentEnabled && cfg.cleanerFilterShortVideos !== false,
        cleanerMinVideoDuration: cfg.cleanerMinVideoDuration,
        cleanerFilterVideoTitles: contentEnabled && cfg.cleanerFilterVideoTitles !== false,
        cleanerFilterUploaders: contentEnabled && cfg.cleanerFilterUploaders !== false,
    };
}

function removeStatuses(): void {
    const cfg = Config.config;
    if (!cfg) {
        clearFilteredKind("status");
        clearCreatorTypeBadgesInScope(document, "status-author");
        clearCreatorTypeBadgesInScope(document, "status-orig");
        return;
    }
    const effectiveCfg = buildEffectiveFilterConfig(cfg);
    const creatorTypesEnabled = hasAnyCreatorTypeActionEnabled(cfg);
    if (!effectiveCfg.cleanerFilterStatuses && !effectiveCfg.cleanerHideChargingVideos && !creatorTypesEnabled) {
        clearFilteredKind("status");
        clearCreatorTypeBadgesInScope(document, "status-author");
        clearCreatorTypeBadgesInScope(document, "status-orig");
        return;
    }

    const spaceOwner = getSpaceOwnerInfo();
    const statuses = document.querySelectorAll(STATUS_ITEM_SELECTOR);
    const hiddenStatusTargets: Element[] = [];
    for (let i = 0; i < statuses.length; i++) {
        const status = statuses[i];
        const text = (status.textContent ?? "").trim();
        const upId = extractStatusUploaderId(status, spaceOwner.id);
        const upName = extractStatusUploader(status, spaceOwner.name);
        const isRepost = isStatusRepost(status);
        const origUpId = isRepost ? extractStatusOrigUploaderId(status) : null;
        const origUpName = isRepost ? extractStatusOrigUploader(status) : null;
        const isCharging = isStatusCharging(status);
        const statusDetailUrl = extractStatusDetailUrl(status);

        if (creatorTypesEnabled) {
            enqueueCreatorTypesLookup(upId);
            if (isRepost && origUpId) {
                enqueueCreatorTypesLookup(origUpId);
            }
        }

        if (!text && !isCharging && !upId && !upName) {
            continue;
        }

        const fingerprint = `${creatorTypesRevision}\0${upId ?? ""}\0${upName ?? ""}\0${isRepost ? "1" : "0"}\0${origUpId ?? ""}\0${origUpName ?? ""}\0${isCharging ? "1" : "0"}\0${statusDetailUrl ?? ""}\0${text}`;
        if (processedStatusFingerprints.get(status) === fingerprint) {
            const shouldBeHidden = filteredElementMeta.has(status);
            const stillHidden =
                !shouldBeHidden ||
                (status.getAttribute(FILTERED_ATTR) === "on" &&
                    (typeof window === "undefined" ||
                        typeof window.getComputedStyle !== "function" ||
                        window.getComputedStyle(status).display === "none"));
            if (stillHidden) {
                continue;
            }
        }
        processedStatusFingerprints.set(status, fingerprint);

        const decision = evaluateStatusCard(
            { text, upId, upName, origUpId, origUpName, isCharging, isRepost },
            compiledPatterns,
            effectiveCfg
        );
        if (decision.shouldRemove) {
            debugLog(`filtered status (${decision.reason})`, {
                detail: decision.detail,
                upId,
                upName,
                isCharging,
            });
            clearCreatorTypeBadgesInScope(status, "status-author");
            clearCreatorTypeBadgesInScope(status, "status-orig");
            const reason = decision.reason ? mapDecisionToHiddenReason(decision.reason) : "content-status";
            const matchedOrigCharging =
                decision.reason === "charging" &&
                (decision.isRepostOrigin === true ||
                    (isRepost && Boolean(decision.detail && (decision.detail === origUpId || decision.detail === origUpName))));
            const creatorName = matchedOrigCharging ? origUpName?.trim() || undefined : upName?.trim() || undefined;
            const creatorId = matchedOrigCharging ? origUpId?.trim() || undefined : upId?.trim() || undefined;
            const detail =
                decision.reason === "charging"
                    ? formatChargingDetail(creatorName ?? null, creatorId ?? null)
                    : decision.detail;
            const statusDurationText = normalizeClockDurationText(extractCardDuration(status));
            const statusViewsText = extractCardViews(status);
            const statusPublishText = extractCardPublishDate(status, creatorName ?? null);
            setElementFiltered(status, true, "status", false, {
                kind: "status",
                reason,
                label: extractStatusSummaryLabel(status, upName, origUpName, isRepost, text),
                url: statusDetailUrl,
                detail,
                ruleSource: decision.ruleSource,
                matchField: decision.matchField,
                rulePattern: decision.reason === "status" ? decision.detail : undefined,
                chargingMode: decision.chargingMode,
                creatorName,
                creatorId,
                isRepostOrigin: matchedOrigCharging || undefined,
                durationText: statusDurationText,
                viewsText: statusViewsText,
                publishText: statusPublishText,
            });
            hiddenStatusTargets.push(status);
            continue;
        }

        if (creatorTypesEnabled) {
            const upEval = upId
                ? evaluateCreatorTypesForUploader(upId, creatorTypesByUid.get(upId), cfg)
                : null;
            const origEval =
                isRepost && origUpId
                    ? evaluateCreatorTypesForUploader(origUpId, creatorTypesByUid.get(origUpId), cfg)
                    : null;

            const hideByOrig = Boolean(!(upEval && upEval.shouldHide) && origEval && origEval.shouldHide);
            const hideMark = upEval?.shouldHide
                ? upEval.hideMark
                : hideByOrig
                  ? origEval?.hideMark ?? null
                  : null;

            if (hideMark) {
                clearCreatorTypeBadgesInScope(status, "status-author");
                clearCreatorTypeBadgesInScope(status, "status-orig");
                const creatorName = hideByOrig ? origUpName?.trim() || undefined : upName?.trim() || undefined;
                const creatorId = hideByOrig ? origUpId?.trim() || undefined : upId?.trim() || undefined;
                const statusDurationText = normalizeClockDurationText(extractCardDuration(status));
                const statusViewsText = extractCardViews(status);
                const statusPublishText = extractCardPublishDate(status, creatorName ?? null);
                setElementFiltered(status, true, "status", false, {
                    kind: "status",
                    reason: "content-creator-type",
                    label: extractStatusSummaryLabel(status, upName, origUpName, isRepost, text),
                    url: statusDetailUrl,
                    detail: formatCreatorTypeDetail(creatorName ?? null, creatorId ?? null, hideMark),
                    creatorName,
                    creatorId,
                    creatorType: hideMark.creatorType,
                    creatorTypeVotes: hideMark.votes,
                    isRepostOrigin: hideByOrig || undefined,
                    durationText: statusDurationText,
                    viewsText: statusViewsText,
                    publishText: statusPublishText,
                });
                hiddenStatusTargets.push(status);
                continue;
            }

            setElementFiltered(status, false, "status");
            const authorAnchor = status.querySelector(STATUS_AUTHOR_NAME_SELECTOR);
            if (authorAnchor) {
                syncCreatorTypeBadgesOnHost(authorAnchor, "status-author", upEval?.badgeMarks ?? []);
            }
            if (isRepost) {
                const origAnchor = status.querySelector(STATUS_ORIG_AUTHOR_NAME_SELECTOR);
                if (origAnchor) {
                    syncCreatorTypeBadgesOnHost(origAnchor, "status-orig", origEval?.badgeMarks ?? []);
                }
            } else {
                clearCreatorTypeBadgesInScope(status, "status-orig");
            }
        } else {
            setElementFiltered(status, false, "status");
            clearCreatorTypeBadgesInScope(status, "status-author");
            clearCreatorTypeBadgesInScope(status, "status-orig");
        }
    }
    ensureFilteredElementsVisuallyHidden(hiddenStatusTargets);
}

function collectVideoCards(): Element[] {
    const seen = new Set<Element>();
    const cards: Element[] = [];

    const outerMatches = document.querySelectorAll(OUTER_VIDEO_CARD_SELECTOR);
    for (let i = 0; i < outerMatches.length; i++) {
        const el = outerMatches[i];
        if (seen.has(el)) continue;
        if (el.parentElement?.closest(OUTER_VIDEO_CARD_SELECTOR)) continue;
        seen.add(el);
        cards.push(el);
    }

    const standaloneMatches = document.querySelectorAll(STANDALONE_VIDEO_CARD_SELECTOR);
    for (let i = 0; i < standaloneMatches.length; i++) {
        const el = standaloneMatches[i];
        if (seen.has(el)) continue;
        if (el.closest(OUTER_VIDEO_CARD_SELECTOR)) continue;
        seen.add(el);
        cards.push(el);
    }

    return cards;
}

function normalizeClockDurationText(durationStr: string | null | undefined): string | undefined {
    const secs = parseDurationSeconds(durationStr);
    if (secs === null) return undefined;
    return formatClockDuration(secs);
}

function extractCardVideoUrl(card: Element): string | undefined {
    if (card instanceof HTMLAnchorElement) {
        const direct = normalizeBilibiliVideoUrl(card.getAttribute("href"));
        if (direct) return direct;
    }

    const links = card.querySelectorAll(VIDEO_LINK_SELECTOR);
    for (let i = 0; i < links.length; i++) {
        const normalized = normalizeBilibiliVideoUrl(links[i].getAttribute("href"));
        if (normalized) return normalized;
    }

    const attrCandidates = [card, ...Array.from(card.querySelectorAll("[data-bvid], [data-bsb-bvid], [data-aid]"))];
    for (let i = 0; i < attrCandidates.length; i++) {
        const node = attrCandidates[i];
        const bvid = node.getAttribute("data-bvid")?.trim() || node.getAttribute("data-bsb-bvid")?.trim();
        if (bvid && /^BV[0-9A-Za-z]{10,12}$/i.test(bvid)) {
            const normalized = normalizeBilibiliVideoUrl(`https://www.bilibili.com/video/${bvid}/`);
            if (normalized) return normalized;
        }
        const aid = node.getAttribute("data-aid")?.trim();
        if (aid && /^\d+$/.test(aid)) {
            const normalized = normalizeBilibiliVideoUrl(`https://www.bilibili.com/video/av${aid}/`);
            if (normalized) return normalized;
        }
    }

    return undefined;
}

function extractCardViews(card: Element): string | undefined {
    const statNodes = card.querySelectorAll(VIEW_STAT_SELECTOR);
    for (let i = 0; i < statNodes.length; i++) {
        const node = statNodes[i];
        if (node.classList.contains("danmaku")) continue;
        const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
        if (!text || text.length > 24) continue;
        if (parseDurationSeconds(text) !== null) continue;
        if (VIEW_COUNT_TEXT_RE.test(text)) {
            return text;
        }
    }
    return undefined;
}

function extractCardPublishDate(card: Element, creatorName: string | null): string | undefined {
    const nodes = card.querySelectorAll(PUBLISH_DATE_SELECTOR);
    const cleanCreator = creatorName?.trim() ?? "";
    for (let i = 0; i < nodes.length; i++) {
        const raw = (nodes[i].textContent ?? "").replace(/\s+/g, " ").trim();
        if (!raw) continue;
        // Strip leading middle-dot separators (e.g. "· 3-15") and dynamic action suffixes ("11h ago · posted video").
        const withoutLead = raw.replace(/^[\u00b7\u2022\-\s]+/, "").trim();
        const firstSegment = withoutLead.split(/\s*[\u00b7\u2022]\s*/)[0]?.trim() ?? "";
        if (!firstSegment || firstSegment.length > 28) continue;
        if (cleanCreator && firstSegment === cleanCreator) continue;
        if (parseDurationSeconds(firstSegment) !== null) continue;
        return firstSegment;
    }
    return undefined;
}

function extractCardDuration(card: Element): string | null {
    const directCandidates: Array<string | null | undefined> = [];
    const directNodes = card.querySelectorAll(DIRECT_DURATION_SELECTOR);
    for (let i = 0; i < directNodes.length; i++) {
        directCandidates.push(directNodes[i].textContent);
    }
    const directMatch = extractDurationFromCandidates(directCandidates);
    if (directMatch) return directMatch;

    const statNodes = card.querySelectorAll(COVER_STAT_SELECTOR);
    if (statNodes.length === 0) return null;
    const statCandidates: Array<string | null | undefined> = [];
    for (let i = 0; i < statNodes.length; i++) {
        statCandidates.push(statNodes[i].textContent);
    }
    return extractDurationFromCandidates(statCandidates);
}

function extractCardTitle(card: Element): string | null {
    const titleEl = card.querySelector(TITLE_SELECTOR);
    if (!titleEl) return null;
    const attrTitle = titleEl.getAttribute("title")?.trim();
    if (attrTitle) return attrTitle;
    const nestedTitle = titleEl.querySelector("a[title]")?.getAttribute("title")?.trim();
    if (nestedTitle) return nestedTitle;
    const text = titleEl.textContent?.trim();
    return text || null;
}

function extractCardTags(card: Element): string | null {
    const tagNodes = card.querySelectorAll(TAG_SELECTOR);
    if (tagNodes.length === 0) return null;
    const tags: string[] = [];
    for (let i = 0; i < tagNodes.length; i++) {
        const text = tagNodes[i].textContent?.trim();
        if (text) tags.push(text);
    }
    return tags.length > 0 ? tags.join(" ") : null;
}

export function getSpaceOwnerInfo(): { id: string | null; name: string | null; isSpacePage: boolean } {
    if (typeof window === "undefined" || window.location?.hostname !== "space.bilibili.com") {
        return { id: null, name: null, isSpacePage: false };
    }
    const id = extractSpaceUidFromUrl(window.location.pathname);
    const ownerEl = document.querySelector(SPACE_OWNER_SELECTOR);
    const name = ownerEl?.textContent?.trim() || null;
    return { id, name, isSpacePage: true };
}

function extractCardUploader(card: Element, spaceOwnerName: string | null): string | null {
    const upEl = card.querySelector(UPLOADER_SELECTOR);
    const cardUp = upEl?.textContent?.trim();
    if (cardUp) return cardUp;
    return spaceOwnerName;
}

function extractCardUploaderId(card: Element, spaceOwnerId: string | null): string | null {
    const linkEl = card.querySelector<HTMLAnchorElement>(UPLOADER_LINK_SELECTOR);
    if (linkEl) {
        const uid = extractSpaceUidFromUrl(linkEl.getAttribute("href"));
        if (uid) return uid;
    }
    return spaceOwnerId;
}

function isCardCharging(card: Element): boolean {
    if (card.querySelector(CHARGING_CARD_SELECTOR)) return true;
    const tags = card.querySelectorAll(TAG_SELECTOR);
    for (let i = 0; i < tags.length; i++) {
        const text = tags[i].textContent?.trim() ?? "";
        if (text && CHARGING_CARD_TEXT_RE.test(text)) return true;
    }
    return false;
}

function isChargingFilterItem(item: Element): boolean {
    if (item.querySelector(CHARGING_FILTER_ICON_SELECTOR)) return true;
    const text = item.textContent?.trim() ?? "";
    return Boolean(text && CHARGING_FILTER_TEXT_RE.test(text));
}

function getCachedDisplay(el: Element, displayCache: Map<Element, string>): string {
    const cached = displayCache.get(el);
    if (cached !== undefined) {
        return cached;
    }
    const display =
        typeof window !== "undefined" && typeof window.getComputedStyle === "function"
            ? window.getComputedStyle(el).display
            : "";
    displayCache.set(el, display);
    return display;
}

function isGridOrFlexContainer(el: Element, displayCache: Map<Element, string>): boolean {
    if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
        return el.matches(CARD_GRID_CONTAINER_SELECTOR);
    }
    const display = getCachedDisplay(el, displayCache);
    return display === "grid" || display === "inline-grid" || display === "flex" || display === "inline-flex";
}

function resolveCardHideTarget(card: Element, displayCache: Map<Element, string>): Element {
    let target = card;
    for (let depth = 0; depth < 3; depth++) {
        const parent = target.parentElement;
        if (!parent) {
            break;
        }
        const tag = parent.tagName;
        if (tag !== "DIV" && tag !== "LI") {
            break;
        }
        if (parent.children.length !== 1) {
            break;
        }
        if (parent.matches(CARD_GRID_CONTAINER_SELECTOR)) {
            break;
        }
        const parentDisplay = getCachedDisplay(parent, displayCache);
        if (parentDisplay === "grid" || parentDisplay === "inline-grid") {
            break;
        }
        const grandParent = parent.parentElement;
        if (!grandParent) {
            break;
        }
        if (parent.matches(KNOWN_CARD_WRAPPER_SELECTOR) || isGridOrFlexContainer(grandParent, displayCache)) {
            target = parent;
            continue;
        }
        break;
    }
    return target;
}

const selectorFallbackClickTimestamps = new WeakMap<Element, number>();
const SELECTOR_CLICK_COOLDOWN_MS = 1000;

function syncSpaceChargingSelector(): void {
    const cfg = Config.config;
    const spaceOwner = getSpaceOwnerInfo();
    if (!cfg || !spaceOwner.isSpacePage) {
        return;
    }
    if (!isChargingCleanerActive(cfg)) {
        clearFilteredKind("selector");
        return;
    }

    const effectiveCfg = buildEffectiveFilterConfig(cfg);
    const hideCharging = shouldHideChargingForUploader(spaceOwner, effectiveCfg);
    const typeFilters = document.querySelectorAll(
        ".video-type-filter, .video-header__bottom .radio-filter:not(.video-order-filter), .space-upload .radio-filter:not(.video-order-filter)"
    );
    for (let i = 0; i < typeFilters.length; i++) {
        const typeFilter = typeFilters[i];
        const items = typeFilter.querySelectorAll<HTMLElement>(".radio-filter__item");
        let firstNonCharging: HTMLElement | null = null;
        let activeChargingItem: HTMLElement | null = null;
        let hidAnyChargingItem = false;

        for (let j = 0; j < items.length; j++) {
            const item = items[j];
            if (isChargingFilterItem(item)) {
                setElementFiltered(
                    item,
                    hideCharging,
                    "selector",
                    false,
                    hideCharging
                        ? {
                              kind: "selector",
                              reason: "content-charging-selector",
                              label: truncateHiddenLabel(item.textContent, 48),
                              detail: formatChargingDetail(spaceOwner.name, spaceOwner.id),
                              chargingMode: normalizeChargingListMode(cfg.cleanerChargingListMode),
                              creatorName: spaceOwner.name?.trim() || undefined,
                              creatorId: spaceOwner.id?.trim() || undefined,
                          }
                        : undefined
                );
                if (hideCharging) {
                    hidAnyChargingItem = true;
                    if (item.classList.contains("radio-filter__item--active")) {
                        activeChargingItem = item;
                    }
                }
            } else {
                setElementFiltered(item, false, "selector");
                if (!firstNonCharging) {
                    firstNonCharging = item;
                }
            }
        }

        if (activeChargingItem && firstNonCharging) {
            const now = Date.now();
            const lastClick = selectorFallbackClickTimestamps.get(firstNonCharging) ?? 0;
            if (now - lastClick >= SELECTOR_CLICK_COOLDOWN_MS) {
                selectorFallbackClickTimestamps.set(firstNonCharging, now);
                firstNonCharging.click();
            }
        }

        const headerBottom = typeFilter.closest(".video-header__bottom");
        const switcher = headerBottom?.querySelector(".video-type-filter-switcher") ?? null;

        if (hidAnyChargingItem) {
            let visibleCount = 0;
            for (let j = 0; j < items.length; j++) {
                if (items[j].getAttribute(FILTERED_ATTR) !== "on") {
                    visibleCount++;
                }
            }
            // Match Bilibili's own rule: hide the extra filter row and its toggle button when <= 1 option remains
            const hideWholeFilterBar = visibleCount <= 1;
            setElementFiltered(typeFilter, hideWholeFilterBar, "selector");
            if (switcher) {
                setElementFiltered(switcher, hideWholeFilterBar, "selector");
            }
        } else {
            setElementFiltered(typeFilter, false, "selector");
            if (switcher) {
                setElementFiltered(switcher, false, "selector");
            }
        }
    }
}

interface PendingVideoMutation {
    card: Element;
    hideTarget: Element;
    hidden: boolean;
    meta?: HiddenItemMeta;
}

interface PendingVideoBadgeUpdate {
    card: Element;
    marks: EffectiveCreatorTypeMark[];
}

interface EndingRelatedFallbackMeta {
    durationStr: string | null;
    tagsText: string | null;
    upId: string | null;
    upName: string | null;
    isCharging: boolean;
    videoUrl?: string;
    viewsText?: string;
    publishText?: string;
}

function extractCardCoverKey(card: Element): string | null {
    const endingImg = card.querySelector(ENDING_RELATED_IMG_SELECTOR);
    if (endingImg) {
        const inlineBg = endingImg instanceof HTMLElement ? endingImg.style.backgroundImage : "";
        const keyFromBg = extractCanonicalCoverKey(inlineBg || endingImg.getAttribute("style"));
        if (keyFromBg) {
            return keyFromBg;
        }
    }

    const img = card.querySelector("img.b-img__inner, img[src], img[data-src]");
    if (img) {
        const keyFromImg =
            extractCanonicalCoverKey(img.getAttribute("src")) ??
            extractCanonicalCoverKey(img.getAttribute("data-src"));
        if (keyFromImg) {
            return keyFromImg;
        }
    }

    const source = card.querySelector("source[srcset]");
    if (source) {
        const keyFromSource = extractCanonicalCoverKey(source.getAttribute("srcset"));
        if (keyFromSource) {
            return keyFromSource;
        }
    }

    return null;
}

function buildEndingRelatedFallbackIndex(
    cards: readonly Element[],
    spaceOwner: { id: string | null; name: string | null }
): { byCover: Map<string, EndingRelatedFallbackMeta>; byTitle: Map<string, EndingRelatedFallbackMeta> } {
    const byCover = new Map<string, EndingRelatedFallbackMeta>();
    const byTitle = new Map<string, EndingRelatedFallbackMeta>();

    for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (card.matches(ENDING_RELATED_ITEM_SELECTOR)) {
            continue;
        }
        const coverKey = extractCardCoverKey(card);
        const rawTitle = extractCardTitle(card);
        const titleKey = normalizeComparableTitle(rawTitle);
        if (!coverKey && !titleKey) {
            continue;
        }
        const upName = extractCardUploader(card, spaceOwner.name);
        const meta: EndingRelatedFallbackMeta = {
            durationStr: extractCardDuration(card),
            tagsText: extractCardTags(card),
            upId: extractCardUploaderId(card, spaceOwner.id),
            upName,
            isCharging: isCardCharging(card),
            videoUrl: extractCardVideoUrl(card),
            viewsText: extractCardViews(card),
            publishText: extractCardPublishDate(card, upName),
        };
        if (coverKey && !byCover.has(coverKey)) {
            byCover.set(coverKey, meta);
        }
        if (titleKey && !byTitle.has(titleKey)) {
            byTitle.set(titleKey, meta);
        }
    }

    return { byCover, byTitle };
}

function removeVideos(): void {
    const cfg = Config.config;
    if (!cfg) {
        clearFilteredKind("video");
        clearCreatorTypeBadgesInScope(document, "video-card");
        return;
    }
    const effectiveCfg = buildEffectiveFilterConfig(cfg);
    const creatorTypesEnabled = hasAnyCreatorTypeActionEnabled(cfg);
    const needDuration = Boolean(effectiveCfg.cleanerFilterShortVideos);
    const needTitleAndTags = Boolean(effectiveCfg.cleanerFilterVideoTitles);
    const needUploader = Boolean(
        effectiveCfg.cleanerFilterUploaders || effectiveCfg.cleanerHideChargingVideos || creatorTypesEnabled
    );
    const needCharging = Boolean(effectiveCfg.cleanerHideChargingVideos);

    if (!needDuration && !needTitleAndTags && !needUploader && !needCharging) {
        clearFilteredKind("video");
        clearCreatorTypeBadgesInScope(document, "video-card");
        return;
    }

    const spaceOwner = getSpaceOwnerInfo();
    const cards = collectVideoCards();
    let hasEndingRelatedItems = false;
    for (let i = 0; i < cards.length; i++) {
        if (cards[i].matches(ENDING_RELATED_ITEM_SELECTOR)) {
            hasEndingRelatedItems = true;
            break;
        }
    }
    const endingFallbackIndex = hasEndingRelatedItems ? buildEndingRelatedFallbackIndex(cards, spaceOwner) : null;
    const displayCache = new Map<Element, string>();
    const pendingMutations: PendingVideoMutation[] = [];
    const pendingBadgeUpdates: PendingVideoBadgeUpdate[] = [];

    // Phase 1: Read DOM metadata & computed styles cleanly before applying writes (avoids layout thrashing).
    for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const isEndingItem = hasEndingRelatedItems && card.matches(ENDING_RELATED_ITEM_SELECTOR);
        const rawTitle = needTitleAndTags || isEndingItem ? extractCardTitle(card) : null;
        let endingMeta: EndingRelatedFallbackMeta | undefined;
        if (isEndingItem && endingFallbackIndex) {
            const coverKey = extractCardCoverKey(card);
            if (coverKey) {
                endingMeta = endingFallbackIndex.byCover.get(coverKey);
            }
            if (!endingMeta && rawTitle) {
                const titleKey = normalizeComparableTitle(rawTitle);
                if (titleKey) {
                    endingMeta = endingFallbackIndex.byTitle.get(titleKey);
                }
            }
        }

        const durationStr = needDuration ? (extractCardDuration(card) ?? endingMeta?.durationStr ?? null) : null;
        const title = needTitleAndTags ? rawTitle : null;
        const tagsText = needTitleAndTags ? (extractCardTags(card) ?? endingMeta?.tagsText ?? null) : null;
        const fallbackSpaceId = isEndingItem ? null : spaceOwner.id;
        const fallbackSpaceName = isEndingItem ? null : spaceOwner.name;
        const upId = needUploader ? (extractCardUploaderId(card, fallbackSpaceId) ?? endingMeta?.upId ?? null) : null;
        const upName = needUploader ? (extractCardUploader(card, fallbackSpaceName) ?? endingMeta?.upName ?? null) : null;
        const isCharging = needCharging ? (isCardCharging(card) || Boolean(endingMeta?.isCharging)) : false;

        if (creatorTypesEnabled && upId) {
            enqueueCreatorTypesLookup(upId);
        }

        if (!durationStr && !title && !tagsText && !upName && !upId && !isCharging) {
            continue;
        }

        const fingerprint = `${creatorTypesRevision}\0${durationStr ?? ""}\0${title ?? ""}\0${tagsText ?? ""}\0${upId ?? ""}\0${upName ?? ""}\0${isCharging ? "1" : "0"}`;
        if (processedVideoFingerprints.get(card) === fingerprint) {
            const existingTarget = cardHideTargets.get(card);
            const stillHidden =
                !existingTarget ||
                (existingTarget.getAttribute(FILTERED_ATTR) === "on" &&
                    (typeof window === "undefined" ||
                        typeof window.getComputedStyle !== "function" ||
                        getCachedDisplay(existingTarget, displayCache) === "none"));
            if (stillHidden) {
                continue;
            }
        }
        processedVideoFingerprints.set(card, fingerprint);

        const decision = evaluateVideoCard(
            { durationStr, title, tagsText, upId, upName, isCharging },
            compiledPatterns,
            effectiveCfg
        );
        if (decision.shouldRemove) {
            const hideTarget = resolveCardHideTarget(card, displayCache);
            cardHideTargets.set(card, hideTarget);
            const resolvedTitle = title ?? rawTitle ?? extractCardTitle(card);
            const resolvedUpName = upName ?? extractCardUploader(card, fallbackSpaceName) ?? endingMeta?.upName ?? null;
            const resolvedUpId = upId ?? extractCardUploaderId(card, fallbackSpaceId) ?? endingMeta?.upId ?? null;
            const resolvedDurationStr = durationStr ?? extractCardDuration(card) ?? endingMeta?.durationStr ?? null;
            const videoUrl = extractCardVideoUrl(card) ?? endingMeta?.videoUrl;

            debugLog(`filtered video (${decision.reason})`, { detail: decision.detail, title: resolvedTitle, tagsText });
            const reason = decision.reason ? mapDecisionToHiddenReason(decision.reason) : "content-title";
            let detail = decision.detail;
            if (decision.reason === "charging") {
                detail = formatChargingDetail(resolvedUpName, resolvedUpId);
            } else if (decision.reason === "uploader") {
                detail =
                    resolvedUpName && decision.detail && resolvedUpName !== decision.detail
                        ? `${resolvedUpName} \u00b7 ${decision.detail}`
                        : resolvedUpName || decision.detail;
            }
            const durationText =
                decision.reason === "duration" && decision.durationSeconds !== undefined
                    ? formatClockDuration(decision.durationSeconds)
                    : normalizeClockDurationText(resolvedDurationStr);
            const minDurationText =
                decision.reason === "duration" && decision.minDurationSeconds !== undefined
                    ? formatClockDuration(decision.minDurationSeconds)
                    : undefined;
            const viewsText = extractCardViews(card) ?? endingMeta?.viewsText;
            const publishText = extractCardPublishDate(card, resolvedUpName) ?? endingMeta?.publishText;
            pendingMutations.push({
                card,
                hideTarget,
                hidden: true,
                meta: {
                    kind: "video",
                    reason,
                    label: truncateHiddenLabel(resolvedTitle || resolvedUpName || tagsText || "", 72),
                    url: videoUrl,
                    detail,
                    ruleSource: decision.ruleSource,
                    matchField: decision.matchField,
                    rulePattern:
                        decision.reason === "title" || decision.reason === "uploader" ? decision.detail : undefined,
                    chargingMode: decision.chargingMode,
                    creatorName: resolvedUpName?.trim() || undefined,
                    creatorId: resolvedUpId?.trim() || undefined,
                    durationText,
                    minDurationText,
                    viewsText,
                    publishText,
                },
            });
            pendingBadgeUpdates.push({ card, marks: [] });
            continue;
        }

        if (creatorTypesEnabled && upId) {
            const ctEval = evaluateCreatorTypesForUploader(upId, creatorTypesByUid.get(upId), cfg);
            if (ctEval.shouldHide && ctEval.hideMark) {
                const hideTarget = resolveCardHideTarget(card, displayCache);
                cardHideTargets.set(card, hideTarget);
                const resolvedTitle = title ?? rawTitle ?? extractCardTitle(card);
                const resolvedUpName = upName ?? extractCardUploader(card, fallbackSpaceName) ?? endingMeta?.upName ?? null;
                const resolvedDurationStr = durationStr ?? extractCardDuration(card) ?? endingMeta?.durationStr ?? null;
                const videoUrl = extractCardVideoUrl(card) ?? endingMeta?.videoUrl;
                const durationText = normalizeClockDurationText(resolvedDurationStr);
                const viewsText = extractCardViews(card) ?? endingMeta?.viewsText;
                const publishText = extractCardPublishDate(card, resolvedUpName) ?? endingMeta?.publishText;

                pendingMutations.push({
                    card,
                    hideTarget,
                    hidden: true,
                    meta: {
                        kind: "video",
                        reason: "content-creator-type",
                        label: truncateHiddenLabel(resolvedTitle || resolvedUpName || "", 72),
                        url: videoUrl,
                        detail: formatCreatorTypeDetail(resolvedUpName, upId, ctEval.hideMark),
                        creatorName: resolvedUpName?.trim() || undefined,
                        creatorId: upId.trim() || undefined,
                        creatorType: ctEval.hideMark.creatorType,
                        creatorTypeVotes: ctEval.hideMark.votes,
                        durationText,
                        viewsText,
                        publishText,
                    },
                });
                pendingBadgeUpdates.push({ card, marks: [] });
                continue;
            }

            const previousTarget = cardHideTargets.get(card);
            if (previousTarget || card.hasAttribute(FILTERED_ATTR) || card.hasAttribute(SAVED_INLINE_DISPLAY_ATTR)) {
                cardHideTargets.delete(card);
                pendingMutations.push({
                    card,
                    hideTarget: previousTarget ?? card,
                    hidden: false,
                });
            }
            // Only attach per-card inline badges when the card itself shows an uploader element (or ending-related title).
            pendingBadgeUpdates.push({ card, marks: ctEval.badgeMarks });
            continue;
        }

        const previousTarget = cardHideTargets.get(card);
        if (previousTarget || card.hasAttribute(FILTERED_ATTR) || card.hasAttribute(SAVED_INLINE_DISPLAY_ATTR)) {
            cardHideTargets.delete(card);
            pendingMutations.push({
                card,
                hideTarget: previousTarget ?? card,
                hidden: false,
            });
        }
        pendingBadgeUpdates.push({ card, marks: [] });
    }

    // Phase 2: Commit DOM attribute writes and inline badge pills in one contiguous batch.
    const hiddenTargetsToVerify: Element[] = [];
    for (let i = 0; i < pendingMutations.length; i++) {
        const mutation = pendingMutations[i];
        if (mutation.hidden) {
            setElementFiltered(mutation.hideTarget, true, "video", false, mutation.meta);
            hiddenTargetsToVerify.push(mutation.hideTarget);
            if (mutation.hideTarget !== mutation.card) {
                setElementFiltered(mutation.card, false, "video");
            }
        } else {
            setElementFiltered(mutation.hideTarget, false, "video");
            if (mutation.hideTarget !== mutation.card) {
                setElementFiltered(mutation.card, false, "video");
            }
        }
    }

    for (let i = 0; i < pendingBadgeUpdates.length; i++) {
        const update = pendingBadgeUpdates[i];
        if (update.marks.length === 0) {
            clearCreatorTypeBadgesInScope(update.card, "video-card");
        } else {
            const upAnchor =
                update.card.querySelector(UPLOADER_SELECTOR) ??
                update.card.querySelector(UPLOADER_LINK_SELECTOR) ??
                (update.card.matches(ENDING_RELATED_ITEM_SELECTOR)
                    ? update.card.querySelector(ENDING_RELATED_TITLE_SELECTOR)
                    : null);
            if (upAnchor) {
                syncCreatorTypeBadgesOnHost(upAnchor, "video-card", update.marks);
            } else {
                clearCreatorTypeBadgesInScope(update.card, "video-card");
            }
        }
    }

    // Phase 3: Apply inline !important display fallback only if page CSS overrode [data-bc-filtered="on"].
    ensureFilteredElementsVisuallyHidden(hiddenTargetsToVerify);
}

function isExcludedSpaceInnerSearch(el: Element): boolean {
    return Boolean(el.closest(EXCLUDED_SPACE_SEARCH_SELECTOR));
}

function isElementVisuallyShown(el: Element): boolean {
    if (el.getAttribute(FILTERED_ATTR) === "on") {
        return false;
    }
    if (el instanceof HTMLElement && (el.hidden || el.style.display === "none")) {
        return false;
    }
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
        const display = window.getComputedStyle(el).display;
        if (display === "none") {
            return false;
        }
    }
    return true;
}

let syncingSearchUi = false;

function syncSearchPlaceholderInputs(searchRoots?: ReadonlyArray<Document | ShadowRoot>): void {
    const hidePlaceholder =
        Config.config?.enableUiCleaner !== false && Config.config?.cleanerHideSearchPlaceholder !== false;
    const inputs = queryAllInSearchRoots(SEARCH_INPUT_SELECTOR, searchRoots);
    for (let i = 0; i < inputs.length; i++) {
        const input = inputs[i];
        if (isExcludedSpaceInnerSearch(input)) continue;

        if (hidePlaceholder) {
            if (input.getAttribute(PLACEHOLDER_HIDDEN_ATTR) !== "on") {
                input.setAttribute(PLACEHOLDER_HIDDEN_ATTR, "on");
            }
            const attrPlaceholder = input.getAttribute("placeholder") ?? "";
            const propPlaceholder = input instanceof HTMLInputElement ? input.placeholder : "";
            const currentPlaceholder = attrPlaceholder || propPlaceholder;
            if (currentPlaceholder) {
                input.setAttribute(SAVED_PLACEHOLDER_ATTR, currentPlaceholder);
                input.setAttribute("placeholder", "");
                if (input instanceof HTMLInputElement) {
                    input.placeholder = "";
                }
            }

            if (input.hasAttribute("title")) {
                const currentTitle = input.getAttribute("title") ?? "";
                if (currentTitle) {
                    input.setAttribute(SAVED_TITLE_ATTR, currentTitle);
                }
                input.removeAttribute("title");
            }
        } else {
            if (input.hasAttribute(PLACEHOLDER_HIDDEN_ATTR)) {
                input.removeAttribute(PLACEHOLDER_HIDDEN_ATTR);
            }
            if (input.hasAttribute(SAVED_PLACEHOLDER_ATTR)) {
                const savedPlaceholder = input.getAttribute(SAVED_PLACEHOLDER_ATTR) ?? "";
                const currentPlaceholder = input.getAttribute("placeholder") ?? "";
                if (savedPlaceholder && !currentPlaceholder) {
                    input.setAttribute("placeholder", savedPlaceholder);
                    if (input instanceof HTMLInputElement) {
                        input.placeholder = savedPlaceholder;
                    }
                }
                input.removeAttribute(SAVED_PLACEHOLDER_ATTR);
            }

            if (input.hasAttribute(SAVED_TITLE_ATTR)) {
                const savedTitle = input.getAttribute(SAVED_TITLE_ATTR);
                if (savedTitle && !input.hasAttribute("title")) {
                    input.setAttribute("title", savedTitle);
                }
                input.removeAttribute(SAVED_TITLE_ATTR);
            }
        }
    }
}

function isTrendingSectionElement(section: Element): boolean {
    if (section.matches(SEARCH_KEPT_SECTION_SELECTOR) || section.matches(SEARCH_KEPT_ITEM_SELECTOR)) {
        return false;
    }
    if (section.querySelector(SEARCH_KEPT_CONTENT_SELECTOR)) {
        return false;
    }
    if (section.matches(SEARCH_TRENDING_SELECTOR)) return true;
    if (section.querySelector(SEARCH_TRENDING_SELECTOR)) return true;

    const headings = section.querySelectorAll(SEARCH_TRENDING_HEADING_SELECTOR);
    const limit = Math.min(headings.length, 6);
    for (let i = 0; i < limit; i++) {
        const text = headings[i].textContent?.trim() ?? "";
        if (text && text.length <= 40 && SEARCH_TRENDING_TEXT_RE.test(text)) {
            return true;
        }
    }
    return false;
}

function hasVisibleSearchPanelContent(panel: Element): boolean {
    const keptItems = panel.querySelectorAll(SEARCH_KEPT_ITEM_SELECTOR);
    for (let i = 0; i < keptItems.length; i++) {
        const item = keptItems[i];
        if (!isElementVisuallyShown(item)) continue;
        const container = item.closest(SEARCH_KEPT_SECTION_SELECTOR);
        if (container && !isElementVisuallyShown(container)) continue;
        return true;
    }

    const children = panel.children;
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (!isElementVisuallyShown(child)) continue;
        if (child.classList.contains("history") && child.querySelectorAll(".history-item").length === 0) {
            continue;
        }
        if (child.classList.contains("suggestions") && child.children.length === 0) {
            continue;
        }
        if ((child.textContent ?? "").trim().length > 0) {
            return true;
        }
    }
    return false;
}

function syncSearchPopoverTrending(searchRoots?: ReadonlyArray<Document | ShadowRoot>): void {
    const hideTrending =
        Config.config?.enableUiCleaner !== false && Config.config?.cleanerHideSearchTrending !== false;
    if (!hideTrending) {
        clearFilteredKind("ui-trending");
        return;
    }

    const panels = queryAllInSearchRoots(SEARCH_PANEL_SELECTOR, searchRoots);
    for (let i = 0; i < panels.length; i++) {
        const panel = panels[i];
        if (isExcludedSpaceInnerSearch(panel)) {
            continue;
        }

        // Protect kept suggestion/history nodes if Vue reuses a previously filtered DOM element.
        const keptNodes = panel.querySelectorAll(`${SEARCH_KEPT_SECTION_SELECTOR}, ${SEARCH_KEPT_ITEM_SELECTOR}`);
        for (let j = 0; j < keptNodes.length; j++) {
            const kept = keptNodes[j];
            if (kept.getAttribute(FILTERED_KIND_ATTR) === "ui-trending") {
                setElementFiltered(kept, false, "ui-trending", false);
            }
        }

        const directChildren = panel.children;
        for (let j = 0; j < directChildren.length; j++) {
            const section = directChildren[j];
            if (isTrendingSectionElement(section)) {
                setElementFiltered(section, true, "ui-trending", false);
            } else if (section.getAttribute(FILTERED_KIND_ATTR) === "ui-trending") {
                setElementFiltered(section, false, "ui-trending", false);
            }
        }

        const nestedTrending = panel.querySelectorAll(SEARCH_TRENDING_SELECTOR);
        for (let j = 0; j < nestedTrending.length; j++) {
            const trendingEl = nestedTrending[j];
            if (trendingEl.closest(SEARCH_KEPT_SECTION_SELECTOR)) {
                continue;
            }
            setElementFiltered(trendingEl, true, "ui-trending", false);
        }

        const hasContent = hasVisibleSearchPanelContent(panel);
        // Never mutate inline style.display on panel so Vue's v-show controls open/close cleanly.
        setElementFiltered(panel, !hasContent, "ui-trending", false);

        const host = panel.closest(SEARCH_HOST_WRAPPER_SELECTOR);
        if (host) {
            if (!hasContent) {
                if (host.getAttribute(EMPTY_PANEL_ATTR) !== "on") {
                    host.setAttribute(EMPTY_PANEL_ATTR, "on");
                }
            } else if (host.hasAttribute(EMPTY_PANEL_ATTR)) {
                host.removeAttribute(EMPTY_PANEL_ATTR);
            }
        }
    }
}

function pruneNestedEntries<T>(entries: ReadonlyMap<Element, T>): T[] {
    const roots: T[] = [];
    entries.forEach((value, el) => {
        let parent = el.parentElement;
        while (parent) {
            if (entries.has(parent)) {
                return;
            }
            parent = parent.parentElement;
        }
        roots.push(value);
    });
    return roots;
}

function pruneNestedElements(elements: ReadonlySet<Element>): Element[] {
    const roots: Element[] = [];
    elements.forEach((el) => {
        let parent = el.parentElement;
        while (parent) {
            if (elements.has(parent)) {
                return;
            }
            parent = parent.parentElement;
        }
        roots.push(el);
    });
    return roots;
}

function queryMatchesSafe(root: ParentNode, selector: string): Element[] {
    try {
        return Array.from(root.querySelectorAll(selector));
    } catch {
        return [];
    }
}

function findDirectPopoverTrigger(el: Element): Element {
    const directChildren = el.children;
    for (let i = 0; i < directChildren.length; i++) {
        const child = directChildren[i];
        if (child.classList.contains("v-popover") || child.classList.contains("v-popover-content")) {
            continue;
        }
        return child;
    }
    return el;
}

function extractOriginAnchorUrl(el: Element, excludePopover = false): string | undefined {
    const scope = excludePopover ? findDirectPopoverTrigger(el) : el;
    if (scope instanceof HTMLAnchorElement) {
        const direct = normalizeBilibiliOriginUrl(scope.getAttribute("href"));
        if (direct) return direct;
    }
    const anchors = scope.querySelectorAll("a[href]");
    for (let i = 0; i < anchors.length; i++) {
        const anchor = anchors[i];
        if (excludePopover && anchor.closest(".v-popover, .v-popover-content")) continue;
        const normalized = normalizeBilibiliOriginUrl(anchor.getAttribute("href"));
        if (normalized) return normalized;
    }
    return undefined;
}

function extractOriginIconImageUrl(el: Element, excludePopover = false): string | undefined {
    const scope = excludePopover ? findDirectPopoverTrigger(el) : el;
    const imgs = scope.querySelectorAll("img[src]");
    for (let i = 0; i < imgs.length; i++) {
        const img = imgs[i];
        if (excludePopover && img.closest(".v-popover, .v-popover-content")) continue;
        const normalized = normalizeBilibiliImageUrl(img.getAttribute("src"));
        if (normalized) return normalized;
    }
    return undefined;
}

function readInheritedSvgAttr(node: Element, svgRoot: Element, attr: string): string | undefined {
    let cur: Element | null = node;
    while (cur) {
        const val = cur.getAttribute(attr)?.trim();
        if (val) return val;
        if (cur === svgRoot) break;
        cur = cur.parentElement;
    }
    return undefined;
}

function extractOriginSvgIcon(el: Element, excludePopover = false): OriginSvgIcon | undefined {
    const scope = excludePopover ? findDirectPopoverTrigger(el) : el;
    const svgs = scope.querySelectorAll("svg");
    for (let s = 0; s < svgs.length; s++) {
        const svg = svgs[s];
        if (excludePopover && svg.closest(".v-popover, .v-popover-content")) continue;
        let viewBox = svg.getAttribute("viewBox")?.trim() ?? "";
        if (!viewBox) {
            const w = (svg.getAttribute("width") ?? "").replace(/px$/i, "").trim();
            const h = (svg.getAttribute("height") ?? "").replace(/px$/i, "").trim();
            if (/^\d+(?:\.\d+)?$/.test(w) && /^\d+(?:\.\d+)?$/.test(h)) {
                viewBox = `0 0 ${w} ${h}`;
            }
        }
        if (!viewBox) continue;

        const rawShapes: OriginSvgShape[] = [];
        const shapeEls = svg.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse");
        for (let i = 0; i < shapeEls.length && rawShapes.length < 16; i++) {
            const node = shapeEls[i];
            if (node.closest("defs, clipPath, mask")) continue;
            const tag = node.tagName.toLowerCase();
            if (
                tag !== "path" &&
                tag !== "circle" &&
                tag !== "rect" &&
                tag !== "line" &&
                tag !== "polyline" &&
                tag !== "polygon" &&
                tag !== "ellipse"
            ) {
                continue;
            }
            const shape: OriginSvgShape = { tag };
            if (tag === "path") {
                const d = node.getAttribute("d");
                if (d) shape.d = d;
            } else if (tag === "polyline" || tag === "polygon") {
                const pts = node.getAttribute("points");
                if (pts) shape.points = pts;
            } else {
                const cx = node.getAttribute("cx");
                const cy = node.getAttribute("cy");
                const r = node.getAttribute("r");
                const rx = node.getAttribute("rx");
                const ry = node.getAttribute("ry");
                const x = node.getAttribute("x");
                const y = node.getAttribute("y");
                const width = node.getAttribute("width");
                const height = node.getAttribute("height");
                const x1 = node.getAttribute("x1");
                const y1 = node.getAttribute("y1");
                const x2 = node.getAttribute("x2");
                const y2 = node.getAttribute("y2");
                if (cx) shape.cx = cx;
                if (cy) shape.cy = cy;
                if (r) shape.r = r;
                if (rx) shape.rx = rx;
                if (ry) shape.ry = ry;
                if (x) shape.x = x;
                if (y) shape.y = y;
                if (width) shape.width = width;
                if (height) shape.height = height;
                if (x1) shape.x1 = x1;
                if (y1) shape.y1 = y1;
                if (x2) shape.x2 = x2;
                if (y2) shape.y2 = y2;
            }

            const fill = readInheritedSvgAttr(node, svg, "fill");
            if (fill) shape.fill = fill;
            const stroke = readInheritedSvgAttr(node, svg, "stroke");
            if (stroke) shape.stroke = stroke;
            const strokeWidth = readInheritedSvgAttr(node, svg, "stroke-width");
            if (strokeWidth) shape.strokeWidth = strokeWidth;
            const fillRule = node.getAttribute("fill-rule")?.trim();
            if (fillRule === "evenodd" || fillRule === "nonzero") shape.fillRule = fillRule;
            const clipRule = node.getAttribute("clip-rule")?.trim();
            if (clipRule === "evenodd" || clipRule === "nonzero") shape.clipRule = clipRule;
            const linecap = readInheritedSvgAttr(node, svg, "stroke-linecap");
            if (linecap === "butt" || linecap === "round" || linecap === "square") shape.strokeLinecap = linecap;
            const linejoin = readInheritedSvgAttr(node, svg, "stroke-linejoin");
            if (linejoin === "miter" || linejoin === "round" || linejoin === "bevel") shape.strokeLinejoin = linejoin;

            rawShapes.push(shape);
        }

        const normalized = normalizeOriginSvgIcon({ viewBox, shapes: rawShapes });
        if (normalized) return normalized;
    }
    return undefined;
}

function extractOriginBadge(el: Element, excludePopover = false): string | undefined {
    const scope = excludePopover ? findDirectPopoverTrigger(el) : el;
    const badgeEl = scope.querySelector(".new-icon, .entry-badge, .red-dot, .bili-badge");
    if (!badgeEl) return undefined;
    if (excludePopover && badgeEl.closest(".v-popover, .v-popover-content")) return undefined;
    const text = truncateHiddenLabel(badgeEl.textContent, 12);
    if (text) return text;
    if (badgeEl.classList.contains("new-icon")) return "NEW";
    return undefined;
}

function extractPopoverOriginPreview(
    el: Element,
    triggerLabel: string
): { detail?: string; originCount?: number } {
    const popover = el.querySelector(".v-popover-content, .v-popover");
    if (!popover) return {};
    const triggerLower = triggerLabel.trim().toLowerCase();
    const seen = new Set<string>();
    const previews: string[] = [];
    const candidates = popover.querySelectorAll(
        ".game-name, .match-title, .title, .name, .download-title, .client-title, a[title], a, h3, h4, p"
    );
    for (let i = 0; i < candidates.length && previews.length < 3; i++) {
        const node = candidates[i];
        const raw = node.getAttribute("title") || node.textContent || "";
        const text = truncateHiddenLabel(raw, 28);
        if (!text || text.length < 2) continue;
        const lower = text.toLowerCase();
        if (lower === triggerLower || seen.has(lower)) continue;
        seen.add(lower);
        previews.push(text);
    }
    const anchorCount = popover.querySelectorAll("a[href]").length;
    return {
        detail: previews.length > 0 ? truncateHiddenLabel(previews.join(" \u00b7 "), 92) : undefined,
        originCount: anchorCount >= 2 ? anchorCount : undefined,
    };
}

function extractCompactTriggerText(el: Element, excludePopover = false): string {
    const scope = excludePopover ? findDirectPopoverTrigger(el) : el;
    const candidates: Array<string | null | undefined> = [
        scope.querySelector(".loc-mc-box__text, .trigger-text, .entry-title, .title, .label")?.textContent,
        scope.querySelector("span:not(.new-icon):not(.entry-badge):not(.red-dot):not(.bili-badge)")?.textContent,
        scope.getAttribute("title"),
        scope.getAttribute("aria-label"),
        scope.querySelector("a[title]")?.getAttribute("title"),
        scope.querySelector("a[aria-label]")?.getAttribute("aria-label"),
        scope.querySelector("img[alt]")?.getAttribute("alt"),
        scope.querySelector("img[title]")?.getAttribute("title"),
        scope.textContent,
    ];
    for (let i = 0; i < candidates.length; i++) {
        const cleaned = truncateHiddenLabel(candidates[i], 72);
        if (cleaned) return cleaned;
    }
    return "";
}

function extractTrendingSummary(
    root: Element,
    headingSelector: string,
    itemSelector: string,
    textSelector?: string
): { label: string; detail?: string; originCount?: number } {
    const heading = truncateHiddenLabel(root.querySelector(headingSelector)?.textContent, 48);
    const items = root.querySelectorAll(itemSelector);
    const previews: string[] = [];
    for (let i = 0; i < items.length && previews.length < 3; i++) {
        const node = textSelector ? items[i].querySelector(textSelector) ?? items[i] : items[i];
        const text = truncateHiddenLabel(node.textContent, 24);
        if (text) previews.push(text);
    }
    return {
        label: heading,
        detail: previews.length > 0 ? truncateHiddenLabel(previews.join(" \u00b7 "), 80) : undefined,
        originCount: items.length > 0 ? items.length : undefined,
    };
}

function extractUiElementMeta(el: Element, reason: HiddenItemReason): HiddenItemMeta {
    switch (reason) {
        case "ui-nav-app":
        case "ui-nav-match":
        case "ui-nav-show":
        case "ui-nav-game":
        case "ui-nav-location": {
            const label = extractCompactTriggerText(el, true);
            const popoverInfo = extractPopoverOriginPreview(el, label);
            return {
                kind: "ui",
                reason,
                label,
                url: extractOriginAnchorUrl(el, true),
                detail: popoverInfo.detail,
                originIconUrl: extractOriginIconImageUrl(el, true),
                originSvg: extractOriginSvgIcon(el, true),
                originBadge: extractOriginBadge(el, true),
                originCount: popoverInfo.originCount,
            };
        }
        case "ui-feed-ad":
        case "ui-feed-cheese":
        case "ui-feed-ad-creative":
        case "ui-video-ad-small":
        case "ui-video-game-small": {
            const title =
                extractCardTitle(el) ||
                el.querySelector("a[title]")?.getAttribute("title") ||
                el.querySelector(".title, .info-title, .ad-title")?.textContent ||
                "";
            const desc = (el.querySelector(".desc, .ad-desc, .info-desc")?.textContent ?? "")
                .replace(/\s+/g, " ")
                .trim();
            const upName = extractCardUploader(el, null);
            const upId = extractCardUploaderId(el, null);
            return {
                kind: "ui",
                reason,
                label: truncateHiddenLabel(title, 72),
                url: extractCardVideoUrl(el) ?? extractOriginAnchorUrl(el),
                detail: desc && desc !== title.trim() ? truncateHiddenLabel(desc, 72) : undefined,
                creatorName: upName?.trim() || undefined,
                creatorId: upId?.trim() || undefined,
                durationText: normalizeClockDurationText(extractCardDuration(el)),
                viewsText: extractCardViews(el),
                publishText: extractCardPublishDate(el, upName),
            };
        }
        case "ui-video-copyright":
        case "ui-video-vip-entry":
        case "ui-video-note":
        case "ui-video-port-button":
            return {
                kind: "ui",
                reason,
                label: extractCompactTriggerText(el),
                url: extractCardVideoUrl(el) ?? extractOriginAnchorUrl(el),
                originIconUrl: extractOriginIconImageUrl(el),
                originSvg: extractOriginSvgIcon(el),
                originBadge: extractOriginBadge(el),
            };
        case "ui-video-resource-list": {
            const resourceItems = el.querySelectorAll("li, .resource-item, .item, a[href]");
            return {
                kind: "ui",
                reason,
                label: extractCompactTriggerText(el),
                url: extractOriginAnchorUrl(el),
                originIconUrl: extractOriginIconImageUrl(el),
                originSvg: extractOriginSvgIcon(el),
                originCount: resourceItems.length > 0 ? resourceItems.length : undefined,
            };
        }
        case "ui-dynamic-trending": {
            const summary = extractTrendingSummary(
                el,
                ".bili-dyn-search-trendings__title, .header .title, .title",
                ".bili-dyn-search-trendings__item, .trending-item",
                ".bili-dyn-search-trendings__item__text, .trending-text"
            );
            return {
                kind: "ui",
                reason,
                label: summary.label,
                detail: summary.detail,
                originCount: summary.originCount,
            };
        }
        default:
            return {
                kind: "ui",
                reason,
                label: "",
            };
    }
}

function extractSponsorDynamicLabel(contentEl: Element): string {
    const card = contentEl.closest(STATUS_ITEM_SELECTOR) ?? contentEl.closest(STATUS_INNER_SELECTOR);
    const author = card ? extractStatusUploader(card, null) ?? "" : "";
    const summary = contentEl.querySelector(STATUS_SUMMARY_SELECTOR)?.textContent ?? contentEl.textContent ?? "";
    const snippet = truncateHiddenLabel(summary, 56);
    if (author && snippet) {
        return truncateHiddenLabel(`${author}: ${snippet}`, 72);
    }
    return truncateHiddenLabel(snippet || author, 72);
}

function extractCommentThreadFallbackText(thread: Element): string {
    const contentEl = thread.shadowRoot
        ?.querySelector("bili-comment-renderer")
        ?.shadowRoot?.querySelector("bili-rich-text")
        ?.shadowRoot?.getElementById("contents");
    return truncateHiddenLabel(contentEl?.textContent, 72);
}

function resolveFilteredLightMeta(el: Element): HiddenItemMeta {
    const stored = filteredElementMeta.get(el);
    if (stored) return stored;
    const kind = el.getAttribute(FILTERED_KIND_ATTR);
    if (kind === "status") {
        const upName = extractStatusUploader(el, null);
        const upId = extractStatusUploaderId(el, null);
        return {
            kind: "status",
            reason: "content-status",
            label: extractStatusSummaryLabel(el, upName, null, false, el.textContent ?? ""),
            url: extractStatusDetailUrl(el),
            creatorName: upName?.trim() || undefined,
            creatorId: upId?.trim() || undefined,
            durationText: normalizeClockDurationText(extractCardDuration(el)),
            viewsText: extractCardViews(el),
            publishText: extractCardPublishDate(el, upName),
        };
    }
    if (kind === "selector") {
        return {
            kind: "selector",
            reason: "content-charging-selector",
            label: truncateHiddenLabel(el.textContent, 48),
        };
    }
    const upName = extractCardUploader(el, null);
    const upId = extractCardUploaderId(el, null);
    return {
        kind: "video",
        reason: "content-title",
        label: truncateHiddenLabel(extractCardTitle(el) || "", 72),
        url: extractCardVideoUrl(el),
        creatorName: upName?.trim() || undefined,
        creatorId: upId?.trim() || undefined,
        durationText: normalizeClockDurationText(extractCardDuration(el)),
        viewsText: extractCardViews(el),
        publishText: extractCardPublishDate(el, upName),
    };
}

function collectHiddenPageItems(): HiddenPageItem[] {
    const cfg = Config.config;
    if (!cfg || typeof document === "undefined") return [];

    const hiddenLightEntries = new Map<Element, HiddenItemMeta>();

    if (cfg.enableUiCleaner !== false) {
        for (let i = 0; i < UI_CSS_HIDE_COUNT_RULES.length; i++) {
            const [configKey, selector, reason] = UI_CSS_HIDE_COUNT_RULES[i];
            if (cfg[configKey] === false) continue;
            const matches = queryMatchesSafe(document, selector);
            for (let j = 0; j < matches.length; j++) {
                const matchEl = matches[j];
                if (!hiddenLightEntries.has(matchEl)) {
                    hiddenLightEntries.set(matchEl, extractUiElementMeta(matchEl, reason));
                }
            }
        }
    }

    if (
        cfg.enableContentCleaner !== false ||
        isChargingCleanerActive(cfg) ||
        hasAnyCreatorTypeActionEnabled(cfg)
    ) {
        const filteredContent = document.querySelectorAll(
            `[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="video"], [${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="status"], .radio-filter__item[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="selector"]`
        );
        for (let i = 0; i < filteredContent.length; i++) {
            const el = filteredContent[i];
            if (!hiddenLightEntries.has(el)) {
                hiddenLightEntries.set(el, resolveFilteredLightMeta(el));
            }
        }
    }

    const sponsorHiddenLight = document.querySelectorAll(`[${SPONSOR_HIDDEN_ATTR}="on"]`);
    for (let i = 0; i < sponsorHiddenLight.length; i++) {
        const el = sponsorHiddenLight[i];
        if (!hiddenLightEntries.has(el)) {
            const category = el.getAttribute(SPONSOR_CATEGORY_ATTR)?.trim() || undefined;
            const matches = el.getAttribute(SPONSOR_MATCHES_ATTR)?.trim() || undefined;
            const card = el.closest(STATUS_ITEM_SELECTOR) ?? el.closest(STATUS_INNER_SELECTOR) ?? el;
            const upName = extractStatusUploader(card, null);
            const upId = extractStatusUploaderId(card, null);
            hiddenLightEntries.set(el, {
                kind: "sponsor",
                reason: "sponsor-dynamic",
                label: extractSponsorDynamicLabel(el),
                url: extractStatusDetailUrl(card),
                detail: category,
                creatorName: upName?.trim() || undefined,
                creatorId: upId?.trim() || undefined,
                publishText: extractCardPublishDate(card, upName),
                sponsorCategory: category,
                sponsorMatches: matches,
            });
        }
    }

    const collectedMeta: HiddenItemMeta[] = pruneNestedEntries(hiddenLightEntries);

    // Shadow DOM comments (Content Cleaner filtered threads + Sponsor Block hidden comments)
    const commentContainers = document.getElementsByTagName("bili-comments");
    for (let i = 0; i < commentContainers.length; i++) {
        const root = commentContainers[i].shadowRoot;
        if (!root) continue;
        const filteredThreads = new Set<Element>(
            cfg.enableContentCleaner !== false && cfg.cleanerFilterComments !== false
                ? Array.from(root.querySelectorAll(`[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="comment"]`))
                : []
        );
        filteredThreads.forEach((thread) => {
            const stored = filteredElementMeta.get(thread);
            collectedMeta.push(
                stored ?? {
                    kind: "comment",
                    reason: "content-comment",
                    label: extractCommentThreadFallbackText(thread),
                }
            );
        });

        const threads = root.querySelectorAll("bili-comment-thread-renderer");
        for (let t = 0; t < threads.length; t++) {
            const thread = threads[t];
            if (filteredThreads.has(thread)) continue;
            const commentShadow = thread.shadowRoot?.querySelector("bili-comment-renderer")?.shadowRoot;
            const sponsorContent = commentShadow?.querySelector(`[${SPONSOR_HIDDEN_ATTR}="on"]`);
            if (sponsorContent) {
                const category = sponsorContent.getAttribute(SPONSOR_CATEGORY_ATTR)?.trim() || undefined;
                const matches = sponsorContent.getAttribute(SPONSOR_MATCHES_ATTR)?.trim() || undefined;
                collectedMeta.push({
                    kind: "sponsor",
                    reason: "sponsor-comment",
                    label: truncateHiddenLabel(sponsorContent.textContent, 72),
                    detail: category,
                    sponsorCategory: category,
                    sponsorMatches: matches,
                });
            }
        }
    }

    // Search UI hidden items (across light DOM and open shadow roots)
    if (
        cfg.enableUiCleaner !== false &&
        (cfg.cleanerHideSearchPlaceholder !== false || cfg.cleanerHideSearchTrending !== false)
    ) {
        const searchRoots = collectSearchRoots();
        if (cfg.cleanerHideSearchPlaceholder !== false) {
            const placeholderInputs = queryAllInSearchRoots(
                `[${PLACEHOLDER_HIDDEN_ATTR}="on"][${SAVED_PLACEHOLDER_ATTR}]`,
                searchRoots
            );
            for (let i = 0; i < placeholderInputs.length; i++) {
                const input = placeholderInputs[i];
                if (isExcludedSpaceInnerSearch(input)) {
                    continue;
                }
                const saved = input.getAttribute(SAVED_PLACEHOLDER_ATTR)?.trim() ?? "";
                const savedTitle = input.getAttribute(SAVED_TITLE_ATTR)?.trim() ?? "";
                if (saved) {
                    collectedMeta.push({
                        kind: "ui",
                        reason: "ui-search-placeholder",
                        label: truncateHiddenLabel(saved, 72),
                        detail: savedTitle && savedTitle !== saved ? truncateHiddenLabel(savedTitle, 72) : undefined,
                    });
                }
            }
        }

        if (cfg.cleanerHideSearchTrending !== false) {
            const panels = queryAllInSearchRoots(SEARCH_PANEL_SELECTOR, searchRoots);
            for (let i = 0; i < panels.length; i++) {
                const panel = panels[i];
                if (isExcludedSpaceInnerSearch(panel)) {
                    continue;
                }
                const trendingRoot =
                    panel.querySelector(SEARCH_TRENDING_SELECTOR) ??
                    panel.querySelector(`[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="ui-trending"]`);
                if (trendingRoot) {
                    const summary = extractTrendingSummary(
                        panel,
                        ".trending .header .title, .trending .title, .hot-search .title",
                        ".trending-item",
                        ".trending-text"
                    );
                    collectedMeta.push({
                        kind: "ui",
                        reason: "ui-search-trending",
                        label: summary.label,
                        detail: summary.detail,
                        originCount: summary.originCount,
                    });
                }
            }
        }
    }

    const domItems = collectedMeta.map((meta, index) => {
        const item: HiddenPageItem = {
            id: `${meta.kind}-${meta.reason}-${index}`,
            kind: meta.kind,
            reason: meta.reason,
            label: truncateHiddenLabel(meta.label, 72),
        };
        if (meta.url) {
            item.url = meta.url;
        }
        if (meta.detail) {
            item.detail = truncateHiddenLabel(meta.detail, 96);
        }
        if (meta.ruleSource) {
            item.ruleSource = meta.ruleSource;
        }
        if (meta.matchField) {
            item.matchField = meta.matchField;
        }
        if (meta.rulePattern) {
            item.rulePattern = truncateHiddenLabel(meta.rulePattern, 80);
        }
        if (meta.chargingMode) {
            item.chargingMode = meta.chargingMode;
        }
        if (meta.creatorName) {
            item.creatorName = truncateHiddenLabel(meta.creatorName, 60);
        }
        if (meta.creatorId) {
            item.creatorId = truncateHiddenLabel(meta.creatorId, 32);
        }
        if (meta.creatorType) {
            item.creatorType = truncateHiddenLabel(meta.creatorType, 32);
        }
        if (meta.creatorTypeVotes !== undefined && Number.isFinite(meta.creatorTypeVotes)) {
            item.creatorTypeVotes = Math.round(meta.creatorTypeVotes);
        }
        if (meta.isRepostOrigin) {
            item.isRepostOrigin = true;
        }
        if (meta.durationText) {
            item.durationText = meta.durationText;
        }
        if (meta.minDurationText) {
            item.minDurationText = meta.minDurationText;
        }
        if (meta.viewsText) {
            item.viewsText = truncateHiddenLabel(meta.viewsText, 24);
        }
        if (meta.publishText) {
            item.publishText = truncateHiddenLabel(meta.publishText, 32);
        }
        if (meta.originIconUrl) {
            item.originIconUrl = meta.originIconUrl;
        }
        if (meta.originSvg) {
            item.originSvg = meta.originSvg;
        }
        if (meta.originBadge) {
            item.originBadge = truncateHiddenLabel(meta.originBadge, 16);
        }
        if (meta.originCount !== undefined && meta.originCount > 0) {
            item.originCount = meta.originCount;
        }
        if (meta.sponsorCategory) {
            item.sponsorCategory = truncateHiddenLabel(meta.sponsorCategory, 60);
        }
        if (meta.sponsorMatches) {
            item.sponsorMatches = truncateHiddenLabel(meta.sponsorMatches, 80);
        }
        return item;
    });

    if (videoCleanerItemsProvider) {
        try {
            const videoItems = videoCleanerItemsProvider();
            for (let i = 0; i < videoItems.length; i++) {
                domItems.push(videoItems[i]);
            }
        } catch {
            // Keep UI/Content cleaner reporting resilient if video provider throws
        }
    }

    return domItems;
}

function collectHiddenBadgeSnapshot(
    precomputedRoots?: ReadonlyArray<Document | ShadowRoot>
): { count: number; signature: string } {
    const cfg = Config.config;
    if (!cfg || typeof document === "undefined") {
        return { count: 0, signature: "0" };
    }

    const hiddenLightElements = new Set<Element>();

    if (cfg.enableUiCleaner !== false) {
        for (let i = 0; i < UI_CSS_HIDE_COUNT_RULES.length; i++) {
            const [configKey, selector] = UI_CSS_HIDE_COUNT_RULES[i];
            if (cfg[configKey] === false) {
                continue;
            }
            const matches = queryMatchesSafe(document, selector);
            for (let j = 0; j < matches.length; j++) {
                hiddenLightElements.add(matches[j]);
            }
        }
    }

    if (
        cfg.enableContentCleaner !== false ||
        isChargingCleanerActive(cfg) ||
        hasAnyCreatorTypeActionEnabled(cfg)
    ) {
        const filteredContent = document.querySelectorAll(
            `[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="video"], [${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="status"], .radio-filter__item[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="selector"]`
        );
        for (let i = 0; i < filteredContent.length; i++) {
            hiddenLightElements.add(filteredContent[i]);
        }
    }

    const sponsorHiddenLight = document.querySelectorAll(`[${SPONSOR_HIDDEN_ATTR}="on"]`);
    for (let i = 0; i < sponsorHiddenLight.length; i++) {
        hiddenLightElements.add(sponsorHiddenLight[i]);
    }

    const prunedLight = pruneNestedElements(hiddenLightElements);
    let count = prunedLight.length;
    const tokens: string[] = [];
    for (let i = 0; i < prunedLight.length; i++) {
        const el = prunedLight[i];
        const meta = filteredElementMeta.get(el);
        tokens.push(
            `l:${getElementStableId(el)}:${el.getAttribute(FILTERED_KIND_ATTR) ?? ""}:${meta?.reason ?? ""}:${meta?.creatorType ?? ""}:${el.getAttribute(SPONSOR_CATEGORY_ATTR) ?? ""}`
        );
    }

    // Shadow DOM comments (Content Cleaner filtered threads + Sponsor Block hidden comments)
    const commentContainers = document.getElementsByTagName("bili-comments");
    for (let i = 0; i < commentContainers.length; i++) {
        const root = commentContainers[i].shadowRoot;
        if (!root) {
            continue;
        }
        const filteredThreads = new Set<Element>(
            cfg.enableContentCleaner !== false && cfg.cleanerFilterComments !== false
                ? Array.from(root.querySelectorAll(`[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="comment"]`))
                : []
        );
        filteredThreads.forEach((thread) => {
            count++;
            tokens.push(`c:${getElementStableId(thread)}:${filteredElementMeta.get(thread)?.reason ?? ""}`);
        });

        const threads = root.querySelectorAll("bili-comment-thread-renderer");
        for (let t = 0; t < threads.length; t++) {
            const thread = threads[t];
            if (filteredThreads.has(thread)) {
                continue;
            }
            const commentShadow = thread.shadowRoot?.querySelector("bili-comment-renderer")?.shadowRoot;
            const sponsorContent = commentShadow?.querySelector(`[${SPONSOR_HIDDEN_ATTR}="on"]`);
            if (sponsorContent) {
                count++;
                tokens.push(
                    `sc:${getElementStableId(sponsorContent)}:${sponsorContent.getAttribute(SPONSOR_CATEGORY_ATTR) ?? ""}`
                );
            }
        }
    }

    // Search UI hidden items (across light DOM and open shadow roots)
    if (
        cfg.enableUiCleaner !== false &&
        (cfg.cleanerHideSearchPlaceholder !== false || cfg.cleanerHideSearchTrending !== false)
    ) {
        const searchRoots = precomputedRoots ?? collectSearchRoots();
        if (cfg.cleanerHideSearchPlaceholder !== false) {
            const placeholderInputs = queryAllInSearchRoots(
                `[${PLACEHOLDER_HIDDEN_ATTR}="on"][${SAVED_PLACEHOLDER_ATTR}]`,
                searchRoots
            );
            for (let i = 0; i < placeholderInputs.length; i++) {
                const input = placeholderInputs[i];
                if (isExcludedSpaceInnerSearch(input)) {
                    continue;
                }
                const saved = input.getAttribute(SAVED_PLACEHOLDER_ATTR)?.trim() ?? "";
                if (saved) {
                    count++;
                    tokens.push(`sp:${getElementStableId(input)}:${saved}`);
                }
            }
        }

        if (cfg.cleanerHideSearchTrending !== false) {
            const panels = queryAllInSearchRoots(SEARCH_PANEL_SELECTOR, searchRoots);
            for (let i = 0; i < panels.length; i++) {
                const panel = panels[i];
                if (isExcludedSpaceInnerSearch(panel)) {
                    continue;
                }
                const trendingRoot =
                    panel.querySelector(SEARCH_TRENDING_SELECTOR) ??
                    panel.querySelector(`[${FILTERED_ATTR}="on"][${FILTERED_KIND_ATTR}="ui-trending"]`);
                if (trendingRoot) {
                    count++;
                    tokens.push(`st:${getElementStableId(panel)}:${getElementStableId(trendingRoot)}`);
                }
            }
        }
    }

    if (videoCleanerItemsProvider) {
        try {
            const videoItems = videoCleanerItemsProvider();
            for (let i = 0; i < videoItems.length; i++) {
                const item = videoItems[i];
                count++;
                tokens.push(
                    `v:${item.id}:${item.segmentCategory ?? ""}:${item.segmentAction ?? ""}:${item.segmentTimeRange ?? ""}`
                );
            }
        } catch {
            // Keep UI/Content cleaner reporting resilient if video provider throws
        }
    }

    return {
        count,
        signature: count === 0 ? "0" : `${count}|${tokens.join("\u001f")}`,
    };
}

let videoCleanerItemsProvider: (() => HiddenPageItem[]) | null = null;

export function registerVideoCleanerHiddenItemsProvider(provider: (() => HiddenPageItem[]) | null): void {
    videoCleanerItemsProvider = provider;
}

export function getHiddenItemsOnPage(): HiddenPageItem[] {
    return collectHiddenPageItems();
}

export function countHiddenItemsOnPage(): number {
    return collectHiddenBadgeSnapshot().count;
}

function syncHiddenCountBadge(force = false, searchRoots?: ReadonlyArray<Document | ShadowRoot>): void {
    if (typeof window === "undefined" || window !== window.top) {
        return;
    }
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
        return;
    }

    const { count, signature } = collectHiddenBadgeSnapshot(searchRoots);
    if (!force && signature === lastReportedHiddenSignature) {
        return;
    }
    lastReportedHiddenSignature = signature;

    try {
        chrome.runtime.sendMessage({ message: "updateHiddenCount", count }, () => {
            void chrome.runtime?.lastError;
        });
    } catch {
        // Ignore extension context invalidation during reloads
    }
}

let badgeUpdateTimer: number | null = null;

export function scheduleHiddenCountUpdate(): void {
    if (typeof window === "undefined" || window !== window.top) {
        return;
    }
    if (badgeUpdateTimer !== null) {
        return;
    }
    badgeUpdateTimer = window.setTimeout(() => {
        badgeUpdateTimer = null;
        syncHiddenCountBadge();
    }, 80);
}

function syncSearchUi(skipBadgeSync = false, precomputedRoots?: ReadonlyArray<Document | ShadowRoot>): void {
    if (syncingSearchUi || !Config.config) {
        return;
    }
    const searchRoots = precomputedRoots ?? collectSearchRoots();
    syncingSearchUi = true;
    try {
        syncSearchPlaceholderInputs(searchRoots);
        syncSearchPopoverTrending(searchRoots);
    } finally {
        syncingSearchUi = false;
    }
    if (!skipBadgeSync) {
        syncHiddenCountBadge(false, searchRoots);
    }
}

function safeRunSubCleaner(label: string, fn: () => void): void {
    try {
        fn();
    } catch (error) {
        debugLog(`cleaner step failed (${label})`, {
            error: error instanceof Error ? error.message : String(error),
        });
    }
}

function runCleanerPass(forceBadgeSync = false): void {
    if (!Config.config) {
        return;
    }
    syncCssAttributes();
    const searchRoots = collectSearchRoots();
    syncSearchUi(true, searchRoots);
    safeRunSubCleaner("spaceChargingSelector", syncSpaceChargingSelector);
    safeRunSubCleaner("creatorHeaderBadges", syncSpaceAndWatchHeaderCreatorBadges);
    safeRunSubCleaner("statuses", removeStatuses);
    safeRunSubCleaner("videos", removeVideos);
    safeRunSubCleaner("comments", removeComments);
    syncHiddenCountBadge(forceBadgeSync, searchRoots);
}

function scheduleCleanerPass(): void {
    if (scheduledTimer !== null) return;
    scheduledTimer = window.setTimeout(() => {
        scheduledTimer = null;
        if (typeof window.requestIdleCallback === "function") {
            window.requestIdleCallback(() => runCleanerPass(), { timeout: 300 });
        } else {
            runCleanerPass();
        }
    }, 150);
}

function hasAnyUiHideFlagEnabled(): boolean {
    const cfg = Config.config;
    if (!cfg || cfg.enableUiCleaner === false) return false;
    for (let i = 0; i < UI_CSS_HIDE_COUNT_RULES.length; i++) {
        const [configKey] = UI_CSS_HIDE_COUNT_RULES[i];
        if (cfg[configKey] !== false) return true;
    }
    return false;
}

function hasAnyDomFilterEnabled(): boolean {
    const cfg = Config.config;
    if (!cfg) return false;
    const uiDomActive =
        cfg.enableUiCleaner !== false &&
        (cfg.cleanerHideSearchPlaceholder !== false || cfg.cleanerHideSearchTrending !== false);
    const contentDomActive =
        cfg.enableContentCleaner !== false &&
        Boolean(
            cfg.cleanerFilterComments ||
                cfg.cleanerFilterStatuses ||
                cfg.cleanerFilterShortVideos ||
                cfg.cleanerFilterVideoTitles ||
                cfg.cleanerFilterUploaders
        );
    const chargingDomActive = isChargingCleanerActive(cfg);
    const creatorTypesActive = hasAnyCreatorTypeActionEnabled(cfg);
    return uiDomActive || contentDomActive || chargingDomActive || creatorTypesActive || hasAnyUiHideFlagEnabled();
}

function syncCssAttributes(): void {
    const root = document.documentElement;
    if (!root) return;
    const cfg = Config.config;
    const uiEnabled = cfg?.enableUiCleaner !== false;

    for (const [configKey, attrName] of CSS_FLAG_MAP) {
        const active = uiEnabled && cfg?.[configKey] !== false;
        if (active) {
            if (root.getAttribute(attrName) !== "on") {
                root.setAttribute(attrName, "on");
            }
        } else if (root.hasAttribute(attrName)) {
            root.removeAttribute(attrName);
        }
    }
}

function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function cancelPendingFrameSeek(): void {
    activeSeekToken++;
    if (activeSeekVideo && activeFrameCallbackId !== null) {
        activeSeekVideo.cancelVideoFrameCallback?.(activeFrameCallbackId);
    }
    activeFrameCallbackId = null;
    activeSeekVideo = null;
}

function setupFrameStepper(): void {
    if (frameStepperBound) return;
    frameStepperBound = true;

    document.addEventListener("keydown", (e: KeyboardEvent) => {
        if (Config.config?.disableSkipping || Config.config?.cleanerFrameStepper === false) return;
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (isEditableTarget(e.target)) return;

        let direction = 0;
        if (e.code === "Comma") direction = -1;
        else if (e.code === "Period") direction = 1;
        if (direction === 0) return;

        const wrap = document.querySelector("div.bpx-player-video-wrap");
        const candidate: unknown = wrap?.querySelector("video") ?? wrap?.children[0];
        if (!isFrameCallbackVideo(candidate)) return;
        const video = candidate;

        e.preventDefault();
        cancelPendingFrameSeek();

        const fps = Number(Config.config?.cleanerFrameStepFps) || 60;
        const step = direction / Math.max(1, fps);
        const token = activeSeekToken;
        video.pause();

        if (typeof video.requestVideoFrameCallback === "function") {
            activeSeekVideo = video;
            let iterations = 0;
            const maxIterations = 8;

            const seek = (_now: number, meta: { mediaTime: number }) => {
                if (token !== activeSeekToken) return;
                const initialMediaTime = meta.mediaTime;
                const seekInternal = (_t: number, nextMeta: { mediaTime: number }) => {
                    if (token !== activeSeekToken) return;
                    if (initialMediaTime === nextMeta.mediaTime && iterations < maxIterations) {
                        iterations++;
                        video.currentTime = Math.max(0, video.currentTime + step);
                        activeFrameCallbackId = video.requestVideoFrameCallback?.(seekInternal) ?? null;
                    } else {
                        activeFrameCallbackId = null;
                        activeSeekVideo = null;
                    }
                };
                seekInternal(_now, meta);
            };
            activeFrameCallbackId = video.requestVideoFrameCallback(seek);
            video.currentTime = Math.max(0, video.currentTime + 0.00000001);
        } else {
            video.currentTime = Math.max(0, video.currentTime + step);
        }
    });
}

function isPlayerInternalMutation(record: MutationRecord): boolean {
    const target = record.target;
    const el = target instanceof Element ? target : target.parentElement;
    if (!el || !el.closest("#bilibili-player, .bpx-player-container")) {
        return false;
    }
    if (el.closest(PLAYER_NOISE_WRAPPER_SELECTOR)) {
        return true;
    }
    if (el.closest(PLAYER_ENDING_CONTEXT_SELECTOR)) {
        return false;
    }
    if (record.type === "childList") {
        for (let i = 0; i < record.addedNodes.length; i++) {
            const node = record.addedNodes[i];
            if (!(node instanceof Element)) {
                continue;
            }
            if (
                node.matches(PLAYER_ENDING_CONTEXT_SELECTOR) ||
                (node.childElementCount > 0 && Boolean(node.querySelector(ENDING_RELATED_ITEM_SELECTOR)))
            ) {
                return false;
            }
        }
    }
    return true;
}

function isSearchMutationRecord(record: MutationRecord): boolean {
    if (record.type === "attributes" && (record.attributeName === "placeholder" || record.attributeName === "title")) {
        return true;
    }
    const targetEl = record.target instanceof Element ? record.target : record.target.parentElement;
    if (targetEl?.closest(SEARCH_MUTATION_CONTEXT_SELECTOR)) {
        return true;
    }
    if (record.type === "childList") {
        for (let i = 0; i < record.addedNodes.length; i++) {
            const node = record.addedNodes[i];
            if (!(node instanceof Element)) continue;
            if (node.matches(SEARCH_MUTATION_CONTEXT_SELECTOR) || node.querySelector(SEARCH_MUTATION_CONTEXT_SELECTOR)) {
                return true;
            }
        }
    }
    return false;
}

function ensureRootObserver(): void {
    if (rootObserver || !document.documentElement) return;
    rootObserver = new MutationObserver((records) => {
        if (syncingSearchUi) return;
        let touchedSearch = false;
        let needsGeneralPass = false;
        for (let i = 0; i < records.length; i++) {
            const record = records[i];
            if (isCreatorBadgeMutationRecord(record)) {
                continue;
            }
            if (!touchedSearch && isSearchMutationRecord(record)) {
                touchedSearch = true;
            }
            if (!needsGeneralPass && !isPlayerInternalMutation(record)) {
                needsGeneralPass = true;
            }
            if (touchedSearch && needsGeneralPass) break;
        }
        if (touchedSearch) {
            syncCssAttributes();
            syncSearchUi();
        }
        if (needsGeneralPass) {
            scheduleCleanerPass();
        }
    });
    rootObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: [
            "title",
            "placeholder",
            "href",
            "class",
            "style",
            LEGACY_USERID_ATTR,
            STATUS_USERID_ATTR,
            STATUS_ORIG_USERID_ATTR,
            STATUS_CHARGING_ATTR,
            STATUS_DYN_ID_ATTR,
            STATUS_DYN_URL_ATTR,
        ],
    });
}

let nextPaidExpiryMs: number | null = null;
let paidExpiryTimer: number | null = null;
const MAX_PAID_EXPIRY_TIMER_MS = 60 * 60 * 1000;

function clearPaidExpiryTimer(): void {
    if (paidExpiryTimer !== null) {
        window.clearTimeout(paidExpiryTimer);
        paidExpiryTimer = null;
    }
}

function triggerLazyPaidChargingSync(): void {
    if (typeof window === "undefined" || window !== window.top) {
        return;
    }
    if (!isChargingCleanerActive(Config.config) || Config.config?.cleanerChargingPaidAutoAllow === false) {
        return;
    }
    void requestPaidChargingSync(false).catch(() => undefined);
}

function refreshPaidExpirySchedule(): void {
    clearPaidExpiryTimer();
    const cfg = Config.config;
    if (!cfg || !isChargingCleanerActive(cfg) || cfg.cleanerChargingPaidAutoAllow === false) {
        nextPaidExpiryMs = null;
        return;
    }
    const paidList = normalizePaidChargingUpList(Config.local?.cleanerChargingPaidUpList);
    const nowMs = Date.now();
    nextPaidExpiryMs = getNextPaidChargingExpiryMs(paidList, nowMs);
    if (nextPaidExpiryMs !== null && typeof window !== "undefined") {
        const delayMs = Math.min(Math.max(1000, nextPaidExpiryMs - nowMs + 250), MAX_PAID_EXPIRY_TIMER_MS);
        paidExpiryTimer = window.setTimeout(() => {
            paidExpiryTimer = null;
            if (nextPaidExpiryMs !== null && Date.now() >= nextPaidExpiryMs) {
                applyUiCleanerState();
                triggerLazyPaidChargingSync();
            } else {
                refreshPaidExpirySchedule();
            }
        }, delayMs);
    }
}

export function applyUiCleanerState(forceBadgeSync = false): void {
    compiledPatterns = compileAllCleanerPatterns(Config.config || {});
    resetMemoizedNodes();
    refreshPaidExpirySchedule();

    if (hasAnyDomFilterEnabled()) {
        ensureRootObserver();
        runCleanerPass(forceBadgeSync);
        if (fallbackInterval === null) {
            fallbackInterval = window.setInterval(() => {
                if (document.visibilityState !== "visible") {
                    return;
                }
                if (nextPaidExpiryMs !== null && Date.now() >= nextPaidExpiryMs) {
                    applyUiCleanerState();
                    triggerLazyPaidChargingSync();
                    return;
                }
                ensureRootObserver();
                syncCssAttributes();
                const searchRoots = collectSearchRoots();
                syncSearchUi(true, searchRoots);
                if (
                    isChargingCleanerActive(Config.config) ||
                    Config.config?.enableContentCleaner !== false ||
                    hasAnyCreatorTypeActionEnabled(Config.config)
                ) {
                    safeRunSubCleaner("spaceChargingSelector", syncSpaceChargingSelector);
                    safeRunSubCleaner("creatorHeaderBadges", syncSpaceAndWatchHeaderCreatorBadges);
                    safeRunSubCleaner("statuses", removeStatuses);
                    safeRunSubCleaner("videos", removeVideos);
                }
                if (Config.config?.enableContentCleaner !== false) {
                    safeRunSubCleaner("comments", removeComments);
                }
                syncHiddenCountBadge(false, searchRoots);
            }, 2500);
        }
    } else {
        syncCssAttributes();
        syncSearchUi(true);
        clearAllFilteredElements();
        clearPaidExpiryTimer();
        nextPaidExpiryMs = null;
        if (rootObserver) {
            rootObserver.disconnect();
            rootObserver = null;
        }
        if (fallbackInterval !== null) {
            window.clearInterval(fallbackInterval);
            fallbackInterval = null;
        }
        if (scheduledTimer !== null) {
            window.clearTimeout(scheduledTimer);
            scheduledTimer = null;
        }
        if (badgeUpdateTimer !== null) {
            window.clearTimeout(badgeUpdateTimer);
            badgeUpdateTimer = null;
        }
        clearSearchFollowUpTimers();
        syncHiddenCountBadge(true);
    }
}

let routeListenerBound = false;
let searchUiListenersBound = false;
let readinessListenersBound = false;
const searchFollowUpTimers: number[] = [];

function clearSearchFollowUpTimers(): void {
    while (searchFollowUpTimers.length > 0) {
        const id = searchFollowUpTimers.pop();
        if (id !== undefined) {
            window.clearTimeout(id);
        }
    }
}

function setupSearchUiListeners(): void {
    if (searchUiListenersBound || typeof document === "undefined") {
        return;
    }
    searchUiListenersBound = true;

    const handleSearchInteraction = (event: Event) => {
        if (!Config.config || Config.config.enableUiCleaner === false) {
            return;
        }
        const target = event.target instanceof Element ? event.target : null;
        if (!target || isExcludedSpaceInnerSearch(target)) {
            return;
        }
        if (!target.closest(SEARCH_MUTATION_CONTEXT_SELECTOR)) {
            return;
        }
        syncCssAttributes();
        syncSearchUi();
        Promise.resolve().then(() => syncSearchUi());
        if (typeof window !== "undefined") {
            if (typeof window.requestAnimationFrame === "function") {
                window.requestAnimationFrame(() => syncSearchUi());
            }
            clearSearchFollowUpTimers();
            searchFollowUpTimers.push(
                window.setTimeout(() => syncSearchUi(), 80),
                window.setTimeout(() => syncSearchUi(), 280)
            );
        }
    };

    document.addEventListener("focusin", handleSearchInteraction, true);
    document.addEventListener("focusout", handleSearchInteraction, true);
    document.addEventListener("mousedown", handleSearchInteraction, true);
    document.addEventListener("input", handleSearchInteraction, true);
}

function setupReadinessListeners(): void {
    if (readinessListenersBound || typeof document === "undefined") {
        return;
    }
    readinessListenersBound = true;

    const onDocumentReady = () => {
        if (!Config.config) {
            return;
        }
        applyUiCleanerState(true);
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", onDocumentReady, { once: true });
    }
    if (typeof window !== "undefined") {
        window.addEventListener("load", onDocumentReady, { once: true });
        window.addEventListener("pageshow", (event: PageTransitionEvent) => {
            if (event.persisted && Config.config) {
                applyUiCleanerState(true);
            }
        });
    }
}

function setupRouteListener(): void {
    if (routeListenerBound || typeof window === "undefined") {
        return;
    }
    routeListenerBound = true;

    const onRouteChange = () => {
        if (hasAnyDomFilterEnabled()) {
            resetMemoizedNodes();
            syncCssAttributes();
            syncSearchUi();
            scheduleCleanerPass();
        } else {
            syncHiddenCountBadge(true);
        }
    };

    window.addEventListener("popstate", onRouteChange);
    window.addEventListener("hashchange", onRouteChange);
    window.navigation?.addEventListener?.("navigate", onRouteChange);
}

export function setupUiCleaner(): void {
    setupFrameStepper();
    setupRouteListener();
    setupSearchUiListeners();
    setupReadinessListeners();
    setupCreatorTypesMessageListener();
    void Config.ready.then(() => {
        applyUiCleanerState(true);
        triggerLazyPaidChargingSync();
        Config.configSyncListeners.push((changes) => {
            if (Object.keys(changes).some((key) => CLEANER_CONFIG_KEYS.has(key) || key === "language")) {
                applyUiCleanerState();
                if ("cleanerChargingPaidAutoAllow" in changes && Config.config?.cleanerChargingPaidAutoAllow !== false) {
                    triggerLazyPaidChargingSync();
                }
            }
        });
        Config.configLocalListeners.push((changes) => {
            if ("cleanerChargingPaidUpList" in changes) {
                applyUiCleanerState();
            }
        });
    });
}
