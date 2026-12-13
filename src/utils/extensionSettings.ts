export interface BrowserExtensionsGuide {
    /** Browser-specific settings page path shown to the user (e.g. chrome://extensions, edge://extensions, about:addons). */
    pagePath: string;
    /** Whether chrome.tabs.create can open the extension details page directly. */
    canOpenDirectly: boolean;
    /** Direct URL to open via chrome.tabs.create when canOpenDirectly is true. */
    directUrl: string | null;
}

export function getBrowserExtensionsGuide(
    userAgent: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
    extensionId: string = typeof chrome !== "undefined" && chrome.runtime?.id ? chrome.runtime.id : ""
): BrowserExtensionsGuide {
    const ua = userAgent.toLowerCase();
    if (ua.includes("firefox")) {
        return {
            pagePath: "about:addons",
            canOpenDirectly: false,
            directUrl: null,
        };
    }
    const scheme = ua.includes("edg/") ? "edge" : "chrome";
    const base = `${scheme}://extensions`;
    return {
        pagePath: base,
        canOpenDirectly: true,
        directUrl: extensionId ? `${base}/?id=${extensionId}` : base,
    };
}

export function openBrowserExtensionsPage(): boolean {
    const guide = getBrowserExtensionsGuide();
    if (!guide.canOpenDirectly || !guide.directUrl) {
        return false;
    }
    try {
        if (typeof chrome !== "undefined" && chrome.tabs?.create) {
            chrome.tabs.create({ url: guide.directUrl }, () => {
                void chrome.runtime?.lastError;
            });
            return true;
        }
    } catch {
        return false;
    }
    return false;
}
