import Config from "./config";
import type { StorageChangesObject } from "./config/config";
import { waitFor } from "./utils/";
import { mountGhostBackdrop } from "./utils/ghostBackdrop";
import { applyLanguagePreference } from "./utils/i18n";
import { localizeHtmlPage } from "./utils/setup";
import {
    applyThemeToDocument,
    persistThemeModeHint,
    resolveEffectiveTheme,
    subscribeSystemTheme,
} from "./utils/theme";
import {
    computeNextLastSeenVersion,
    getHighlightKindLabelKey,
    getReleasePageUrl,
    getWhatsNewReleaseHistory,
    parseSemver,
    resolvePendingWhatsNewVersion,
    WHATS_NEW_MIN_VERSION,
    WhatsNewHighlightItem,
    WhatsNewReleaseEntry,
} from "./utils/whatsNewCore";

if (document.readyState === "complete") {
    void init();
} else {
    document.addEventListener("DOMContentLoaded", () => {
        void init();
    });
}

function getMessage(key: string, substitutions?: string | string[]): string {
    return chrome.i18n.getMessage(key, substitutions) || key;
}

function createHighlightCard(item: WhatsNewHighlightItem): HTMLElement {
    const card = document.createElement("article");
    card.className = "wn-highlight-card";

    const head = document.createElement("div");
    head.className = "wn-highlight-head";

    const pill = document.createElement("span");
    pill.className = `wn-kind-pill kind-${item.kind}`;
    pill.textContent = getMessage(getHighlightKindLabelKey(item.kind));
    head.appendChild(pill);

    const title = document.createElement("h2");
    title.textContent = getMessage(item.titleKey);
    head.appendChild(title);

    const desc = document.createElement("p");
    desc.textContent = getMessage(item.descKey);

    card.appendChild(head);
    card.appendChild(desc);

    if (item.optionsHash && item.actionLabelKey) {
        const footer = document.createElement("div");
        footer.className = "wn-highlight-footer";

        const link = document.createElement("a");
        link.className = "wn-action-link";
        link.href = `../options/options.html#${encodeURIComponent(item.optionsHash)}`;
        link.textContent = `${getMessage(item.actionLabelKey)} \u2192`;
        footer.appendChild(link);
        card.appendChild(footer);
    }

    return card;
}

function createFallbackHighlightCard(displayVersion: string): HTMLElement {
    const card = document.createElement("article");
    card.className = "wn-highlight-card is-full";

    const head = document.createElement("div");
    head.className = "wn-highlight-head";

    const pill = document.createElement("span");
    pill.className = "wn-kind-pill kind-added";
    pill.textContent = getMessage("whatsNewKindAdded");
    head.appendChild(pill);

    const title = document.createElement("h2");
    title.textContent = getMessage("whatsNewFallbackTitle", [`v${displayVersion}`]);
    head.appendChild(title);

    const desc = document.createElement("p");
    desc.textContent = getMessage("whatsNewFallbackDesc", [`v${displayVersion}`]);

    const footer = document.createElement("div");
    footer.className = "wn-highlight-footer";

    const link = document.createElement("a");
    link.className = "wn-action-link";
    link.href = getReleasePageUrl(displayVersion);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = `${getMessage("whatsNewViewRelease")} \u2192`;
    footer.appendChild(link);

    card.appendChild(head);
    card.appendChild(desc);
    card.appendChild(footer);
    return card;
}

function createChevronSvg(): SVGSVGElement {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "wn-history-chevron");

    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M5.5 7.75 10 12.25l4.5-4.5");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.7");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    return svg;
}

function createHistoryItem(entry: WhatsNewReleaseEntry): HTMLElement {
    const details = document.createElement("details");
    details.className = "wn-history-item";

    const summary = document.createElement("summary");
    summary.className = "wn-history-summary";

    const left = document.createElement("div");
    left.className = "wn-history-summary-left";

    const versionPill = document.createElement("span");
    versionPill.className = "wn-history-version";
    versionPill.textContent = `v${entry.version}`;

    const summaryDesc = document.createElement("span");
    summaryDesc.className = "wn-history-desc";
    summaryDesc.textContent = getMessage(entry.summaryKey);

    left.appendChild(versionPill);
    left.appendChild(summaryDesc);

    const right = document.createElement("div");
    right.className = "wn-history-summary-right";

    const dateSpan = document.createElement("span");
    dateSpan.className = "wn-history-date";
    dateSpan.textContent = entry.date;

    right.appendChild(dateSpan);
    right.appendChild(createChevronSvg());

    summary.appendChild(left);
    summary.appendChild(right);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "wn-history-body";

    const list = document.createElement("ul");
    list.className = "wn-history-bullets";

    for (const item of entry.highlights) {
        const li = document.createElement("li");
        li.className = "wn-history-bullet";

        const pill = document.createElement("span");
        pill.className = `wn-kind-pill kind-${item.kind}`;
        pill.textContent = getMessage(getHighlightKindLabelKey(item.kind));

        const textWrap = document.createElement("span");
        const titleStrong = document.createElement("span");
        titleStrong.className = "wn-history-bullet-title";
        titleStrong.textContent = getMessage(item.titleKey);
        textWrap.appendChild(titleStrong);
        textWrap.appendChild(document.createTextNode(` \u2014 ${getMessage(item.descKey)}`));

        li.appendChild(pill);
        li.appendChild(textWrap);
        list.appendChild(li);
    }

    body.appendChild(list);

    const footer = document.createElement("div");
    footer.className = "wn-history-footer";

    const releaseLink = document.createElement("a");
    releaseLink.className = "wn-action-link";
    releaseLink.href = getReleasePageUrl(entry.version);
    releaseLink.target = "_blank";
    releaseLink.rel = "noopener noreferrer";
    releaseLink.textContent = `${getMessage("whatsNewViewRelease")} (v${entry.version}) \u2192`;
    footer.appendChild(releaseLink);
    body.appendChild(footer);

    details.appendChild(body);
    return details;
}

function renderWhatsNewContent(displayVersion: string, hadUnreadUpdate: boolean): void {
    const versionBadge = document.getElementById("wn-version-badge");
    if (versionBadge) {
        versionBadge.textContent = `v${displayVersion}`;
    }

    const newChip = document.getElementById("wn-new-chip");
    if (newChip) {
        newChip.classList.toggle("hidden", !hadUnreadUpdate);
    }

    const releaseLink = document.getElementById("wn-release-link");
    if (releaseLink instanceof HTMLAnchorElement) {
        releaseLink.href = getReleasePageUrl(displayVersion);
    }

    const policyText = document.getElementById("wn-policy-text");
    if (policyText) {
        policyText.textContent = getMessage("whatsNewPolicyNote", [`v${WHATS_NEW_MIN_VERSION}`]);
    }

    const { featured, previous } = getWhatsNewReleaseHistory(displayVersion);

    const heroSummary = document.getElementById("wn-hero-summary");
    if (heroSummary) {
        heroSummary.textContent = featured
            ? getMessage(featured.summaryKey)
            : getMessage("whatsNewSubtitle");
    }

    const metaBar = document.getElementById("wn-featured-meta");
    const releaseDateEl = document.getElementById("wn-release-date");
    if (metaBar && releaseDateEl) {
        if (featured?.date) {
            releaseDateEl.textContent = getMessage("whatsNewReleasedOn", [featured.date]);
            metaBar.classList.remove("hidden");
        } else {
            metaBar.classList.add("hidden");
        }
    }

    const highlightsGrid = document.getElementById("wn-highlights-grid");
    if (highlightsGrid) {
        highlightsGrid.replaceChildren();
        if (featured) {
            for (const item of featured.highlights) {
                highlightsGrid.appendChild(createHighlightCard(item));
            }
        } else {
            highlightsGrid.appendChild(createFallbackHighlightCard(displayVersion));
        }
    }

    const historySection = document.getElementById("wn-history-section");
    const historyList = document.getElementById("wn-history-list");
    if (historySection && historyList) {
        historyList.replaceChildren();
        if (previous.length > 0) {
            for (const entry of previous) {
                historyList.appendChild(createHistoryItem(entry));
            }
            historySection.classList.remove("hidden");
        } else {
            historySection.classList.add("hidden");
        }
    }
}

async function init(): Promise<void> {
    await waitFor(() => Config.config !== null && Config.local !== null);
    persistThemeModeHint(Config.config.themeMode, Config.config.darkMode);
    applyThemeToDocument(resolveEffectiveTheme(Config.config.themeMode, Config.config.darkMode));

    await applyLanguagePreference(Config.config.language);
    localizeHtmlPage();

    mountGhostBackdrop(document.getElementById("bc-ghost-backdrop"));

    const manifestVersion = chrome.runtime.getManifest().version;
    const activePending = resolvePendingWhatsNewVersion(
        Config.local.pendingWhatsNewVersion,
        Config.local.lastSeenWhatsNewVersion
    );
    const displayVersion = activePending ?? parseSemver(manifestVersion)?.normalized ?? manifestVersion;

    renderWhatsNewContent(displayVersion, activePending !== null);

    // Viewing the Updates Tips page acknowledges the current/pending version and clears unread dots.
    const nextLastSeen = computeNextLastSeenVersion(
        manifestVersion,
        activePending,
        Config.local.lastSeenWhatsNewVersion
    );
    if (nextLastSeen && Config.local.lastSeenWhatsNewVersion !== nextLastSeen) {
        Config.local.lastSeenWhatsNewVersion = nextLastSeen;
    }
    if (Config.local.pendingWhatsNewVersion !== null) {
        Config.local.pendingWhatsNewVersion = null;
    }

    const syncTheme = (changes?: StorageChangesObject) => {
        if (changes && "language" in changes) {
            window.location.reload();
            return;
        }
        persistThemeModeHint(Config.config.themeMode, Config.config.darkMode);
        applyThemeToDocument(resolveEffectiveTheme(Config.config.themeMode, Config.config.darkMode));
    };
    syncTheme();
    Config.configSyncListeners.push(syncTheme);
    subscribeSystemTheme(() => syncTheme());
}
