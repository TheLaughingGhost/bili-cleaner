import Config from "../config";
import { getContentApp } from "../content/app";
import { CONTENT_EVENTS } from "../content/app/events";
import { checkPageForNewThumbnails } from "../thumbnail-utils/thumbnailManagement";
import { BVID, CID, NewVideoID, PageType } from "../types";
import { waitFor } from "./";
import { addCleanupListener, setupCleanupListener } from "./cleanup";
import { isVisible, waitForElement } from "./dom";
import { getActivePlayerVideo } from "./pageUtils";
import { getPropertyFromWindow } from "./injectedScriptMessageUtils";
import { logUiLifecycle } from "./logger";
import { getBilibiliVideoID, stripBilibiliLocalePrefix } from "./parseVideoID";
import { injectScript } from "./scriptInjector";
import { parseBvidAndCidFromVideoId } from "./videoIdUtils";
import { extractVideoTargetFromUrl } from "./videoTargetCore";

export type ChannelID = string & { __channelID: never };
export enum ChannelIDStatus {
    Fetching,
    Found,
    Failed,
}
export interface ChannelIDInfo {
    id: ChannelID | null;
    status: ChannelIDStatus;
}

const embedTitleSelector = "h1.video-title";

let video: HTMLVideoElement | null = null;
let videoMutationObserver: MutationObserver | null = null;
let videoMutationListenerElement: HTMLElement | null = null;

let videoID: NewVideoID | null = null;
let pageType: PageType = PageType.Unknown;
let pageUrl = "";
let currentPlaybackRouteKey = "";
let activeRouteChangeToken = 0;
let inFlightRouteKey: string | null = null;
let inFlightRoutePromise: Promise<boolean> | null = null;
let channelIDInfo: ChannelIDInfo = {
    status: ChannelIDStatus.Fetching,
    id: null,
};
let waitingForChannelID = false;
let frameRate = 30;

interface VideoIDChangeOptions {
    url?: string;
    clearVideoOnNull?: boolean;
    source?: string;
}

const videoIDPageTypes = [PageType.Video, PageType.List, PageType.Festival, PageType.Anime, PageType.Embed];

function pageTypeSupportsVideoID(type: PageType): boolean {
    return videoIDPageTypes.includes(type);
}

export function hasStaleVideoForCurrentUrl(url = document.URL): boolean {
    if (!videoID) {
        return false;
    }
    const nextPageType = getPageTypeFromUrl(url);
    if (!pageTypeSupportsVideoID(nextPageType)) {
        return true;
    }
    const target = extractVideoTargetFromUrl(url, window.location.origin);
    const activeBvid = getBvID();
    if (target.expectedBvid && activeBvid && target.expectedBvid !== activeBvid) {
        return true;
    }
    if (currentPlaybackRouteKey !== "" && target.routeKey !== currentPlaybackRouteKey) {
        return true;
    }
    return false;
}

export function ensureVideoMatchesCurrentUrl(source = "utils/video.ensureVideoMatchesCurrentUrl"): boolean {
    if (!hasStaleVideoForCurrentUrl(document.URL)) {
        return true;
    }
    void handleRouteChange(document.URL, source);
    return false;
}

export function setupVideoModule() {
    const offMetadata = getContentApp().bus.on(CONTENT_EVENTS.PLAYER_VIDEO_READY, ({ video: readyVideo }) => {
        if (readyVideo !== getVideo()) {
            return;
        }
        if (
            readyVideo.readyState >= HTMLMediaElement.HAVE_METADATA ||
            !videoID ||
            !getCid() ||
            hasStaleVideoForCurrentUrl()
        ) {
            void checkIfNewVideoID();
        }
    });
    const offDuration = getContentApp().bus.on(CONTENT_EVENTS.PLAYER_DURATION_CHANGED, ({ video: durationVideo }) => {
        if (durationVideo === getVideo() && (!videoID || !getCid() || hasStaleVideoForCurrentUrl())) {
            void checkIfNewVideoID();
        }
    });
    const offPlaying = getContentApp().bus.on(CONTENT_EVENTS.PLAYER_PLAYING, ({ video: playingVideo }) => {
        if (playingVideo === getVideo() && (!videoID || !getCid() || hasStaleVideoForCurrentUrl())) {
            void checkIfNewVideoID();
        }
    });
    addCleanupListener(offMetadata);
    addCleanupListener(offDuration);
    addCleanupListener(offPlaying);
    setupCleanupListener();
    logUiLifecycle("video", "state", {
        action: "setupModule",
        url: window.location.href,
    });

    void handleRouteChange(document.URL, "utils/video.setupVideoModule");

    addPageListeners();

    const popstateListener = () => {
        void handleRouteChange(document.URL, "utils/video.popstate");
    };
    window.addEventListener("popstate", popstateListener);
    addCleanupListener(() => {
        window.removeEventListener("popstate", popstateListener);
    });

    // Register listener for URL change via Navigation API
    const navigationApiAvailable = "navigation" in window;
    if (navigationApiAvailable) {
        const navigationListener = (e: Event) => {
            const destination = Reflect.get(e, "destination");
            const destinationUrl =
                typeof destination === "object" && destination !== null ? Reflect.get(destination, "url") : undefined;
            const nextUrl = typeof destinationUrl === "string" && destinationUrl ? destinationUrl : document.URL;
            void handleRouteChange(nextUrl, "utils/video.navigation");
        };
        window.navigation?.addEventListener("navigate", navigationListener);

        addCleanupListener(() => {
            window.navigation?.removeEventListener("navigate", navigationListener);
        });
    }
    // Record availability of Navigation API
    if (Config.local!.navigationApiAvailable !== navigationApiAvailable) {
        Config.local!.navigationApiAvailable = navigationApiAvailable;
        Config.forceLocalUpdate("navigationApiAvailable");
    }

    setupVideoMutationListener();

    addCleanupListener(() => {
        if (videoMutationObserver) {
            videoMutationObserver.disconnect();
            videoMutationObserver = null;
            videoMutationListenerElement = null;
        }
    });
}

export async function checkIfNewVideoID(): Promise<boolean> {
    if (hasStaleVideoForCurrentUrl(document.URL)) {
        return await handleRouteChange(document.URL, "utils/video.checkIfNewVideoID.routeMismatch");
    }
    const id = await getBilibiliVideoID();

    if (id === videoID) {
        return false;
    }
    return await videoIDChange(id, { source: "utils/video.checkIfNewVideoID" });
}

export async function checkVideoIDChange(): Promise<boolean> {
    if (hasStaleVideoForCurrentUrl(document.URL)) {
        return await handleRouteChange(document.URL, "utils/video.checkVideoIDChange.routeMismatch");
    }
    const id = await getBilibiliVideoID();

    return await videoIDChange(id, { source: "utils/video.checkVideoIDChange" });
}

async function handleRouteChange(url: string, source: string): Promise<boolean> {
    const nextPageType = updatePageContext(url, source);
    const supportsVideo = pageTypeSupportsVideoID(nextPageType);
    const target = extractVideoTargetFromUrl(url, window.location.origin);
    const nextRouteKey = supportsVideo ? target.routeKey : "";

    if (inFlightRoutePromise !== null && inFlightRouteKey === nextRouteKey) {
        return await inFlightRoutePromise;
    }

    const previousVideoId = videoID;
    const previousCid = getCid();
    const previousBvid = getBvID();
    const routeChanged =
        previousVideoId !== null &&
        (!supportsVideo ||
            Boolean(target.expectedBvid && previousBvid && target.expectedBvid !== previousBvid) ||
            (currentPlaybackRouteKey !== "" && nextRouteKey !== currentPlaybackRouteKey));

    const token = ++activeRouteChangeToken;
    currentPlaybackRouteKey = nextRouteKey;

    if (routeChanged) {
        // Immediately disarm previous video's fragments before awaiting async CID/manifest resolution.
        resetValues();
    }

    const run = async (): Promise<boolean> => {
        const resolvedId = supportsVideo
            ? await getBilibiliVideoID(url, {
                  excludeCid: routeChanged && !target.expectedBvid ? previousCid : null,
              })
            : null;

        if (token !== activeRouteChangeToken) {
            return false;
        }

        return await videoIDChange(resolvedId, {
            url,
            clearVideoOnNull: !supportsVideo,
            source,
        });
    };

    inFlightRouteKey = nextRouteKey;
    const pending = run().finally(() => {
        if (inFlightRoutePromise === pending) {
            inFlightRoutePromise = null;
            inFlightRouteKey = null;
        }
    });
    inFlightRoutePromise = pending;
    return await pending;
}

async function videoIDChange(id: NewVideoID | null, options: VideoIDChangeOptions = {}): Promise<boolean> {
    const targetUrl = options.url ?? document.URL;
    const nextPageType = updatePageContext(targetUrl, options.source ?? "utils/video.videoIDChange");
    const clearVideoOnNull = options.clearVideoOnNull ?? !pageTypeSupportsVideoID(nextPageType);
    logUiLifecycle("video", "state", {
        action: "videoIDChangeIncoming",
        previousVideoID: videoID,
        nextVideoID: id,
        pageType: getPageType(),
        clearVideoOnNull,
        videoVisible: isVisible(video),
        video,
    });

    // don't switch to invalid value
    if (!id && videoID && !clearVideoOnNull) {
        logUiLifecycle("video", "state", {
            action: "videoIDChangeIgnoredInvalid",
            previousVideoID: videoID,
            pageType: getPageType(),
        });
        return false;
    }

    // Refresh content even when ID didn't change (e.g. URL params removed) so segments/UI update
    if ([PageType.Festival, PageType.Anime].includes(getPageType())) {
        getContentApp().bus.emit(CONTENT_EVENTS.VIDEO_ID_CHANGED, { videoID: id }, { source: "utils/video.videoIDChange.refresh" });
    }
    // Element replacement/visibility is handled separately from video identity.
    if (videoID === id) {
        logUiLifecycle("video", "state", {
            action: "videoIDChangeIgnoredSameId",
            videoID: id,
            hasVideo: Boolean(video),
            videoVisible: isVisible(video),
        });
        return false;
    }

    // Make sure the video is still visible
    if (!isVisible(video)) {
        logUiLifecycle("video", "wait", {
            action: "refreshAttachmentsRequested",
            target: "video",
            reason: "videoNotVisible",
            video,
        });
        void refreshVideoAttachments("videoIDChange");
    }

    resetValues();
    videoID = id;

    if (!id) {
        if (clearVideoOnNull) {
            currentPlaybackRouteKey = "";
        }
        return true;
    }

    currentPlaybackRouteKey = extractVideoTargetFromUrl(targetUrl, window.location.origin).routeKey;

    // Wait for options to be ready
    await Config.ready;
    if (videoID !== id) {
        return true;
    }

    // Update whitelist data when the video data is loaded
    void whitelistCheck();

    logUiLifecycle("video", "state", {
        action: "videoIDChangeEmitting",
        videoID: id,
        pageType: getPageType(),
    });
    getContentApp().bus.emit(CONTENT_EVENTS.VIDEO_ID_CHANGED, { videoID: id }, { source: "utils/video.videoIDChange" });

    return true;
}

function resetValues() {
    getContentApp().bus.emit(CONTENT_EVENTS.VIDEO_RESET_REQUESTED, { reason: "videoIDChange" }, { source: "utils/video.resetValues" });

    videoID = null;
    channelIDInfo = {
        status: ChannelIDStatus.Fetching,
        id: null,
    };

    // Reset the last media session link
    window.postMessage(
        {
            type: "sb-reset-media-session-link",
            videoID: null,
        },
        "/"
    );
}

// Checks if this channel is whitelisted, validated against the active video's BVID
export async function whitelistCheck() {
    const checkForVideoId = videoID;
    const expectedBvid = getBvID();
    waitingForChannelID = true;

    const channelID = await getPropertyFromWindow<ChannelID>(
        {
            sendType: "getChannelID",
            responseType: "returnChannelID",
        },
        expectedBvid ? { expectedBvid } : undefined
    );

    if (videoID !== checkForVideoId) {
        return;
    }

    let nextChannelInfo: ChannelIDInfo;
    if (channelID) {
        nextChannelInfo = {
            id: channelID,
            status: ChannelIDStatus.Found,
        };
    } else {
        // Fallback to watch-page UP card link
        const channelNameCard = await Promise.race([
            waitForElement("div.membersinfo-upcard > a.avatar"),
            waitForElement("a.up-name"),
        ]);
        if (videoID !== checkForVideoId) {
            return;
        }
        const channelIDFallback = channelNameCard
            ?.getAttribute("href")
            ?.match(/(?:space\.bilibili\.com\/)([1-9][0-9]{0,11})/)?.[1];

        if (channelIDFallback) {
            nextChannelInfo = {
                status: ChannelIDStatus.Found,
                id: channelIDFallback as ChannelID,
            };
        } else {
            nextChannelInfo = {
                status: ChannelIDStatus.Failed,
                id: null,
            };
        }
    }

    channelIDInfo = nextChannelInfo;
    waitingForChannelID = false;
    getContentApp().bus.emit(
        CONTENT_EVENTS.VIDEO_CHANNEL_RESOLVED,
        { channelIDInfo },
        { source: "utils/video.whitelistCheck" }
    );
}

export function getPageTypeFromUrl(url = document.URL): PageType {
    let nextPageType = PageType.Unknown;

    const urlObject = new URL(url);
    if (urlObject.hostname === "www.bilibili.com") {
        const normalizedPath = stripBilibiliLocalePrefix(urlObject.pathname);
        if (normalizedPath.startsWith("/video/")) {
            nextPageType = PageType.Video;
        } else if (normalizedPath.startsWith("/list/")) {
            nextPageType = PageType.List;
        } else if (normalizedPath.startsWith("/festival/")) {
            nextPageType = PageType.Festival;
        } else if (normalizedPath.startsWith("/history")) {
            nextPageType = PageType.History;
        } else if (normalizedPath.startsWith("/account/history")) {
            nextPageType = PageType.OldHistory;
        } else if (normalizedPath.startsWith("/bangumi/")) {
            nextPageType = PageType.Anime;
        } else if (normalizedPath.startsWith("/opus/")) {
            nextPageType = PageType.Opus;
        } else if (normalizedPath === "/" && urlObject.searchParams.get("page") === "SearchResults") {
            //BewlyBewly & BewlyCat
            nextPageType = PageType.Search;
        } else if (normalizedPath === "/" && urlObject.searchParams.get("page") === "History") {
            //BewlyBewly & BewlyCat
            nextPageType = PageType.History;
        } else if (normalizedPath === "/" && urlObject.searchParams.get("page") === "WatchLater") {
            //BewlyBewly & BewlyCat
            nextPageType = PageType.List;
        } else if (normalizedPath === "/" && urlObject.searchParams.get("page") === "Favorites") {
            //BewlyBewly & BewlyCat
            nextPageType = PageType.List;
        } else {
            nextPageType = PageType.Main;
        }
    } else if (urlObject.hostname === "search.bilibili.com") {
        nextPageType = PageType.Search;
    } else if (urlObject.hostname === "t.bilibili.com") {
        nextPageType = PageType.Dynamic;
    } else if (urlObject.hostname === "space.bilibili.com") {
        nextPageType = PageType.Channel;
    } else if (urlObject.hostname === "message.bilibili.com") {
        if (urlObject.pathname === "/pages/nav/header_sync") {
            nextPageType = PageType.Unsupported;
        } else {
            nextPageType = PageType.Message;
        }
    } else if (urlObject.hostname === "manga.bilibili.com") {
        nextPageType = PageType.Manga;
    } else if (urlObject.hostname === "live.bilibili.com") {
        nextPageType = PageType.Live;
    }
    return nextPageType;
}

function setPageContext(nextPageType: PageType, url: string, source: string): PageType {
    const previousPageType = pageType;
    const previousUrl = pageUrl;

    pageType = nextPageType;
    pageUrl = url;

    if (previousPageType !== pageType || previousUrl !== pageUrl) {
        logUiLifecycle("page", "state", {
            action: "contextChanged",
            previousPageType,
            pageType,
            previousUrl,
            url,
            source,
        });

        try {
            getContentApp().bus.emit(
                CONTENT_EVENTS.PAGE_CONTEXT_CHANGED,
                {
                    pageType,
                    previousPageType,
                    url: pageUrl,
                    previousUrl,
                },
                { source }
            );
        } catch (error) {
            // Content app may not exist in isolated unit tests or very early module evaluation.
        }
    }

    return pageType;
}

export function updatePageContext(url = document.URL, source = "utils/video.updatePageContext"): PageType {
    return setPageContext(getPageTypeFromUrl(url), url, source);
}

export function detectPageType(url = document.URL): PageType {
    return updatePageContext(url, "utils/video.detectPageType");
}

function setupVideoMutationListener(): void {
    const videoContainer = getActivePlayerVideo()?.closest<HTMLElement>(".bpx-player-video-wrap") ?? null;
    if (videoContainer === videoMutationListenerElement) return;

    videoMutationObserver?.disconnect();
    videoMutationListenerElement = videoContainer;
    if (!videoContainer) return;

    videoMutationObserver = new MutationObserver(() => {
        void refreshVideoAttachments("mutationObserver");
    });
    logUiLifecycle("video", "attach", {
        action: "mutationListenerAttached",
        videoContainer,
    });
    videoMutationObserver.observe(videoContainer, {
        attributes: true,
        childList: true,
        subtree: true,
    });
}

const waitingForVideoListeners: Array<(video: HTMLVideoElement) => void> = [];
export function waitForVideo(): Promise<HTMLVideoElement> {
    if (video) return Promise.resolve(video);

    return new Promise((resolve) => {
        waitingForVideoListeners.push(resolve);
    });
}

// Used only for embeds to wait until the url changes
let embedLastUrl = "";
let waitingForEmbed = false;

async function refreshVideoAttachments(trigger = "unknown"): Promise<void> {
    const newVideo = getActivePlayerVideo();
    if (!newVideo || video === newVideo) return;

    video = newVideo;
    void updateFrameRate();
    logUiLifecycle("video", "state", {
        action: "attachmentsChanged",
        trigger,
        video,
    });
    getContentApp().bus.emit(
        CONTENT_EVENTS.VIDEO_ELEMENT_CHANGED,
        { video },
        { source: "utils/video.refreshVideoAttachments" }
    );
    waitingForVideoListeners.forEach((l) => l(newVideo));
    waitingForVideoListeners.length = 0;

    setupVideoMutationListener();

    if (document.URL.includes("/embed/")) {
        if (waitingForEmbed) {
            return;
        }
        waitingForEmbed = true;

        const waiting = waitForElement(embedTitleSelector).then((e) =>
            waitFor(
                () => e,
                undefined,
                undefined,
                (e) => e.getAttribute("href") !== embedLastUrl && !!e.getAttribute("href") && !!e.textContent
            )
        );

        void waiting.catch(() => (waitingForEmbed = false));
        void waiting
            .then((e) => (embedLastUrl = e.getAttribute("href")!))
            .then(() => (waitingForEmbed = false))
            .then(() => getBilibiliVideoID())
            .then((id) => videoIDChange(id, { source: "utils/video.refreshVideoAttachments.embed" }));
    } else {
        void videoIDChange(await getBilibiliVideoID(), { source: "utils/video.refreshVideoAttachments" });
    }
}

function windowListenerHandler(event: MessageEvent): void {
    const data = event.data;
    if (!data || typeof data !== "object") {
        return;
    }
    const dataType = data.type;

    if (data.source !== "sponsorblock") {
        return;
    }

    if (dataType === "navigation") {
        const routeUrl = typeof data.url === "string" && data.url ? data.url : document.URL;
        if (data.pageType && Object.values(PageType).includes(data.pageType)) {
            setPageContext(data.pageType, routeUrl, "utils/video.windowNavigation");
        } else {
            updatePageContext(routeUrl, "utils/video.windowNavigation");
        }

        if (data.videoID) {
            if (data.channelID) {
                channelIDInfo = {
                    id: data.channelID,
                    status: ChannelIDStatus.Found,
                };

                if (!waitingForChannelID) {
                    void whitelistCheck();
                }
            }

            void videoIDChange(data.videoID, {
                url: routeUrl,
                source: "utils/video.windowNavigation",
            });
        } else {
            void handleRouteChange(routeUrl, "utils/video.windowNavigation");
        }
    } else if (dataType === "data" && data.videoID) {
        void videoIDChange(data.videoID, { source: "utils/video.windowData" });
    } else if (dataType === "newElement") {
        checkPageForNewThumbnails();
    }
}

function addPageListeners(): void {
    if (chrome.runtime.getManifest().manifest_version === 2) {
        injectScript(chrome.runtime.getURL("js/document.js"));
    }

    window.addEventListener("message", windowListenerHandler);

    addCleanupListener(() => {
        window.removeEventListener("message", windowListenerHandler);
    });
}

export async function updateFrameRate(): Promise<number> {
    frameRate = await getPropertyFromWindow<number>({
        sendType: "getFrameRate",
        responseType: "returnFrameRate",
    }).catch(() => {
        // fall back to 30 fps
        return 30;
    });
    if (!frameRate || frameRate < 1) {
        frameRate = 30;
    }
    return frameRate;
}

export function getVideo(): HTMLVideoElement | null {
    // Non-playback pages must not create media waiters or request player properties.
    const currentVideo = getActivePlayerVideo();
    if (!currentVideo) return null;

    setupVideoMutationListener();
    // Node identity already deduplicates discovery. Throttling here can strand
    // readiness on a detached video after the whole player is replaced.
    if (currentVideo !== video) void refreshVideoAttachments("getVideo");
    return video;
}

export function getBvID(): BVID | null {
    return parseBvidAndCidFromVideoId(videoID).bvId;
}

export function getCid(): CID | null {
    return parseBvidAndCidFromVideoId(videoID).cid;
}

export function getVideoID(): NewVideoID | null {
    return videoID;
}

export function getFrameRate(): number {
    return frameRate;
}

export function getWaitingForChannelID(): boolean {
    return waitingForChannelID;
}

export function getChannelIDInfo(): ChannelIDInfo {
    return channelIDInfo;
}

export function getPageType(): PageType {
    return pageType;
}
