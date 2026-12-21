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

export type SubmitStatus = "idle" | "submitting" | "failed";
export type PanelDrawerTab = "none" | "segments" | "chapters" | "import";
export type SidebarLayoutMode = "normal" | "wide";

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
    if (el.hidden) return false;
    if (el.style.display === "none" || el.style.visibility === "hidden") return false;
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
        if (typeof HTMLElement === "undefined" || !(el instanceof HTMLElement)) continue;
        if (!fallback) fallback = el;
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
    if (typeof bgColor !== "string") return null;
    const trimmed = bgColor.trim().toLowerCase();
    if (!trimmed || trimmed === "transparent") return null;

    const match = trimmed.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d*(?:\.\d+)?))?\s*\)$/);
    if (!match) return null;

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
    if (htmlTheme === "dark" || bodyTheme === "dark") return true;
    if (html?.classList.contains("dark") || body?.classList.contains("dark")) return true;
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
            if (options.hasDarkThemeSheet) return "dark";
            const pageTheme = detectPageThemeFromColor(options.pageBgColor);
            if (pageTheme !== null) return pageTheme;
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

export function sortCommunitySegments<T extends Pick<SponsorTime, "segment">>(
    segments: ReadonlyArray<T>
): T[] {
    return [...segments].sort((a, b) => {
        const startDiff = (a.segment[0] ?? 0) - (b.segment[0] ?? 0);
        if (startDiff !== 0) return startDiff;
        return (a.segment[1] ?? 0) - (b.segment[1] ?? 0);
    });
}
