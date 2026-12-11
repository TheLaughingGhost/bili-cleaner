import Config from "../config";
import {
    CompiledCleanerPatterns,
    compileAllCleanerPatterns,
    evaluateVideoCard,
    extractDurationFromCandidates,
    findMatchingPattern,
} from "./cleanerCore";

const FILTERED_ATTR = "data-bc-filtered";
const FILTERED_KIND_ATTR = "data-bc-filtered-kind";

const OUTER_VIDEO_CARD_SELECTOR =
    "div.upload-video-card, div.feed-card, div.col_3.col_xs_1_5.col_md_2.col_xl_1_7.mb_x40, div.video-page-card-small, li.small-item, div.small-item";
const STANDALONE_VIDEO_CARD_SELECTOR = "div.bili-video-card, div.video-card";

const DIRECT_DURATION_SELECTOR = "span.duration, .bili-video-card__stats__duration, span.length, .duration";
const COVER_STAT_SELECTOR = ".bili-cover-card__stat";
const TITLE_SELECTOR = ".bili-video-card__title, .bili-video-card__info--tit, p.title, a.title, .title";
const TAG_SELECTOR = ".bili-cover-card__tag, .bili-video-card__info--icon-text, .charge-tag";
const UPLOADER_SELECTOR = "span.bili-video-card__info--author, .bili-video-card__author, span.name, .up-name, .author";
const SPACE_OWNER_SELECTOR = ".upinfo-detail__top .nickname, #h-name";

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
let processedStatusFingerprints = new WeakMap<Element, string>();
let processedVideoFingerprints = new WeakMap<Element, string>();
let processedCommentFingerprints = new WeakMap<Element, string>();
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
    processedStatusFingerprints = new WeakMap<Element, string>();
    processedVideoFingerprints = new WeakMap<Element, string>();
    processedCommentFingerprints = new WeakMap<Element, string>();
}

function setElementFiltered(el: Element, hidden: boolean, kind: "video" | "status" | "comment", shadowHost = false): void {
    if (hidden) {
        if (el.getAttribute(FILTERED_ATTR) !== "on") {
            el.setAttribute(FILTERED_ATTR, "on");
            el.setAttribute(FILTERED_KIND_ATTR, kind);
        }
        if (shadowHost && el instanceof HTMLElement) {
            el.hidden = true;
            el.style.setProperty("display", "none", "important");
        }
    } else if (el.hasAttribute(FILTERED_ATTR)) {
        el.removeAttribute(FILTERED_ATTR);
        el.removeAttribute(FILTERED_KIND_ATTR);
        if (shadowHost && el instanceof HTMLElement) {
            el.hidden = false;
            el.style.removeProperty("display");
        }
    }
}

function clearFilteredKind(kind: "video" | "status" | "comment"): void {
    if (kind === "comment") {
        const containers = document.getElementsByTagName("bili-comments");
        for (let i = 0; i < containers.length; i++) {
            const root = containers[i].shadowRoot;
            if (!root) continue;
            const marked = root.querySelectorAll(`[${FILTERED_ATTR}="on"]`);
            for (let j = 0; j < marked.length; j++) {
                setElementFiltered(marked[j], false, "comment", true);
            }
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
}

function observeShadowRoot(shadowRoot: ShadowRoot | null): void {
    if (!shadowRoot || observedShadowRoots.has(shadowRoot)) return;
    observedShadowRoots.add(shadowRoot);
    const observer = new MutationObserver(() => scheduleCleanerPass());
    observer.observe(shadowRoot, { childList: true, subtree: true });
}

function removeComments(): void {
    if (Config.config?.cleanerFilterComments === false) {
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

            let matched: RegExp | null = null;
            for (let j = 0; j < texts.length; j++) {
                const hit = findMatchingPattern(texts[j], compiledPatterns.comment);
                if (hit) {
                    matched = hit;
                    break;
                }
            }

            if (matched) {
                debugLog("filtered comment", { pattern: matched.source, text: texts[0] });
                setElementFiltered(thread, true, "comment", true);
            } else {
                setElementFiltered(thread, false, "comment", true);
            }
        }
    }
}

function removeStatuses(): void {
    if (Config.config?.cleanerFilterStatuses === false) {
        clearFilteredKind("status");
        return;
    }
    const statuses = document.querySelectorAll("div.bili-dyn-list__item");
    for (let i = 0; i < statuses.length; i++) {
        const status = statuses[i];
        const text = status.textContent ?? "";
        const trimmed = text.trim();
        if (!trimmed) continue;

        if (processedStatusFingerprints.get(status) === trimmed) continue;
        processedStatusFingerprints.set(status, trimmed);

        const hit = findMatchingPattern(trimmed, compiledPatterns.status);
        if (hit) {
            debugLog("filtered status", { pattern: hit.source });
            setElementFiltered(status, true, "status");
        } else {
            setElementFiltered(status, false, "status");
        }
    }
}

function collectVideoCards(): Element[] {
    const seen = new Set<Element>();
    const cards: Element[] = [];

    const outerMatches = document.querySelectorAll(OUTER_VIDEO_CARD_SELECTOR);
    for (let i = 0; i < outerMatches.length; i++) {
        const el = outerMatches[i];
        if (!seen.has(el)) {
            seen.add(el);
            cards.push(el);
        }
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

function getSpaceOwnerName(): string | null {
    if (typeof window === "undefined" || window.location?.hostname !== "space.bilibili.com") {
        return null;
    }
    const ownerEl = document.querySelector(SPACE_OWNER_SELECTOR);
    const name = ownerEl?.textContent?.trim();
    return name || null;
}

function extractCardUploader(card: Element, spaceOwnerName: string | null): string | null {
    const upEl = card.querySelector(UPLOADER_SELECTOR);
    const cardUp = upEl?.textContent?.trim();
    if (cardUp) return cardUp;
    return spaceOwnerName;
}

function removeVideos(): void {
    const cfg = Config.config;
    if (
        !cfg ||
        (cfg.cleanerFilterShortVideos === false &&
            cfg.cleanerFilterVideoTitles === false &&
            cfg.cleanerFilterUploaders === false)
    ) {
        clearFilteredKind("video");
        return;
    }

    const spaceOwnerName = getSpaceOwnerName();
    const cards = collectVideoCards();

    for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const durationStr = extractCardDuration(card);
        const title = extractCardTitle(card);
        const tagsText = extractCardTags(card);
        const upName = extractCardUploader(card, spaceOwnerName);

        if (!durationStr && !title && !tagsText && !upName) continue;

        const fingerprint = `${durationStr ?? ""}\0${title ?? ""}\0${tagsText ?? ""}\0${upName ?? ""}`;
        if (processedVideoFingerprints.get(card) === fingerprint) continue;
        processedVideoFingerprints.set(card, fingerprint);

        const decision = evaluateVideoCard({ durationStr, title, tagsText, upName }, compiledPatterns, cfg);
        if (decision.shouldRemove) {
            debugLog(`filtered video (${decision.reason})`, { detail: decision.detail, title, tagsText });
            setElementFiltered(card, true, "video");
        } else {
            setElementFiltered(card, false, "video");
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

function isPlayerInternalMutation(record: MutationRecord): boolean {
    const target = record.target;
    const el = target instanceof Element ? target : target.parentElement;
    return Boolean(el?.closest("#bilibili-player, .bpx-player-container"));
}

export function applyUiCleanerState(): void {
    syncCssAttributes();
    compiledPatterns = compileAllCleanerPatterns(Config.config || {});
    resetMemoizedNodes();

    if (hasAnyDomFilterEnabled()) {
        runCleanerPass();
        if (!rootObserver && document.documentElement) {
            rootObserver = new MutationObserver((records) => {
                if (records.some((r) => !isPlayerInternalMutation(r))) {
                    scheduleCleanerPass();
                }
            });
            rootObserver.observe(document.documentElement, {
                childList: true,
                subtree: true,
                characterData: true,
                attributes: true,
                attributeFilter: ["title", "href"],
            });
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
        clearAllFilteredElements();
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
