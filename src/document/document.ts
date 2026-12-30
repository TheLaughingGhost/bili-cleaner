import { readCidReplacementPage } from "./cidReplacementPage";
import { AID, BVID, CID } from "../types";
import { waitFor } from "../utils/";
import { InjectedScriptMessageSend, sourceId } from "../utils/injectedScriptMessageUtils";
import {
    parseVideoResolutionCriteria,
    resolveInitialStateChannelId,
    resolveInitialStateDescription,
    resolveInitialStateVideoId,
    resolveManifestVideoId,
    VideoResolutionCriteria,
} from "../utils/videoTargetCore";
import { getBvid } from "./aidMap";
import { getCidFromBvIdPage, getCidMap } from "./cidListMap";
import { getFrameRate } from "./frameRateUtils";
import { isPageMountReady, readPageMountState } from "./pageMount";
import { observeDynamicAuthors } from "./dynamicAuthors";

type PlayerManifest = { aid: AID | null; cid: CID | null; bvid: BVID | null; p: number };

const sendMessageToContent = (messageData: InjectedScriptMessageSend, payload: unknown): void => {
    window.postMessage(
        {
            source: sourceId,
            type: messageData.responseType,
            id: messageData.id,
            data: payload,
        },
        "/"
    );
};

function readPlayerManifest(): PlayerManifest | null {
    try {
        return window?.player?.getManifest?.() ?? null;
    } catch {
        return null;
    }
}

function readMatchingPlayerManifest(criteria: VideoResolutionCriteria): PlayerManifest | null {
    const manifest = readPlayerManifest();
    if (!manifest) {
        return null;
    }
    if (resolveManifestVideoId(manifest, criteria) === null) {
        return null;
    }
    return manifest;
}

function readInitialStateVideoInfo(criteria: VideoResolutionCriteria = {}): PlayerManifest | null {
    const initialState = window?.__INITIAL_STATE__;
    if (resolveInitialStateVideoId(initialState, criteria) === null) {
        return null;
    }

    const page = Number(new URL(window.location.href).searchParams.get("p") ?? 1);
    return {
        aid: initialState?.aid ?? null,
        cid: initialState?.cid ?? null,
        bvid: initialState?.bvid ?? null,
        p: Number.isFinite(page) && page > 0 ? page : 1,
    };
}

async function getPlayerManifest(timeout = 2500, criteria: VideoResolutionCriteria = {}): Promise<PlayerManifest | null> {
    const existingManifest = readMatchingPlayerManifest(criteria);
    if (existingManifest) {
        return existingManifest;
    }

    try {
        return await waitFor(() => readMatchingPlayerManifest(criteria), timeout, 50);
    } catch {
        const initialStateVideoInfo = readInitialStateVideoInfo(criteria);
        if (initialStateVideoInfo) {
            return initialStateVideoInfo;
        }
        return null;
    }
}

function extractExpectedBvidFromPayload(payload: unknown): string | null {
    if (typeof payload === "string") {
        return payload.trim() || null;
    }
    return parseVideoResolutionCriteria(payload).expectedBvid ?? null;
}

let pageReadyDetails: Record<string, unknown> | null = null;
let checkPageMountNow: (() => boolean) | null = null;

async function windowMessageListener(message: MessageEvent) {
    if (message.source === window && message.data?.source === sourceId && message.data?.type === "requestPageReady") {
        if (pageReadyDetails) {
            window.postMessage({ source: sourceId, type: "pageReady", details: pageReadyDetails }, "/");
        } else if (!checkPageMountNow?.()) {
            window.postMessage({ source: sourceId, type: "pageReadyPending" }, "/");
        }
        return;
    }
    const data: InjectedScriptMessageSend = message.data;
    if (!data || !data?.source) {
        return;
    }
    if (data?.source === sourceId && data?.responseType) {
        if (data.type === "getBvID") {
            const criteria = parseVideoResolutionCriteria(data.payload);
            const liveManifestVideoId = resolveManifestVideoId(readPlayerManifest(), criteria);
            if (liveManifestVideoId) {
                sendMessageToContent(data, liveManifestVideoId);
                return;
            }
            const initialStateVideoId = resolveInitialStateVideoId(window?.__INITIAL_STATE__, criteria);
            sendMessageToContent(data, initialStateVideoId);
        } else if (data.type === "getFrameRate") {
            sendMessageToContent(data, getFrameRate());
        } else if (data.type === "getChannelID") {
            const expectedBvid = extractExpectedBvidFromPayload(data.payload);
            sendMessageToContent(data, resolveInitialStateChannelId(window?.__INITIAL_STATE__, expectedBvid));
        } else if (data.type === "getDescription") {
            const expectedBvid = extractExpectedBvidFromPayload(data.payload);
            sendMessageToContent(data, resolveInitialStateDescription(window?.__INITIAL_STATE__, expectedBvid));
        } else if (data.type === "convertAidToBvid") {
            sendMessageToContent(data, await getBvid(data.payload as string));
        } else if (data.type === "getCidFromBvid") {
            const payload = data.payload as { bvid: BVID; page: number };
            sendMessageToContent(data, await getCidFromBvIdPage(payload.bvid, payload.page));
        } else if (data.type === "getCidMap") {
            sendMessageToContent(data, await getCidMap(data.payload as BVID));
        } else if (data.type === "getCidReplacementPage") {
            sendMessageToContent(data, readCidReplacementPage(data.payload as string));
        } else if (data.type === "getVideoInfoOnplayer") {
            const criteria = parseVideoResolutionCriteria(data.payload);
            sendMessageToContent(data, await getPlayerManifest(2500, criteria));
        }
    }
}

function installHistoryNavigationHook(): void {
    let lastNotifiedUrl = window.location.href;
    const notifyIfUrlChanged = () => {
        const nextUrl = window.location.href;
        if (nextUrl === lastNotifiedUrl) {
            return;
        }
        lastNotifiedUrl = nextUrl;
        window.postMessage(
            {
                source: "sponsorblock",
                type: "navigation",
                url: nextUrl,
            },
            "/"
        );
    };

    const rawPushState = window.history.pushState;
    if (typeof rawPushState === "function") {
        window.history.pushState = function (...args: Parameters<History["pushState"]>) {
            const result = Reflect.apply(rawPushState, this, args);
            notifyIfUrlChanged();
            return result;
        };
    }

    const rawReplaceState = window.history.replaceState;
    if (typeof rawReplaceState === "function") {
        window.history.replaceState = function (...args: Parameters<History["replaceState"]>) {
            const result = Reflect.apply(rawReplaceState, this, args);
            notifyIfUrlChanged();
            return result;
        };
    }

    window.addEventListener("popstate", notifyIfUrlChanged);
}

/**
 * Detect Vue mounting or Next.js root hydration, then notify the content script.
 */
function detectPageMountAndNotify(): void {
    const t0 = performance.now();
    let checkCount = 0;

    const notifyPageReady = (details: Record<string, unknown>) => {
        pageReadyDetails = details;
        // Populate whitelist IDs before content consumers receive pageReady.
        if (["t.bilibili.com", "space.bilibili.com"].includes(window.location.hostname)) {
            observeDynamicAuthors();
        }
        window.postMessage(
            {
                source: sourceId,
                type: "pageReady",
                details,
            },
            "/"
        );
    };

    const tryDetectNow = (): boolean => {
        if (pageReadyDetails) {
            return true;
        }
        checkCount++;
        const state = readPageMountState();
        const elapsed = Math.round(performance.now() - t0);
        if (isPageMountReady(state)) {
            notifyPageReady({
                stage: "main/pageReadyDetected",
                ...state,
                framework: state.next ? "next" : "vue",
                elapsed,
                checkCount,
                readyState: document.readyState,
            });
            return true;
        }
        return false;
    };

    checkPageMountNow = tryDetectNow;

    const check = () => {
        if (tryDetectNow()) {
            return;
        }

        const elapsed = Math.round(performance.now() - t0);
        if (elapsed >= 30000 && !document.querySelector("#app, #__next, #__NEXT_DATA__")) {
            return;
        }

        // Keep waiting on known framework roots: elapsed time cannot prove hydration.
        setTimeout(check, elapsed >= 30000 ? 250 : 100);
    };

    check();
}

const DOCUMENT_INIT_KEY = "__bcDocumentMainInitialized";

function init(): void {
    if (Reflect.get(window, DOCUMENT_INIT_KEY)) {
        return;
    }
    Reflect.set(window, DOCUMENT_INIT_KEY, true);
    window.addEventListener("message", windowMessageListener);
    installHistoryNavigationHook();
    window.postMessage({ source: sourceId, type: "pageReadyPending" }, "/");
    detectPageMountAndNotify();
}

init();
