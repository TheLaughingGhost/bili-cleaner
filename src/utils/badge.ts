export const HIDDEN_COUNT_BADGE_BG = "#0084C7";
export const HIDDEN_COUNT_BADGE_TEXT = "#FFFFFF";
const MAX_BADGE_COUNT = 999_999;

export function normalizeHiddenCount(value: unknown): number {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
        return 0;
    }
    return Math.min(MAX_BADGE_COUNT, Math.floor(value));
}

export function formatHiddenCountBadge(count: number): string {
    const normalized = normalizeHiddenCount(count);
    if (normalized <= 0) return "";
    if (normalized > 999) return "999+";
    return String(normalized);
}

export function formatHiddenCountTitle(baseTitle: string, count: number, localizedTemplate?: string): string {
    const normalized = normalizeHiddenCount(count);
    if (normalized <= 0) return baseTitle;
    if (localizedTemplate) return localizedTemplate;
    return `${baseTitle} (${normalized})`;
}

interface ActionBadgeApi {
    setBadgeText: (details: { tabId?: number; text: string }, callback?: () => void) => void;
    setBadgeBackgroundColor: (details: { tabId?: number; color: string }, callback?: () => void) => void;
    setTitle: (details: { tabId?: number; title: string }, callback?: () => void) => void;
    setBadgeTextColor?: (details: { tabId?: number; color: string }, callback?: () => void) => void;
}

function getActionBadgeApi(): ActionBadgeApi | null {
    if (typeof chrome === "undefined") return null;
    if (chrome.action && typeof chrome.action.setBadgeText === "function") {
        return chrome.action;
    }
    if (chrome.browserAction && typeof chrome.browserAction.setBadgeText === "function") {
        return chrome.browserAction;
    }
    return null;
}

function getBaseActionTitle(): string {
    if (typeof chrome === "undefined" || !chrome.runtime?.getManifest) {
        return "Bili-Cleaner";
    }
    try {
        const manifest = chrome.runtime.getManifest();
        const title =
            manifest.manifest_version === 3
                ? manifest.action?.default_title
                : manifest.browser_action?.default_title;
        return title || manifest.name || "Bili-Cleaner";
    } catch {
        return "Bili-Cleaner";
    }
}

function resolveTooltipTitle(baseTitle: string, count: number): string {
    const normalized = normalizeHiddenCount(count);
    if (normalized <= 0) return baseTitle;
    let localized = "";
    try {
        if (typeof chrome !== "undefined" && chrome.i18n?.getMessage) {
            localized =
                normalized === 1
                    ? chrome.i18n.getMessage("bcBadgeTooltipOne", [baseTitle])
                    : chrome.i18n.getMessage("bcBadgeTooltip", [baseTitle, String(normalized)]);
        }
    } catch {
        localized = "";
    }
    return formatHiddenCountTitle(baseTitle, normalized, localized || undefined);
}

function ignoreRuntimeError(): void {
    if (typeof chrome !== "undefined") {
        void chrome.runtime?.lastError;
    }
}

export function applyTabHiddenCountBadge(tabId: number, rawCount: unknown): void {
    if (!Number.isInteger(tabId) || tabId < 0) return;
    const api = getActionBadgeApi();
    if (!api) return;

    const count = normalizeHiddenCount(rawCount);
    const text = formatHiddenCountBadge(count);
    const title = resolveTooltipTitle(getBaseActionTitle(), count);

    try {
        api.setBadgeText({ tabId, text }, ignoreRuntimeError);
        if (text) {
            api.setBadgeBackgroundColor({ tabId, color: HIDDEN_COUNT_BADGE_BG }, ignoreRuntimeError);
            if (typeof api.setBadgeTextColor === "function") {
                api.setBadgeTextColor({ tabId, color: HIDDEN_COUNT_BADGE_TEXT }, ignoreRuntimeError);
            }
        }
        api.setTitle({ tabId, title }, ignoreRuntimeError);
    } catch {
        // Ignore transient tab-closed errors
    }
}
