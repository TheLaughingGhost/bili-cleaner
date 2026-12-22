import { addCleanupListener } from "../utils/cleanup";
import { sourceId } from "../utils/injectedScriptMessageUtils";
import { logUiLifecycle } from "../utils/logger";
import { getContentApp } from "./app";
import { CONTENT_EVENTS } from "./app/events";
import {
    COMPLETE_SETTLE_DELAY_MS,
    INTERACTIVE_SURFACE_DELAY_MS,
    MAIN_WORLD_SETTLE_FALLBACK_MS,
    RENDERED_APP_SURFACE_SELECTOR,
    resolveSettledPageReadyReason,
} from "./pageReadinessCore";
import { contentState, getPageLoaded } from "./state";

let listening = false;
const pending = new Set<() => void>();

/** One hydration gate for all DOM consumers, including subscribers arriving after the signal. */
export function waitForPageReady(timeout?: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(new Error("Page readiness wait cancelled"));
    if (getPageLoaded()) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const finish = (error?: Error) => {
            clearTimeout(timer);
            off();
            signal?.removeEventListener("abort", cancel);
            pending.delete(cancel);
            if (error) reject(error); else resolve();
        };
        const cancel = () => finish(new Error("Page readiness wait cancelled"));
        const off = getContentApp().bus.on(CONTENT_EVENTS.APP_PAGE_READY, () => finish());
        const timer = timeout === undefined ? undefined : setTimeout(() => finish(new Error("TIMEOUT waiting for page hydration")), timeout);
        pending.add(cancel);
        signal?.addEventListener("abort", cancel, { once: true });
    });
}

export function setupPageLoadingListener(): void {
    if (listening) return;
    listening = true;
    const started = performance.now();
    let completedAt: number | null = document.readyState === "complete" ? started : null;
    let completeTimer: ReturnType<typeof setTimeout> | undefined;
    let mainWorldCompleteTimer: ReturnType<typeof setTimeout> | undefined;
    let mainWorldAlive = false;
    let ssrRootObserver: MutationObserver | null = null;

    const markReady = (reason: string) => {
        if (getPageLoaded()) return;
        ssrRootObserver?.disconnect();
        ssrRootObserver = null;
        contentState.pageLoaded = true;
        logUiLifecycle("pageReady", "ready", {
            action: "resolved",
            reason,
            elapsed: Math.round(performance.now() - started),
        });
        getContentApp().bus.emit(CONTENT_EVENTS.APP_PAGE_READY, { pageLoaded: true }, { source: "pageReadiness" });
    };

    const requestMainWorldReady = () => {
        if (getPageLoaded()) return;
        window.postMessage({ source: sourceId, type: "requestPageReady" }, "/");
    };

    const scheduleCompleteFallbackTimers = () => {
        clearTimeout(completeTimer);
        clearTimeout(mainWorldCompleteTimer);
        completeTimer = setTimeout(checkSettledFallback, COMPLETE_SETTLE_DELAY_MS + 50);
        mainWorldCompleteTimer = setTimeout(checkSettledFallback, MAIN_WORLD_SETTLE_FALLBACK_MS + 50);
    };

    const observeServerRenderedRoot = () => {
        if (getPageLoaded() || ssrRootObserver) return;
        const ssrRoot = document.querySelector('#app[data-server-rendered], [data-server-rendered="true"]');
        if (!ssrRoot) return;
        ssrRootObserver = new MutationObserver(() => {
            if (!ssrRoot.hasAttribute("data-server-rendered")) {
                ssrRootObserver?.disconnect();
                ssrRootObserver = null;
                requestMainWorldReady();
                clearTimeout(completeTimer);
                completeTimer = setTimeout(checkSettledFallback, 150);
            }
        });
        ssrRootObserver.observe(ssrRoot, {
            attributes: true,
            attributeFilter: ["data-server-rendered"],
        });
    };

    const checkSettledFallback = () => {
        if (getPageLoaded()) return;
        const now = performance.now();
        if (document.readyState === "complete" && completedAt === null) {
            completedAt = now;
        }
        const hasServerRenderedRoot = Boolean(
            document.querySelector('#app[data-server-rendered], [data-server-rendered="true"]')
        );
        if (hasServerRenderedRoot) {
            observeServerRenderedRoot();
        }
        const hasNextRoot = Boolean(document.querySelector("#__next, #__NEXT_DATA__"));
        const reason = resolveSettledPageReadyReason({
            elapsedMs: now - started,
            completeElapsedMs: completedAt === null ? null : now - completedAt,
            readyState: document.readyState,
            hasFrameworkRoot: hasNextRoot || Boolean(document.querySelector("#app")),
            hasRenderedAppSurface: Boolean(document.querySelector(RENDERED_APP_SURFACE_SELECTOR)),
            hasServerRenderedRoot,
            hasNextRoot,
            mainWorldAlive,
        });
        if (reason) {
            markReady(reason);
        }
    };

    const onMessage = (event: MessageEvent) => {
        if (event.source !== window || event.data?.source !== sourceId) return;
        if (event.data?.type === "pageReadyPending") {
            mainWorldAlive = true;
            return;
        }
        if (event.data?.type !== "pageReady") return;
        mainWorldAlive = true;
        const details = event.data.details ?? {};
        logUiLifecycle("pageReady", "state", { action: "mainWorldSignal", ...details });
        markReady(details.framework === "next" ? "Next.js hydration signal from MAIN world" : "vue-mount signal from MAIN world");
    };

    const onDomContentLoaded = () => {
        observeServerRenderedRoot();
        requestMainWorldReady();
        checkSettledFallback();
    };

    const onLoad = () => {
        if (completedAt === null) {
            completedAt = performance.now();
        }
        observeServerRenderedRoot();
        requestMainWorldReady();
        scheduleCompleteFallbackTimers();
    };

    window.addEventListener("message", onMessage);
    document.addEventListener("DOMContentLoaded", onDomContentLoaded);
    window.addEventListener("load", onLoad);

    // MAIN may have mounted before this content script was injected/reloaded.
    observeServerRenderedRoot();
    requestMainWorldReady();

    if (completedAt !== null) {
        scheduleCompleteFallbackTimers();
    }
    const interactiveTimer = setTimeout(checkSettledFallback, INTERACTIVE_SURFACE_DELAY_MS + 50);
    const fallbackTimer = setTimeout(checkSettledFallback, 30000);

    addCleanupListener(() => {
        clearTimeout(completeTimer);
        clearTimeout(mainWorldCompleteTimer);
        clearTimeout(interactiveTimer);
        clearTimeout(fallbackTimer);
        ssrRootObserver?.disconnect();
        ssrRootObserver = null;
        window.removeEventListener("message", onMessage);
        document.removeEventListener("DOMContentLoaded", onDomContentLoaded);
        window.removeEventListener("load", onLoad);
        listening = false;
        for (const cancel of pending) cancel();
    });
}
