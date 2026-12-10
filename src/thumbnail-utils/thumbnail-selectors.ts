import { PageType } from "../types";

interface ThumbnailSelector {
    containerSelector: string;
    thumbnailSelector: string;
    customLinkSelector?: string;
    customLinkAttribute?: string;
    labelAnchorSelector?: string;
    inShadowRoot?: boolean;
    parentElement?: string;
}

// TODO: support customLinkSelector
const thumbnailSelectors: { [key: string]: ThumbnailSelector } = {
    "dynamicPopup": {
        containerSelector: ".bili-header .right-entry .v-popover-wrap:nth-of-type(3)",
        thumbnailSelector: "a[data-mod=top_right_bar_window_dynamic]",
    },
    "favPopup": {
        containerSelector: ".bili-header .right-entry .v-popover-wrap:nth-of-type(4)",
        thumbnailSelector: "a[data-mod=top_right_bar_window_default_collection]",
    },
    "historyPopup": {
        containerSelector: ".bili-header .right-entry .v-popover-wrap:nth-of-type(5)",
        thumbnailSelector: "a.header-history-card",
    },
    "mainPageRecommendation": {
        containerSelector: ".recommended-container_floor-aside .container",
        thumbnailSelector: ".bili-video-card",
        // Keep the label visible when Bilibili-Evolved hides the original picture.
        labelAnchorSelector: ".bili-video-card__image picture",
    },
    "playerSideRecommendation": {
        containerSelector: ".right-container",
        thumbnailSelector: ".video-page-card-small",
        labelAnchorSelector: ".b-img img"
    },
    "listPlayerSideRecommendation": {
        containerSelector: ".recommend-list-container",
        thumbnailSelector: ".video-card",
    },
    "playerListPod": {
        containerSelector: "div.video-pod",
        thumbnailSelector: "div.pod-item.simple",
        customLinkSelector: ".pod-item.simple",
        customLinkAttribute: "data-key",
        labelAnchorSelector: "div.single-p .stats",
    },
    "playerListPodVideo": {
        containerSelector: "div.video-pod",
        thumbnailSelector: "div.pod-item.normal",
        customLinkSelector: ".pod-item.normal",
        customLinkAttribute: "data-key",
        labelAnchorSelector: "div.single-p img",
    },
    "listPlayerListCard": {
        // TODO: 
        containerSelector: "#playlist-video-action-list-body",
        thumbnailSelector: ".action-list-item",
    },
    "oldSpaceMain": {
        containerSelector: ".s-space .i-pin-v",
        thumbnailSelector: ".i-pin-part",
    },
    "spaceMain": {
        //  2412
        containerSelector: ".space-home",
        thumbnailSelector: ".bili-video-card",
    },
    "oldSpaceUpload": {
        containerSelector: ".s-space",
        thumbnailSelector: ".small-item",
    },
    "spaceUpload": {
        // + 2412
        containerSelector: ".space-main",
        thumbnailSelector: ".bili-video-card",
    },
    "dynamic": {
        containerSelector: ".bili-dyn-list",
        thumbnailSelector: ".bili-dyn-content",
    },
    "channelDynamic": {
        containerSelector: ".bili-dyn-list",
        thumbnailSelector: ".bili-dyn-content",
    },
    "search": {
        containerSelector: ".search-page-wrapper",
        thumbnailSelector: ".bili-video-card",
    },
    "oldHistory": {
        containerSelector: ".list-contain",
        thumbnailSelector: "li.history-record",
        labelAnchorSelector: "a.preview img",
    },
    "history": {
        containerSelector: ".main-content",
        thumbnailSelector: ".history-card",
        labelAnchorSelector: ".bili-cover-card__thumbnail > img",
    },
    "bilibiliGateMainPage": {
        //bilibili Gate
        containerSelector: ".bilibili-gate-video-grid",
        thumbnailSelector: ".bili-video-card",
        labelAnchorSelector: ".bili-video-card__cover > img",
    },
    "bewlybewlyMainPage": {
        //bewlybewly
        parentElement: "#bewly",
        containerSelector: ".bewly-scroll-viewport",
        thumbnailSelector: ".video-card",
        labelAnchorSelector: ".vertical-card-cover img",
        inShadowRoot: true,
    },
    "bewlybewlySearch": {
        //bewlybewly
        parentElement: "#bewly",
        containerSelector: ".search-results-panel",
        thumbnailSelector: ".virtual-item",
        labelAnchorSelector: "img.image-transition",
        inShadowRoot: true,
    },
    "bewlybewlyHistory&WatchLater": {
        //bewlybewly&
        parentElement: "#bewly",
        containerSelector: ".bewly-scroll-viewport",
        thumbnailSelector: "a.group",
        labelAnchorSelector: "section img",
        inShadowRoot: true,
    },
    "bewlybewlyFavorites": {
        //bewlybewly
        parentElement: "#bewly",
        containerSelector: ".video-card-grid-container",
        thumbnailSelector: ".virtual-item",
        labelAnchorSelector: "picture img",
        inShadowRoot: true,
    },
    "bewlybewlyPoppu": {
        //bewlybewly
        parentElement: "#bewly",
        containerSelector: ".top-bar-header__side.top-bar-header__side--right",
        thumbnailSelector: "a.group, main a",
        labelAnchorSelector: "picture img, .group img",
        inShadowRoot: true,
    },
    "festivalPage": {
        containerSelector: ".video-sections",
        thumbnailSelector: ".video-episode-card",
        labelAnchorSelector: ".activity-image-card__image",
    }
};

const commonSelector = ["dynamicPopup", "favPopup", "historyPopup", "bewlybewlyPoppu"];
const pageTypeSepecialSelector: { [key in PageType]: string[] } = {
    [PageType.Main]: ["mainPageRecommendation", "bilibiliGateMainPage", "bewlybewlyMainPage"],
    [PageType.History]: ["history", "bewlybewlyHistory&WatchLater"],
    [PageType.OldHistory]: ["oldHistory"],
    [PageType.Video]: ["playerSideRecommendation", "playerListPod", "playerListPodVideo"],
    [PageType.List]: ["listPlayerSideRecommendation", "listPlayerListCard", "bewlybewlyHistory&WatchLater", "bewlybewlyFavorites"],
    [PageType.Search]: ["search", "bewlybewlySearch"],
    [PageType.Dynamic]: ["dynamic"],
    [PageType.Channel]: ["oldSpaceMain", "spaceMain", "oldSpaceUpload", "spaceUpload", "channelDynamic"],
    [PageType.Message]: [],
    [PageType.Manga]: [],
    [PageType.Anime]: [],
    [PageType.Live]: [],
    [PageType.Opus]: [],
    [PageType.Unknown]: [],
    [PageType.Unsupported]: [],
    [PageType.Embed]: [],
    [PageType.Festival]: ["festivalPage"],
};

const combinedPageTypeSelectors = {};
for (const pageType in pageTypeSepecialSelector) {
    combinedPageTypeSelectors[pageType as PageType] = [
        ...commonSelector,
        ...pageTypeSepecialSelector[pageType as PageType],
    ];
}

export function getThumbnailContainerElements(pageType: PageType): { containerType: string; selector: string }[] {
    return combinedPageTypeSelectors[pageType].map((type: string) => ({
        containerType: type,
        selector: thumbnailSelectors[type].containerSelector,
    }));
}

export function getThumbnailLink(thumbnail: HTMLElement): HTMLElement | null {
    return thumbnail.querySelector("a");
}

export function getThumbnailSelectors(containerType: string) {
    return thumbnailSelectors[containerType].thumbnailSelector;
}

export function getLinkSelectors(containerType: string) {
    return thumbnailSelectors[containerType].customLinkSelector ?? "a[href]";
}

export function getLinkAttribute(containerType: string) {
    return thumbnailSelectors[containerType].customLinkAttribute ?? "href";
}

export function getLabelAnchorSelector(containerType: string) {
    return (
        thumbnailSelectors[containerType].labelAnchorSelector ??
        "div:not(.b-img--face) > picture img:not(.bili-avatar-img), div.bili-cover-card__thumbnail > img"
    );
}

export function isShadowRoot(containerType: string): boolean {
    return thumbnailSelectors[containerType].inShadowRoot ?? false;
}

export function getParentElement(containerType: string): string {
    return thumbnailSelectors[containerType].parentElement ?? null;
}
