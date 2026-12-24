import { waitForPageReady } from "../content/pageReadiness";
import { hasBilibiliDarkThemeStylesheet, detectPageThemeFromColor } from "../content/videoFragmentPanelCore";
import { addCleanupListener } from "../utils/cleanup";
import { getSystemPrefersDark } from "../utils/theme";

export type MessageNoticeType = "info" | "success" | "warning" | "error";

const TOAST_HOST_ID = "bcToastHost";
const MAX_VISIBLE_TOASTS = 4;

interface ToastItem {
    id: number;
    text: string;
    type: MessageNoticeType;
    timer: ReturnType<typeof setTimeout>;
}

let explicitDarkTheme: boolean | null = null;
let hostElement: HTMLDivElement | null = null;
let listContainer: HTMLDivElement | null = null;
let nextToastId = 1;
const activeToasts: ToastItem[] = [];
let cleanupRegistered = false;

const TOAST_STYLES = /* css */ `
:host {
    position: fixed;
    top: 68px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483640;
    pointer-events: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: min(440px, calc(100vw - 24px));
    font-family:
        "PingFang SC",
        "PingFang TC",
        -apple-system,
        BlinkMacSystemFont,
        "Helvetica Neue",
        Helvetica,
        Arial,
        sans-serif;
    line-height: 1.45;
    -webkit-font-smoothing: antialiased;
}

.bc-toast-list {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
}

.bc-toast {
    pointer-events: auto;
    display: inline-flex;
    align-items: flex-start;
    gap: 8px;
    max-width: 100%;
    padding: 9px 14px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
    backdrop-filter: blur(10px);
    animation: bc-toast-in 0.18s ease-out;
    white-space: pre-line;
    word-break: break-word;
}

.bc-toast[data-theme="dark"] {
    background: rgba(24, 26, 31, 0.94);
    color: #eef0f4;
    border: 1px solid rgba(255, 255, 255, 0.12);
}

.bc-toast[data-theme="light"] {
    background: rgba(255, 255, 255, 0.96);
    color: #18191c;
    border: 1px solid rgba(24, 25, 28, 0.1);
}

.bc-toast-icon {
    flex: 0 0 auto;
    width: 16px;
    height: 16px;
    margin-top: 1px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
}

.bc-toast[data-type="info"] .bc-toast-icon {
    color: #00aeec;
}

.bc-toast[data-type="success"] .bc-toast-icon {
    color: #2ac864;
}

.bc-toast[data-type="warning"] .bc-toast-icon {
    color: #f59e0b;
}

.bc-toast[data-type="error"] .bc-toast-icon {
    color: #f85a54;
}

.bc-toast-text {
    min-width: 0;
    flex: 1 1 auto;
}

@keyframes bc-toast-in {
    from {
        opacity: 0;
        transform: translateY(-8px) scale(0.98);
    }
    to {
        opacity: 1;
        transform: translateY(0) scale(1);
    }
}

@media (prefers-reduced-motion: reduce) {
    .bc-toast {
        animation: none;
    }
}
`;

function resolveToastTheme(): "dark" | "light" {
    if (explicitDarkTheme !== null) {
        return explicitDarkTheme ? "dark" : "light";
    }
    if (typeof document !== "undefined") {
        if (hasBilibiliDarkThemeStylesheet(document)) {
            return "dark";
        }
        try {
            const bg = document.body
                ? window.getComputedStyle(document.body).backgroundColor
                : document.documentElement
                  ? window.getComputedStyle(document.documentElement).backgroundColor
                  : null;
            const detected = detectPageThemeFromColor(bg);
            if (detected !== null) {
                return detected;
            }
        } catch {
            // Fall through to system theme
        }
    }
    return getSystemPrefersDark() ? "dark" : "light";
}

function createToastIconSvg(type: MessageNoticeType): SVGSVGElement {
    const svgNs = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNs, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", "15");
    svg.setAttribute("height", "15");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const addPath = (d: string) => {
        const path = document.createElementNS(svgNs, "path");
        path.setAttribute("d", d);
        svg.appendChild(path);
    };
    const addCircle = (cx: string, cy: string, r: string) => {
        const circle = document.createElementNS(svgNs, "circle");
        circle.setAttribute("cx", cx);
        circle.setAttribute("cy", cy);
        circle.setAttribute("r", r);
        svg.appendChild(circle);
    };

    switch (type) {
        case "success":
            addCircle("8", "8", "6.2");
            addPath("M5.2 8.2L7.1 10.1L10.9 6.2");
            break;
        case "warning":
            addPath("M8 2.2L14.2 13.2H1.8L8 2.2Z");
            addPath("M8 6.2V9.3");
            addPath("M8 11.4H8.01");
            break;
        case "error":
            addCircle("8", "8", "6.2");
            addPath("M5.8 5.8L10.2 10.2");
            addPath("M10.2 5.8L5.8 10.2");
            break;
        case "info":
        default:
            addCircle("8", "8", "6.2");
            addPath("M8 7.3V11");
            addPath("M8 5H8.01");
            break;
    }

    return svg;
}

function ensureToastHost(): HTMLDivElement | null {
    if (typeof document === "undefined") {
        return null;
    }
    const mountParent = document.body ?? document.documentElement;
    if (!mountParent) {
        return null;
    }

    if (hostElement && hostElement.isConnected && listContainer) {
        return listContainer;
    }

    const existing = document.getElementById(TOAST_HOST_ID);
    if (existing) {
        existing.remove();
    }

    const host = document.createElement("div");
    host.id = TOAST_HOST_ID;
    host.setAttribute("data-bc-role", "toast-host");
    const shadow = host.attachShadow({ mode: "open" });

    const styleEl = document.createElement("style");
    styleEl.textContent = TOAST_STYLES;
    shadow.appendChild(styleEl);

    const list = document.createElement("div");
    list.className = "bc-toast-list";
    list.setAttribute("role", "status");
    list.setAttribute("aria-live", "polite");
    shadow.appendChild(list);

    mountParent.appendChild(host);
    hostElement = host;
    listContainer = list;

    if (!cleanupRegistered) {
        cleanupRegistered = true;
        addCleanupListener(() => {
            for (const toast of activeToasts) {
                clearTimeout(toast.timer);
            }
            activeToasts.length = 0;
            hostElement?.remove();
            hostElement = null;
            listContainer = null;
        });
    }

    return list;
}

function renderToasts(): void {
    const container = ensureToastHost();
    if (!container) {
        return;
    }
    const theme = resolveToastTheme();
    container.textContent = "";

    for (const item of activeToasts) {
        const toast = document.createElement("div");
        toast.className = "bc-toast";
        toast.setAttribute("data-theme", theme);
        toast.setAttribute("data-type", item.type);
        toast.addEventListener("click", () => {
            dismissToast(item.id);
        });

        const iconWrap = document.createElement("span");
        iconWrap.className = "bc-toast-icon";
        iconWrap.appendChild(createToastIconSvg(item.type));

        const textWrap = document.createElement("span");
        textWrap.className = "bc-toast-text";
        textWrap.textContent = item.text;

        toast.appendChild(iconWrap);
        toast.appendChild(textWrap);
        container.appendChild(toast);
    }
}

function dismissToast(id: number): void {
    const idx = activeToasts.findIndex((item) => item.id === id);
    if (idx === -1) {
        return;
    }
    clearTimeout(activeToasts[idx].timer);
    activeToasts.splice(idx, 1);
    renderToasts();
}

export async function setMessageNotice(darkTheme?: boolean): Promise<void> {
    if (typeof darkTheme === "boolean") {
        explicitDarkTheme = darkTheme;
    }
    if (typeof window !== "undefined" && /^https?:$/.test(window.location.protocol)) {
        await waitForPageReady();
    }
    ensureToastHost();
    if (activeToasts.length > 0) {
        renderToasts();
    }
}

export function showMessage(message: string, type: MessageNoticeType = "info"): void {
    const normalizedText = typeof message === "string" ? message.trim() : "";
    if (!normalizedText) {
        return;
    }

    const durationMs = type === "warning" || type === "error" ? 4800 : 3200;
    const id = nextToastId++;
    const timer = setTimeout(() => {
        dismissToast(id);
    }, durationMs);

    activeToasts.push({
        id,
        text: normalizedText,
        type,
        timer,
    });

    while (activeToasts.length > MAX_VISIBLE_TOASTS) {
        const dropped = activeToasts.shift();
        if (dropped) {
            clearTimeout(dropped.timer);
        }
    }

    renderToasts();
}
