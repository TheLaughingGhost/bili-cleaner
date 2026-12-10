import Config from "../config";
import {
    CompiledCleanerPatterns,
    compileAllCleanerPatterns,
    evaluateVideoCard,
    findMatchingPattern,
} from "./cleanerCore";

interface VideoCardQuery {
    video: string;
    duration: string;
    title: string;
    up: string;
}

const VIDEO_QUERY_GROUPS: readonly VideoCardQuery[] = [
    {
        video: "div.video-page-card-small",
        duration: "span.duration",
        title: "p.title",
        up: "span.name",
    },
    {
        video: "div.col_3.col_xs_1_5.col_md_2.col_xl_1_7.mb_x40",
        duration: "span.duration",
        title: ".bili-video-card__info--tit",
        up: "span.bili-video-card__info--author",
    },
];

const CSS_FLAG_MAP: ReadonlyArray<readonly [keyof typeof Config.config, string]> = [
    ["cleanerHideNavApp", "data-bc-hide-nav-app"],
    ["cleanerHideNavMatch", "data-bc-hide-nav-match"],
    ["cleanerHideNavShow", "data-bc-hide-nav-show"],
    ["cleanerHideNavGame", "data-bc-hide-nav-game"],
    ["cleanerHideNavLocation", "data-bc-hide-nav-location"],
    ["cleanerHideSearchPlaceholder", "data-bc-hide-search-placeholder"],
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
];

const CLEANER_CONFIG_KEYS = new Set<string>([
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
]);

let compiledPatterns: CompiledCleanerPatterns = compileAllCleanerPatterns({});
let processedStatuses = new WeakSet<Element>();
let processedVideos = new WeakSet<Element>();
let processedComments = new WeakSet<Element>();
const observedShadowRoots = new WeakSet<ShadowRoot>();

let rootObserver: MutationObserver | null = null;
let fallbackInterval: number | null = null;
let scheduledTimer: number | null = null;
let frameStepperBound = false;

type FrameCallbackVideo = HTMLVideoElement & {
    requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
    cancelVideoFrameCallback?: (handle: number) => void;
};

let activeSeekToken = 0;
let activeFrameCallbackId: number | null = null;
let activeSeekVideo: FrameCallbackVideo | null = null;

function debugLog(message: string, details: Record<string, unknown>): void {
    if (Config.config?.cleanerDebugLog) {
        console.log(`[Bili-Cleaner] ${message}`, details);
    }
}

function resetMemoizedNodes(): void {
    processedStatuses = new WeakSet<Element>();
    processedVideos = new WeakSet<Element>();
    processedComments = new WeakSet<Element>();
}

function observeShadowRoot(shadowRoot: ShadowRoot | null): void {
    if (!shadowRoot || observedShadowRoots.has(shadowRoot)) return;
    observedShadowRoots.add(shadowRoot);
    const observer = new MutationObserver(() => scheduleCleanerPass());
    observer.observe(shadowRoot, { childList: true, subtree: true });
}

function removeComments(): void {
    if (Config.config?.cleanerFilterComments === false) return;
    const containers = document.getElementsByTagName("bili-comments");
    for (let i = 0; i < containers.length; i++) {
        const containerRoot = containers[i].shadowRoot;
        if (!containerRoot) continue;
        observeShadowRoot(containerRoot);

        const threads = containerRoot.querySelectorAll("bili-comment-thread-renderer");
        for (let t = 0; t < threads.length; t++) {
            const thread = threads[t];
            if (processedComments.has(thread)) continue;

            const threadRoot = thread.shadowRoot;
            if (!threadRoot) continue;
            observeShadowRoot(threadRoot);

            const renderers = threadRoot.querySelectorAll("bili-comment-renderer");
            if (renderers.length === 0) continue;

            let removed = false;
            let inspectedAnyContent = false;
            for (let r = 0; r < renderers.length && !removed; r++) {
                const renderRoot = renderers[r].shadowRoot;
                if (!renderRoot) continue;
                const richTexts = renderRoot.querySelectorAll("bili-rich-text");
                for (let k = 0; k < richTexts.length && !removed; k++) {
                    const contentEl = richTexts[k].shadowRoot?.getElementById("contents");
                    const text = contentEl?.textContent?.trim() ?? "";
                    if (!text) continue;
                    inspectedAnyContent = true;
                    const hit = findMatchingPattern(text, compiledPatterns.comment);
                    if (hit) {
                        debugLog("removed comment", { pattern: hit.source, text });
                        thread.remove();
                        removed = true;
                    }
                }
            }

            if (inspectedAnyContent && !removed) {
                processedComments.add(thread);
            }
        }
    }
}

function removeStatuses(): void {
    if (Config.config?.cleanerFilterStatuses === false) return;
    const statuses = document.querySelectorAll("div.bili-dyn-list__item");
    for (let i = 0; i < statuses.length; i++) {
        const status = statuses[i];
        if (processedStatuses.has(status)) continue;

        const text = status.textContent ?? "";
        const hit = findMatchingPattern(text, compiledPatterns.status);
        if (hit) {
            debugLog("removed status", { pattern: hit.source });
            status.remove();
        } else if (text.trim().length > 0) {
            processedStatuses.add(status);
        }
    }
}

function removeVideos(): void {
    const cfg = Config.config;
    if (
        !cfg ||
        (cfg.cleanerFilterShortVideos === false &&
            cfg.cleanerFilterVideoTitles === false &&
            cfg.cleanerFilterUploaders === false)
    ) {
        return;
    }

    for (let g = 0; g < VIDEO_QUERY_GROUPS.length; g++) {
        const query = VIDEO_QUERY_GROUPS[g];
        const cards = document.querySelectorAll(query.video);
        for (let i = 0; i < cards.length; i++) {
            const card = cards[i];
            if (processedVideos.has(card)) continue;

            const durationStr = card.querySelector(query.duration)?.textContent;
            const title = card.querySelector(query.title)?.textContent;
            const upName = card.querySelector(query.up)?.textContent;

            if (!durationStr && !title && !upName) continue;

            const decision = evaluateVideoCard({ durationStr, title, upName }, compiledPatterns, cfg);
            if (decision.shouldRemove) {
                debugLog(`removed video (${decision.reason})`, { detail: decision.detail, title });
                card.remove();
            } else {
                processedVideos.add(card);
            }
        }
    }
}

function runCleanerPass(): void {
    if (!Config.config || Config.config.enableUiCleaner === false) return;
    removeStatuses();
    removeVideos();
    removeComments();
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

function hasAnyDomFilterEnabled(): boolean {
    const cfg = Config.config;
    if (!cfg || cfg.enableUiCleaner === false) return false;
    return Boolean(
        cfg.cleanerFilterComments ||
            cfg.cleanerFilterStatuses ||
            cfg.cleanerFilterShortVideos ||
            cfg.cleanerFilterVideoTitles ||
            cfg.cleanerFilterUploaders
    );
}

function syncCssAttributes(): void {
    const root = document.documentElement;
    if (!root) return;
    const cfg = Config.config;
    const masterEnabled = cfg?.enableUiCleaner !== false;

    for (const [configKey, attrName] of CSS_FLAG_MAP) {
        const active = masterEnabled && cfg?.[configKey] !== false;
        if (active) {
            root.setAttribute(attrName, "on");
        } else {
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
        if (Config.config?.cleanerFrameStepper === false) return;
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (isEditableTarget(e.target)) return;

        let direction = 0;
        if (e.code === "Comma") direction = -1;
        else if (e.code === "Period") direction = 1;
        if (direction === 0) return;

        const wrap = document.querySelector("div.bpx-player-video-wrap");
        const video = (wrap?.querySelector("video") ?? wrap?.children[0]) as FrameCallbackVideo | undefined;
        if (!video || typeof video.pause !== "function") return;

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

export function applyUiCleanerState(): void {
    syncCssAttributes();
    compiledPatterns = compileAllCleanerPatterns(Config.config || {});
    resetMemoizedNodes();

    if (hasAnyDomFilterEnabled()) {
        runCleanerPass();
        if (!rootObserver && document.documentElement) {
            rootObserver = new MutationObserver(() => scheduleCleanerPass());
            rootObserver.observe(document.documentElement, { childList: true, subtree: true });
        }
        // Lightweight fallback solely for lazily hydrated deep Shadow DOM comment trees
        if (fallbackInterval === null) {
            fallbackInterval = window.setInterval(() => {
                if (document.visibilityState === "visible") {
                    removeComments();
                }
            }, 2500);
        }
    } else {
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
    }
}

export function setupUiCleaner(): void {
    setupFrameStepper();
    void Config.ready.then(() => {
        applyUiCleanerState();
        Config.configSyncListeners.push((changes) => {
            if (Object.keys(changes).some((key) => CLEANER_CONFIG_KEYS.has(key))) {
                applyUiCleanerState();
            }
        });
    });
}
