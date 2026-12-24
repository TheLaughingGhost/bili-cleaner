import type { SponsorTime } from "../types";
import type { EffectiveTheme, ThemeMode } from "../utils/theme";

function assertNever(value: never): never {
    throw new Error(`Unhandled case: ${String(value)}`);
}

function normalizeThemeModeLocal(themeMode: unknown, darkMode?: unknown): ThemeMode {
    if (themeMode === "system" || themeMode === "light" || themeMode === "dark") {
        return themeMode;
    }
    return darkMode === false ? "light" : "system";
}

export const VIDEO_FRAGMENT_PANEL_ID = "bcVideoFragmentPanel";
export const STANDALONE_PREVIEW_PADDING_SECONDS = 3;
export const HOLD_REPEAT_INITIAL_DELAY_MS = 350;
export const HOLD_REPEAT_FRAME_INTERVAL_MS = 80;
export const HOLD_REPEAT_SECOND_INTERVAL_MS = 130;

export type SubmitStatus = "idle" | "submitting" | "failed";
export type PanelDrawerTab = "none" | "drafts" | "segments" | "chapters" | "import";
export type SidebarLayoutMode = "normal" | "wide";
export type FragmentActionKind = "skip" | "mute" | "full" | "poi";
export type StandalonePreviewPhase = "lead-in" | "inside" | "lead-out" | "ended";

export interface HoldRepeatScheduler {
    setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
    clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
    setInterval: (fn: () => void, ms: number) => ReturnType<typeof setInterval>;
    clearInterval: (id: ReturnType<typeof setInterval>) => void;
}

export interface HoldRepeatController {
    start: (step: () => void, repeatIntervalMs: number) => void;
    stop: () => void;
    isActive: () => boolean;
}

export function createHoldRepeatController(options?: {
    initialDelayMs?: number;
    scheduler?: HoldRepeatScheduler;
}): HoldRepeatController {
    const initialDelayMs = options?.initialDelayMs ?? HOLD_REPEAT_INITIAL_DELAY_MS;
    const scheduler: HoldRepeatScheduler = options?.scheduler ?? {
        setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
        clearTimeout: (id) => globalThis.clearTimeout(id),
        setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
        clearInterval: (id) => globalThis.clearInterval(id),
    };

    let delayTimer: ReturnType<typeof setTimeout> | null = null;
    let repeatTimer: ReturnType<typeof setInterval> | null = null;
    let active = false;

    const stop = (): void => {
        active = false;
        if (delayTimer !== null) {
            scheduler.clearTimeout(delayTimer);
            delayTimer = null;
        }
        if (repeatTimer !== null) {
            scheduler.clearInterval(repeatTimer);
            repeatTimer = null;
        }
    };

    const start = (step: () => void, repeatIntervalMs: number): void => {
        stop();
        active = true;
        step();
        const safeInterval = Math.max(20, repeatIntervalMs);
        delayTimer = scheduler.setTimeout(() => {
            delayTimer = null;
            if (!active) {
                return;
            }
            step();
            repeatTimer = scheduler.setInterval(() => {
                if (!active) {
                    stop();
                    return;
                }
                step();
            }, safeInterval);
        }, Math.max(0, initialDelayMs));
    };

    return {
        start,
        stop,
        isActive: () => active,
    };
}

export interface StandalonePreviewWindow {
    previewStart: number;
    previewEnd: number;
    fragmentStart: number;
    fragmentEnd: number;
}

export interface StandalonePreviewState extends StandalonePreviewWindow {
    segmentId: string;
    action: FragmentActionKind;
    hasSkipped: boolean;
    currentTime: number;
    phase: StandalonePreviewPhase;
}

export type StandalonePreviewTickDecision =
    | { kind: "stop"; stopTime: number }
    | { kind: "jump"; targetTime: number }
    | { kind: "continue"; phase: StandalonePreviewPhase; muted: boolean };

export interface DraftValidationResult {
    valid: boolean;
    missingCategoryIds: string[];
    incompleteIds: string[];
}

export interface SidebarMountTarget {
    container: HTMLElement;
    referenceNode: ChildNode | null;
    mode: SidebarLayoutMode;
}

export interface SubmitActionState {
    isCapturing: boolean;
    captureStartTime: number | null;
    completedCount: number;
    totalCount: number;
    canSubmit: boolean;
    canClear: boolean;
}

export interface PanelVisibilityInput {
    hasVideoId: boolean;
    isEmbed: boolean;
    disableSkipping: boolean;
    hideVideoPlayerControls: boolean;
}

const SIDEBAR_CONTAINER_SELECTORS: readonly string[] = [
    ".right-container-inner",
    ".right-container",
    ".playlist-container--right",
    ".festival-right-container",
    ".plp-r",
];

function findDirectChildBySelector(container: HTMLElement, selector: string): HTMLElement | null {
    const children = container.children;
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (typeof child.matches === "function" && child.matches(selector)) {
            return child instanceof HTMLElement ? child : null;
        }
    }
    return null;
}

function isCandidateVisible(doc: Document, el: HTMLElement): boolean {
    if (el.hidden) {
        return false;
    }
    if (el.style.display === "none" || el.style.visibility === "hidden") {
        return false;
    }
    const view = doc.defaultView;
    if (view && typeof view.getComputedStyle === "function") {
        try {
            const style = view.getComputedStyle(el);
            if (style.display === "none" || style.visibility === "hidden") {
                return false;
            }
        } catch {
            // Ignore computed style failures in synthetic DOMs
        }
    }
    return true;
}

function queryVisibleHtmlElement(doc: Document, selector: string): HTMLElement | null {
    const matches: ArrayLike<Element> =
        typeof doc.querySelectorAll === "function"
            ? doc.querySelectorAll(selector)
            : (() => {
                  const single = doc.querySelector(selector);
                  return single ? [single] : [];
              })();
    let fallback: HTMLElement | null = null;
    for (let i = 0; i < matches.length; i++) {
        const el = matches[i];
        if (typeof HTMLElement === "undefined" || !(el instanceof HTMLElement)) {
            continue;
        }
        if (!fallback) {
            fallback = el;
        }
        if (isCandidateVisible(doc, el)) {
            return el;
        }
    }
    return fallback;
}

export function resolveSidebarMountTarget(doc: Document): SidebarMountTarget | null {
    const player = doc.querySelector(".bpx-player-container");
    const mode: SidebarLayoutMode = player?.getAttribute("data-screen") === "wide" ? "wide" : "normal";

    let container: HTMLElement | null = null;
    for (const selector of SIDEBAR_CONTAINER_SELECTORS) {
        const match = queryVisibleHtmlElement(doc, selector);
        if (match) {
            container = match;
            break;
        }
    }

    if (!container) {
        const danmakuBox = queryVisibleHtmlElement(doc, "#danmukuBox");
        if (danmakuBox?.parentElement && danmakuBox.parentElement instanceof HTMLElement) {
            return {
                container: danmakuBox.parentElement,
                referenceNode: danmakuBox,
                mode,
            };
        }
        return null;
    }

    switch (mode) {
        case "normal": {
            // Mount directly beneath the UP info card, aligned with Bilibili's builtin sidebar modules
            // (#danmukuBox / .video-pod / .rcmd-tab) along the top edge of the video player.
            // Use nextElementSibling so we never insert between .up-panel-container and an
            // immediately trailing Vue comment/fragment anchor.
            const upPanel = findDirectChildBySelector(container, ".up-panel-container, #v_upinfo, .up-info-container");
            if (upPanel) {
                return {
                    container,
                    referenceNode: upPanel.nextElementSibling,
                    mode,
                };
            }
            return {
                container,
                referenceNode: container.firstElementChild,
                mode,
            };
        }
        case "wide": {
            // In Bilibili widescreen mode, the expanded player overlaps the right sidebar
            // immediately below .up-panel-container (y ~ 168px) while #danmukuBox /
            // .video-pod-above-modules supplies the vertical clearance above .rcmd-tab.
            // Placing the utils block right before .rcmd-tab (or after the clearance anchor)
            // prevents pushing .up-panel-container behind the widescreen video player.
            const rcmdTab = findDirectChildBySelector(container, ".rcmd-tab, .recommend-list-v1, .reco_list");
            if (rcmdTab) {
                return { container, referenceNode: rcmdTab, mode };
            }
            const clearanceAnchor =
                findDirectChildBySelector(container, ".video-pod-above-modules, #danmukuBox") ??
                findDirectChildBySelector(container, ".up-panel-container, #v_upinfo");
            if (clearanceAnchor) {
                return { container, referenceNode: clearanceAnchor.nextElementSibling, mode };
            }
            return { container, referenceNode: container.firstElementChild, mode };
        }
        default:
            return assertNever(mode);
    }
}

export function detectPageThemeFromColor(bgColor: string | null | undefined): EffectiveTheme | null {
    if (typeof bgColor !== "string") {
        return null;
    }
    const trimmed = bgColor.trim().toLowerCase();
    if (!trimmed || trimmed === "transparent") {
        return null;
    }

    const match = trimmed.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d*(?:\.\d+)?))?\s*\)$/);
    if (!match) {
        return null;
    }

    const r = Number(match[1]);
    const g = Number(match[2]);
    const b = Number(match[3]);
    const a = match[4] !== undefined && match[4] !== "" ? Number(match[4]) : 1;
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b) || !Number.isFinite(a) || a <= 0.05) {
        return null;
    }

    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return luminance < 128 ? "dark" : "light";
}

export function hasBilibiliDarkThemeStylesheet(doc: Document): boolean {
    const links = doc.querySelectorAll('link[rel="stylesheet"][href]');
    for (let i = 0; i < links.length; i++) {
        const href = links[i].getAttribute("href") ?? "";
        if (/bili-theme\/dark(?:_u)?\.css/i.test(href)) {
            return true;
        }
    }
    const html = doc.documentElement;
    const body = doc.body;
    const htmlTheme = html?.getAttribute("data-theme")?.toLowerCase() ?? "";
    const bodyTheme = body?.getAttribute("data-theme")?.toLowerCase() ?? "";
    if (htmlTheme === "dark" || bodyTheme === "dark") {
        return true;
    }
    if (html?.classList.contains("dark") || body?.classList.contains("dark")) {
        return true;
    }
    return false;
}

export function resolveSidebarPanelTheme(options: {
    themeMode: unknown;
    darkMode: unknown;
    pageBgColor: string | null | undefined;
    hasDarkThemeSheet: boolean;
    systemPrefersDark: boolean;
}): EffectiveTheme {
    const normalized = normalizeThemeModeLocal(options.themeMode, options.darkMode);
    switch (normalized) {
        case "dark":
            return "dark";
        case "light":
            return "light";
        case "system": {
            if (options.hasDarkThemeSheet) {
                return "dark";
            }
            const pageTheme = detectPageThemeFromColor(options.pageBgColor);
            if (pageTheme !== null) {
                return pageTheme;
            }
            return options.systemPrefersDark ? "dark" : "light";
        }
        default:
            return assertNever(normalized);
    }
}

export function getSubmitActionState(
    submittingSegments: ReadonlyArray<Pick<SponsorTime, "segment">> | null | undefined
): SubmitActionState {
    if (!Array.isArray(submittingSegments) || submittingSegments.length === 0) {
        return {
            isCapturing: false,
            captureStartTime: null,
            completedCount: 0,
            totalCount: 0,
            canSubmit: false,
            canClear: false,
        };
    }

    const last = submittingSegments[submittingSegments.length - 1];
    const isCapturing = Boolean(last && Array.isArray(last.segment) && last.segment.length !== 2);
    const captureStartTime =
        isCapturing && typeof last?.segment?.[0] === "number" && Number.isFinite(last.segment[0])
            ? last.segment[0]
            : null;
    const totalCount = submittingSegments.length;
    const completedCount = submittingSegments.filter(
        (item) => Array.isArray(item.segment) && item.segment.length === 2
    ).length;

    return {
        isCapturing,
        captureStartTime,
        completedCount,
        totalCount,
        canSubmit: totalCount > 0,
        canClear: totalCount > 1 || (totalCount > 0 && !isCapturing),
    };
}

export function shouldShowVideoFragmentPanel(input: PanelVisibilityInput): boolean {
    return (
        input.hasVideoId &&
        !input.isEmbed &&
        !input.disableSkipping &&
        !input.hideVideoPlayerControls
    );
}

export function resolveEffectiveActiveDrawer(input: {
    currentDrawer: PanelDrawerTab;
    draftCount: number;
    userCollapsedDrafts: boolean;
    hideUploadControls: boolean;
    hideInfoSection: boolean;
    chapterCount: number;
}): PanelDrawerTab {
    let next: PanelDrawerTab = input.currentDrawer;
    if (input.hideInfoSection && (next === "segments" || next === "import")) {
        next = "none";
    }
    if ((input.hideUploadControls || input.chapterCount === 0) && next === "chapters") {
        next = "none";
    }
    if ((input.hideUploadControls || input.draftCount === 0) && next === "drafts") {
        next = "none";
    }
    if (next === "none" && !input.hideUploadControls && input.draftCount > 0 && !input.userCollapsedDrafts) {
        return "drafts";
    }
    return next;
}

export function sortCommunitySegments<T extends Pick<SponsorTime, "segment">>(
    segments: ReadonlyArray<T>
): T[] {
    return [...segments].sort((a, b) => {
        const startDiff = (a.segment[0] ?? 0) - (b.segment[0] ?? 0);
        if (startDiff !== 0) {
            return startDiff;
        }
        return (a.segment[1] ?? 0) - (b.segment[1] ?? 0);
    });
}

function roundToMs(seconds: number): number {
    return Math.round((seconds + Number.EPSILON) * 1000) / 1000;
}

function clampSeconds(seconds: number, min: number, max: number): number {
    if (seconds < min) {
        return min;
    }
    if (seconds > max) {
        return max;
    }
    return seconds;
}

export function normalizeFragmentActionKind(value: unknown): FragmentActionKind {
    if (value === "skip" || value === "mute" || value === "full" || value === "poi") {
        return value;
    }
    return "skip";
}

export function resolveEffectiveFrameRate(detectedFps: unknown, configuredFps?: unknown): number {
    if (typeof detectedFps === "number" && Number.isFinite(detectedFps) && detectedFps >= 1 && detectedFps <= 240) {
        return Math.round(detectedFps * 100) / 100;
    }
    if (
        typeof configuredFps === "number" &&
        Number.isFinite(configuredFps) &&
        configuredFps >= 1 &&
        configuredFps <= 240
    ) {
        return Math.round(configuredFps * 100) / 100;
    }
    return 30;
}

export function computeStandalonePreviewWindow(
    segment: { readonly segment: readonly number[]; readonly actionType?: unknown },
    videoDuration: number,
    paddingSeconds = STANDALONE_PREVIEW_PADDING_SECONDS
): StandalonePreviewWindow | null {
    const action = normalizeFragmentActionKind(segment.actionType);
    if (action === "full") {
        return null;
    }
    if (!Array.isArray(segment.segment) || segment.segment.length === 0) {
        return null;
    }

    const safePadding = Number.isFinite(paddingSeconds) && paddingSeconds >= 0 ? paddingSeconds : STANDALONE_PREVIEW_PADDING_SECONDS;
    const hasDuration = typeof videoDuration === "number" && Number.isFinite(videoDuration) && videoDuration > 0;
    const maxTime = hasDuration ? roundToMs(videoDuration) : Number.POSITIVE_INFINITY;

    const rawStart = segment.segment[0];
    if (typeof rawStart !== "number" || !Number.isFinite(rawStart)) {
        return null;
    }

    if (action === "poi") {
        const point = clampSeconds(roundToMs(rawStart), 0, maxTime);
        const previewEnd = hasDuration
            ? clampSeconds(roundToMs(point + safePadding), point, maxTime)
            : roundToMs(point + safePadding);
        return {
            previewStart: point,
            previewEnd,
            fragmentStart: point,
            fragmentEnd: point,
        };
    }

    const rawEnd = segment.segment[1];
    if (segment.segment.length < 2 || typeof rawEnd !== "number" || !Number.isFinite(rawEnd)) {
        return null;
    }

    const start = clampSeconds(roundToMs(Math.min(rawStart, rawEnd)), 0, maxTime);
    const end = clampSeconds(roundToMs(Math.max(rawStart, rawEnd)), start, maxTime);
    if (end <= start) {
        return null;
    }

    const previewStart = clampSeconds(roundToMs(start - safePadding), 0, maxTime);
    const previewEnd = hasDuration
        ? clampSeconds(roundToMs(end + safePadding), end, maxTime)
        : roundToMs(end + safePadding);

    return {
        previewStart,
        previewEnd,
        fragmentStart: start,
        fragmentEnd: end,
    };
}

export function getStandalonePreviewPhase(
    currentTime: number,
    window: StandalonePreviewWindow
): StandalonePreviewPhase {
    if (!Number.isFinite(currentTime) || currentTime >= window.previewEnd - 0.02) {
        return "ended";
    }
    if (currentTime < window.fragmentStart) {
        return "lead-in";
    }
    if (currentTime <= window.fragmentEnd) {
        return "inside";
    }
    return "lead-out";
}

export function evaluateStandalonePreviewTick(
    currentTime: number,
    state: Pick<
        StandalonePreviewState,
        "action" | "hasSkipped" | "previewStart" | "previewEnd" | "fragmentStart" | "fragmentEnd"
    >
): StandalonePreviewTickDecision {
    if (!Number.isFinite(currentTime) || currentTime >= state.previewEnd - 0.02) {
        return { kind: "stop", stopTime: state.previewEnd };
    }

    switch (state.action) {
        case "skip": {
            if (!state.hasSkipped && currentTime >= state.fragmentStart - 0.03) {
                if (state.fragmentEnd >= state.previewEnd - 0.02) {
                    return { kind: "stop", stopTime: state.previewEnd };
                }
                return { kind: "jump", targetTime: state.fragmentEnd };
            }
            const phase: StandalonePreviewPhase = state.hasSkipped
                ? "lead-out"
                : getStandalonePreviewPhase(currentTime, state);
            return { kind: "continue", phase, muted: false };
        }
        case "mute": {
            const phase = getStandalonePreviewPhase(currentTime, state);
            return { kind: "continue", phase, muted: phase === "inside" };
        }
        case "poi": {
            return { kind: "continue", phase: "lead-out", muted: false };
        }
        case "full": {
            return { kind: "stop", stopTime: state.previewEnd };
        }
        default:
            return assertNever(state.action);
    }
}

export function nudgeSegmentBoundaryBySeconds(
    segment: readonly number[],
    boundIndex: 0 | 1,
    deltaSeconds: number,
    fps: number,
    videoDuration: number,
    actionType: unknown
): [number, number] | [number] {
    const safeFps = resolveEffectiveFrameRate(fps);
    const frameStep = 1 / safeFps;
    const safeDelta = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;
    const hasDuration = typeof videoDuration === "number" && Number.isFinite(videoDuration) && videoDuration > 0;
    const maxTime = hasDuration ? roundToMs(videoDuration) : Number.POSITIVE_INFINITY;
    const action = normalizeFragmentActionKind(actionType);

    const rawStart = typeof segment[0] === "number" && Number.isFinite(segment[0]) ? segment[0] : 0;
    if (action === "poi") {
        const nextPoint = clampSeconds(roundToMs(rawStart + safeDelta), 0, maxTime);
        return [nextPoint, nextPoint];
    }

    if (segment.length < 2 || typeof segment[1] !== "number" || !Number.isFinite(segment[1])) {
        const nextStart = clampSeconds(roundToMs(rawStart + safeDelta), 0, maxTime);
        return [nextStart];
    }

    const start = clampSeconds(roundToMs(Math.min(rawStart, segment[1])), 0, maxTime);
    const end = clampSeconds(roundToMs(Math.max(rawStart, segment[1])), start, maxTime);
    const minGap = Math.max(0.001, roundToMs(frameStep));

    if (boundIndex === 0) {
        const upperLimit = Math.max(0, roundToMs(end - minGap));
        const nextStart = clampSeconds(roundToMs(start + safeDelta), 0, upperLimit);
        return [nextStart, end];
    }

    const lowerLimit = Math.min(maxTime, roundToMs(start + minGap));
    const nextEnd = clampSeconds(roundToMs(end + safeDelta), lowerLimit, maxTime);
    return [start, nextEnd];
}

export function nudgeSegmentBoundaryByFrames(
    segment: readonly number[],
    boundIndex: 0 | 1,
    deltaFrames: number,
    fps: number,
    videoDuration: number,
    actionType: unknown
): [number, number] | [number] {
    const safeFps = resolveEffectiveFrameRate(fps);
    const safeDeltaFrames = Number.isFinite(deltaFrames) ? deltaFrames : 0;
    return nudgeSegmentBoundaryBySeconds(
        segment,
        boundIndex,
        safeDeltaFrames / safeFps,
        safeFps,
        videoDuration,
        actionType
    );
}

export function resolveSupportedActionTypes(
    category: string,
    categorySupport: Readonly<Record<string, readonly string[]>>
): FragmentActionKind[] {
    const rawList = categorySupport[category];
    if (!Array.isArray(rawList) || rawList.length === 0) {
        return ["skip"];
    }
    const result: FragmentActionKind[] = [];
    for (let i = 0; i < rawList.length; i++) {
        const item = rawList[i];
        if (item === "skip" || item === "mute" || item === "full" || item === "poi") {
            if (!result.includes(item)) {
                result.push(item);
            }
        }
    }
    return result.length > 0 ? result : ["skip"];
}

export function resolveNextActionType(
    category: string,
    currentAction: unknown,
    categorySupport: Readonly<Record<string, readonly string[]>>
): FragmentActionKind {
    const normalizedCurrent = normalizeFragmentActionKind(currentAction);
    if (category === "chooseACategory") {
        if (normalizedCurrent === "full" || normalizedCurrent === "poi") {
            return "skip";
        }
        return normalizedCurrent;
    }
    const supported = resolveSupportedActionTypes(category, categorySupport);
    if (supported.includes(normalizedCurrent)) {
        return normalizedCurrent;
    }
    return supported[0];
}

export function validateDraftSegmentsForSubmit(
    segments: ReadonlyArray<Pick<SponsorTime, "UUID" | "category" | "segment" | "actionType">>
): DraftValidationResult {
    const missingCategoryIds: string[] = [];
    const incompleteIds: string[] = [];
    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const id = String(seg.UUID ?? i);
        if (!seg.category || seg.category === "chooseACategory") {
            missingCategoryIds.push(id);
        }
        const action = normalizeFragmentActionKind(seg.actionType);
        if (action === "full") {
            continue;
        }
        if (action === "poi") {
            if (!Array.isArray(seg.segment) || typeof seg.segment[0] !== "number" || !Number.isFinite(seg.segment[0])) {
                incompleteIds.push(id);
            }
            continue;
        }
        if (
            !Array.isArray(seg.segment) ||
            seg.segment.length !== 2 ||
            !Number.isFinite(seg.segment[0]) ||
            !Number.isFinite(seg.segment[1]) ||
            seg.segment[1] <= seg.segment[0]
        ) {
            incompleteIds.push(id);
        }
    }
    return {
        valid: segments.length > 0 && missingCategoryIds.length === 0 && incompleteIds.length === 0,
        missingCategoryIds,
        incompleteIds,
    };
}
