import * as React from "react";
import { createRoot } from "react-dom/client";

import Config from "./config";
import {
    normalizeServerAddress,
    SERVER_ROUTER_STORAGE_KEY,
} from "./config/serverConfig";

import {
    getEffectiveServers, getOfficialServers, setPrimaryServer, addServer as addConfiguredServer,
    removeServer, resetServerList,
} from "./config/serverPreferences";

import { getServerKind, SERVER_KIND_MESSAGE } from "./config/officialServers";

// Make the config public for debugging purposes
window.SB = Config;

import KeybindComponent from "./components/options/KeybindComponent";
import { StorageChangesObject } from "./config/config";
import { CategoryChooser } from "./render/CategoryChooser";
import { setMessageNotice, showMessage } from "./render/MessageNotice";
import WhitelistManager from "./render/WhitelistManager";
import type { ServerRouterStatus } from "./requests/serverRouter";
import { CacheStats } from "./types";
import { waitFor } from "./utils/";
import { localizeHtmlPage } from "./utils/setup";
import {
    applyLanguagePreference,
    isValidLanguagePreference,
    normalizeLanguagePreference,
    persistLanguagePreference,
} from "./utils/i18n";

import { assertNever } from "./content/cleanerCore";
import {
    CleanerPreferencesHandle,
    CleanerTabId,
    mountCleanerPreferences,
} from "./options/cleaner/CleanerPreferences";
import { mountSettingsSyncSection } from "./options/cleaner/SettingsSyncSection";
import { mountSidebarSyncStatus } from "./options/cleaner/SyncStatusIndicator";
import { mountGhostBackdrop } from "./utils/ghostBackdrop";
import {
    applyThemeToDocument,
    isValidThemeMode,
    normalizeThemeMode,
    persistThemeModeHint,
    resolveEffectiveTheme,
    subscribeSystemTheme,
    ThemeMode,
} from "./utils/theme";
import {
    computeNextLastSeenVersion,
    getReleasePageUrl,
    getWhatsNewReleaseEntry,
    resolvePendingWhatsNewVersion,
} from "./utils/whatsNewCore";

let embed = false;
let reloadingForLanguageChange = false;
let cleanerPreferencesHandle: CleanerPreferencesHandle | null = null;

const TAB_HASH_ALIASES: Record<string, string> = {
    "skip-rules": "behavior",
    "video-cleaner": "behavior",
    "skip-tips": "skip-notices",
    "skip-notice": "skip-notices",
    "skipping-tips": "skip-notices",
    cleaner: "ui-header",
    "ui-cleaner": "ui-header",
    ui: "ui-header",
    header: "ui-header",
    "title-bar": "ui-header",
    "ui-player": "ui-video",
    "video-page": "ui-video",
    interface: "skip-controls",
    "player-overlay": "skip-controls",
    "skipper-popup": "skip-controls",
    popup: "skip-controls",
    "content-cleaner": "text-rules",
    "content-filters": "attribute-rules",
    filters: "attribute-rules",
    attributes: "attribute-rules",
    "creator-cleaner": "creator-types",
    "charging-cleaner": "charging-rules",
    charging: "charging-rules",
    "charge-only": "charging-rules",
    powered: "charging-rules",
    "creator-types-cleaner": "creator-types",
    creators: "creator-types",
    "creator-tags": "creator-types",
    "blocking-rules": "text-rules",
    "block-patterns": "text-rules",
    patterns: "text-rules",
    "channel-whitelist": "whitelist",
    "frame-stepping": "player-tools",
    server: "advanced",
    "server-data": "advanced",
    "cloud-sync": "sync-data",
    sync: "sync-data",
    backup: "sync-data",
    data: "sync-data",
    settings: "keybinds",
};

function isCleanerTabId(value: string | null | undefined): value is CleanerTabId {
    return (
        value === "ui-header" ||
        value === "ui-main" ||
        value === "ui-video" ||
        value === "ui-dynamic" ||
        value === "ui-space" ||
        value === "text-rules" ||
        value === "attribute-rules" ||
        value === "charging-rules" ||
        value === "creator-types" ||
        value === "skip-controls" ||
        value === "player"
    );
}

type CleanerModuleGroup =
    | "ui-cleaner"
    | "content-cleaner"
    | "creator-cleaner"
    | "video-cleaner";

function isCleanerModuleGroup(value: string | null | undefined): value is CleanerModuleGroup {
    return (
        value === "ui-cleaner" ||
        value === "content-cleaner" ||
        value === "creator-cleaner" ||
        value === "video-cleaner"
    );
}

function isModuleGroupEnabled(group: CleanerModuleGroup): boolean {
    if (!Config.config) {
        return true;
    }
    switch (group) {
        case "ui-cleaner":
            return Config.config.enableUiCleaner !== false;
        case "content-cleaner":
            return Config.config.enableContentCleaner !== false;
        case "creator-cleaner":
            return Config.config.enableCreatorCleaner !== false;
        case "video-cleaner":
            return !Config.config.disableSkipping;
        default:
            return assertNever(group);
    }
}

function setModuleGroupEnabled(group: CleanerModuleGroup, enabled: boolean): void {
    if (!Config.config) {
        return;
    }
    switch (group) {
        case "ui-cleaner":
            Config.config.enableUiCleaner = enabled;
            break;
        case "content-cleaner":
            Config.config.enableContentCleaner = enabled;
            break;
        case "creator-cleaner":
            Config.config.enableCreatorCleaner = enabled;
            if (
                enabled &&
                Config.config.cleanerEnableCreatorTypes === false &&
                Config.config.cleanerHideChargingVideos === false
            ) {
                Config.config.cleanerEnableCreatorTypes = true;
                Config.config.cleanerHideChargingVideos = true;
            }
            break;
        case "video-cleaner":
            Config.config.disableSkipping = !enabled;
            break;
        default:
            assertNever(group);
    }
}

function isSidebarTabDisabled(tabEl: HTMLElement): boolean {
    const groupAttr = tabEl.closest(".bc-nav-group")?.getAttribute("data-nav-group");
    if (!isCleanerModuleGroup(groupAttr)) return false;
    return !isModuleGroupEnabled(groupAttr);
}

function findFirstEnabledSidebarTab(): HTMLElement | null {
    const tabs = document.querySelectorAll<HTMLElement>(".tab-heading");
    for (let i = 0; i < tabs.length; i++) {
        if (!isSidebarTabDisabled(tabs[i])) {
            return tabs[i];
        }
    }
    return tabs[0] ?? null;
}

let syncSidebarModuleStatesFn: ((redirectIfActiveDisabled: boolean, updateHash: boolean) => void) | null = null;

function resolveSidebarTabElement(rawHash: string): HTMLElement | null {
    const clean = rawHash.replace(/^#/, "").trim();
    const mapped = TAB_HASH_ALIASES[clean] ?? clean;
    if (mapped) {
        const byTabId = document.querySelector<HTMLElement>(`.tab-heading[data-tab-id='${CSS.escape(mapped)}']`);
        if (byTabId && !isSidebarTabDisabled(byTabId)) return byTabId;
        const byFor = document.querySelector<HTMLElement>(`.tab-heading[data-for='${CSS.escape(mapped)}']`);
        if (byFor && !isSidebarTabDisabled(byFor)) return byFor;
    }
    const defaultTab = document.querySelector<HTMLElement>(".tab-heading[data-tab-id='ui-header']");
    if (defaultTab && !isSidebarTabDisabled(defaultTab)) return defaultTab;
    return findFirstEnabledSidebarTab();
}

const categoryChoosers: CategoryChooser[] = [];
const whitelistManagers: WhitelistManager[] = [];
const dependentOptionTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
let lastAutoProbeAt = 0;
let autoProbeInterval: ReturnType<typeof setInterval> | null = null;
const AUTO_PROBE_MIN_INTERVAL_MS = 3000;
const AUTO_PROBE_PERIOD_MS = 30000;

if (document.readyState === "complete") {
    init();
} else {
    document.addEventListener("DOMContentLoaded", init);
}

function syncOptionsThemeUI(): void {
    const mode: ThemeMode = normalizeThemeMode(Config.config.themeMode, Config.config.darkMode);
    const effective = resolveEffectiveTheme(mode, Config.config.darkMode);
    persistThemeModeHint(mode, Config.config.darkMode);
    const root = document.documentElement;
    root.classList.add("bc-no-transition");
    applyThemeToDocument(effective);
    setMessageNotice(effective === "dark");

    document.querySelectorAll<HTMLButtonElement>("#bc-sidebar-theme .bc-theme-opt").forEach((btn) => {
        btn.setAttribute("aria-checked", String(btn.dataset.themeMode === mode));
    });

    void root.offsetHeight;
    window.requestAnimationFrame(() => {
        root.classList.remove("bc-no-transition");
    });
}

async function init() {
    await waitFor(() => Config.config !== null && Config.local !== null, 5000, 10);

    // Apply and cache theme immediately before async locale fetch to avoid any theme flash
    const initialMode = normalizeThemeMode(Config.config.themeMode, Config.config.darkMode);
    persistThemeModeHint(initialMode, Config.config.darkMode);
    applyThemeToDocument(resolveEffectiveTheme(initialMode, Config.config.darkMode));

    await applyLanguagePreference(Config.config.language);
    localizeHtmlPage();

    // Bind sidebar language selector
    const languageSelect = document.getElementById("bc-language-select") as HTMLSelectElement | null;
    if (languageSelect) {
        languageSelect.value = normalizeLanguagePreference(Config.config.language);
        languageSelect.addEventListener("change", async () => {
            const next = languageSelect.value;
            if (!isValidLanguagePreference(next)) return;
            reloadingForLanguageChange = true;
            Config.config.language = next;
            await persistLanguagePreference(next);
            await applyLanguagePreference(next);
            window.location.reload();
        });
    }

    // Sync sidebar switcher UI and bind theme selection
    syncOptionsThemeUI();
    document.querySelectorAll<HTMLButtonElement>("#bc-sidebar-theme .bc-theme-opt").forEach((btn) => {
        btn.addEventListener("click", () => {
            const next = btn.dataset.themeMode;
            if (!isValidThemeMode(next)) return;
            const effective = resolveEffectiveTheme(next, Config.config.darkMode);
            persistThemeModeHint(next, effective === "dark");
            Config.config.themeMode = next;
            Config.config.darkMode = effective === "dark";
            syncOptionsThemeUI();
        });
    });
    subscribeSystemTheme(() => {
        const mode: ThemeMode = normalizeThemeMode(Config.config.themeMode, Config.config.darkMode);
        if (mode === "system") {
            syncOptionsThemeUI();
        }
    });

    // Legacy hash aliases normalize cleanly to grouped menu items
    const rawHashKey = location.hash.replace(/^#/, "");
    if (rawHashKey && rawHashKey !== "embed" && TAB_HASH_ALIASES[rawHashKey]) {
        const url = new URL(location.href);
        url.hash = TAB_HASH_ALIASES[rawHashKey];
        window.history.replaceState(null, "", url.toString());
    }

    // Selected sidebar item
    const initialMenuItem = resolveSidebarTabElement(location.hash === "#embed" ? "" : location.hash);
    if (initialMenuItem) {
        initialMenuItem.classList.add("selected");
        initialMenuItem.setAttribute("aria-current", "page");
    }

    const versionElement = document.getElementById("version");
    if (versionElement) {
        versionElement.textContent = "v" + chrome.runtime.getManifest().version;
    }

    // Remove header if needed
    if (window.location.hash === "#embed") {
        embed = true;
        for (const element of document.getElementsByClassName("titleBar")) {
            element.classList.add("hidden");
        }

        document.getElementById("options")?.classList.add("embed");
        createStickyHeader();
    } else {
        mountGhostBackdrop(document.getElementById("bc-ghost-backdrop"));
    }

    syncWhatsNewBanner();

    if (!Config.configSyncListeners.includes(optionsConfigUpdateListener)) {
        Config.configSyncListeners.push(optionsConfigUpdateListener);
    }

    if (!Config.configLocalListeners.includes(optionsLocalConfigUpdateListener)) {
        Config.configLocalListeners.push(optionsLocalConfigUpdateListener);
    }

    await waitFor(() => Config.config !== null);

    const optionsContainer = document.getElementById("options");

    // Grouped sidebar tab interaction
    const activateSidebarTab = (tabEl: HTMLElement, updateHash: boolean) => {
        if (isSidebarTabDisabled(tabEl)) return;
        const tabFor = tabEl.getAttribute("data-for");
        const tabId = tabEl.getAttribute("data-tab-id") || tabFor;
        const cleanerTabAttr = tabEl.getAttribute("data-cleaner-tab");
        if (!tabFor) return;

        if (!embed && updateHash && tabId) {
            location.hash = tabId;
        }

        createStickyHeader();

        document.querySelectorAll<HTMLElement>(".tab-heading").forEach((element) => {
            element.classList.remove("selected");
            element.removeAttribute("aria-current");
        });
        optionsContainer.querySelectorAll<HTMLElement>(".option-group").forEach((element) => {
            element.classList.add("hidden");
        });

        tabEl.classList.add("selected");
        tabEl.setAttribute("aria-current", "page");
        document.getElementById(tabFor)?.classList.remove("hidden");
        optionsContainer.scrollTop = 0;

        if (tabFor === "cleaner" && isCleanerTabId(cleanerTabAttr)) {
            cleanerPreferencesHandle?.setActiveTab(cleanerTabAttr);
        }

        if (tabFor === "advanced") {
            autoProbeAllServers();
            refreshCacheStats();
        }
    };

    const syncSidebarModuleStates = (redirectIfActiveDisabled: boolean, updateHash: boolean) => {
        const navGroups = document.querySelectorAll<HTMLElement>(".bc-nav-group[data-nav-group]");
        for (let i = 0; i < navGroups.length; i++) {
            const groupEl = navGroups[i];
            const groupAttr = groupEl.getAttribute("data-nav-group");
            if (!isCleanerModuleGroup(groupAttr)) continue;

            const enabled = isModuleGroupEnabled(groupAttr);
            groupEl.classList.toggle("is-disabled", !enabled);
            groupEl.setAttribute("data-module-enabled", String(enabled));

            const toggleInput = groupEl.querySelector<HTMLInputElement>(
                `input[data-module-toggle="${groupAttr}"]`
            );
            if (toggleInput) {
                toggleInput.checked = enabled;
            }

            const buttons = groupEl.querySelectorAll<HTMLButtonElement>(".tab-heading");
            for (let j = 0; j < buttons.length; j++) {
                buttons[j].disabled = !enabled;
                buttons[j].setAttribute("aria-disabled", String(!enabled));
            }
        }

        if (redirectIfActiveDisabled) {
            const selectedTab = document.querySelector<HTMLElement>(".tab-heading.selected");
            if (!selectedTab || isSidebarTabDisabled(selectedTab)) {
                const fallbackTab = findFirstEnabledSidebarTab();
                if (fallbackTab) {
                    activateSidebarTab(fallbackTab, updateHash);
                }
            }
        }
    };
    syncSidebarModuleStatesFn = syncSidebarModuleStates;

    // Mount Bili-Cleaner Preferences & activate initial grouped sidebar view
    const initialCleanerTabAttr = initialMenuItem?.getAttribute("data-cleaner-tab");
    const initialCleanerTab: CleanerTabId = isCleanerTabId(initialCleanerTabAttr) ? initialCleanerTabAttr : "ui-header";
    cleanerPreferencesHandle = mountCleanerPreferences(
        document.getElementById("bili-cleaner-root"),
        initialCleanerTab
    );
    mountSettingsSyncSection(document.getElementById("bc-settings-sync-root"));
    mountSidebarSyncStatus(document.getElementById("bc-sidebar-sync-root"), () => {
        const syncTab = document.querySelector<HTMLElement>('.tab-heading[data-tab-id="sync-data"]');
        if (syncTab) {
            activateSidebarTab(syncTab, true);
        }
    });
    const initialPanelId = initialMenuItem?.getAttribute("data-for") || "cleaner";
    document.getElementById(initialPanelId)?.classList.remove("hidden");

    const tabElements = Array.from(document.querySelectorAll<HTMLElement>(".tab-heading"));
    for (const tabEl of tabElements) {
        tabEl.addEventListener("click", () => activateSidebarTab(tabEl, true));
    }

    const moduleToggles = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-module-toggle]"));
    for (const toggleInput of moduleToggles) {
        toggleInput.addEventListener("change", () => {
            const groupAttr = toggleInput.getAttribute("data-module-toggle");
            if (!isCleanerModuleGroup(groupAttr)) return;
            setModuleGroupEnabled(groupAttr, toggleInput.checked);
            syncSidebarModuleStates(true, true);
        });
    }
    syncSidebarModuleStates(true, false);

    if (!embed) {
        window.addEventListener("hashchange", () => {
            const matched = resolveSidebarTabElement(location.hash);
            if (matched) {
                activateSidebarTab(matched, false);
            }
        });
    }

    // Set all of the option controls to the current config
    const optionsElements = optionsContainer.querySelectorAll("*");

    for (let i = 0; i < optionsElements.length; i++) {
        const dependentOnName = optionsElements[i].getAttribute("data-dependent-on");
        const dependentOn = optionsContainer.querySelector(`[data-sync='${dependentOnName}']`);
        let isDependentOnReversed = false;
        if (dependentOn) {
            isDependentOnReversed =
                dependentOn.getAttribute("data-toggle-type") === "reverse" ||
                optionsElements[i].getAttribute("data-dependent-on-inverted") === "true";
        }

        if (
            (await shouldHideOption(optionsElements[i])) ||
            (dependentOn && (isDependentOnReversed ? Config.config[dependentOnName] : !Config.config[dependentOnName]))
        ) {
            optionsElements[i].classList.add("hidden", "hiding");
            if (!dependentOn) continue;
        }

        const option = optionsElements[i].getAttribute("data-sync");

        switch (optionsElements[i].getAttribute("data-type")) {
            case "toggle": {
                const optionResult = Config.config[option];

                const checkbox = optionsElements[i].querySelector("input");
                const reverse = optionsElements[i].getAttribute("data-toggle-type") === "reverse";

                const confirmMessage = optionsElements[i].getAttribute("data-confirm-message");
                const confirmOnTrue = optionsElements[i].getAttribute("data-confirm-on") !== "false";

                if (optionResult != undefined) checkbox.checked = reverse ? !optionResult : optionResult;

                checkbox.addEventListener("click", async () => {
                    if (
                        confirmMessage &&
                        ((confirmOnTrue && checkbox.checked) || (!confirmOnTrue && !checkbox.checked)) &&
                        !confirm(chrome.i18n.getMessage(confirmMessage))
                    ) {
                        checkbox.checked = !checkbox.checked;
                        return;
                    }

                    Config.config[option] = reverse ? !checkbox.checked : checkbox.checked;

                    switch (option) {
                        case "enableCache":
                            if (checkbox.checked) {
                                refreshCacheStats();
                            } else {
                                chrome.runtime.sendMessage({ message: "clearAllCache" });
                            }
                            break;
                    }

                    void updateDependentOptions(optionsContainer, option);
                });
                break;
            }
            case "text-change": {
                const textChangeInput = <HTMLInputElement>optionsElements[i].querySelector(".option-text-box");
                const textChangeSetButton = <HTMLButtonElement>optionsElements[i].querySelector(".text-change-set");

                textChangeInput.value = option === "serverAddress" ? getEffectiveServers().primary : Config.config[option];

                textChangeSetButton.addEventListener("click", async () => {
                    switch (option) {
                        case "serverAddress": {
                            const result = validateServerAddress(textChangeInput.value);

                            if (result !== null) {
                                textChangeInput.value = result;
                            } else {
                                return;
                            }

                            if (!(await requestServerPermissions([textChangeInput.value]))) return;

                            break;
                        }
                    }

                    if (option === "serverAddress") {
                        setPrimaryServer(textChangeInput.value);
                        updatePrimaryServerSaveButton(textChangeInput, textChangeSetButton);
                        setTimeout(() => probeServerNode(textChangeInput.value), 100);
                    } else {
                        Config.config[option] = textChangeInput.value;
                    }
                });

                const textChangeResetButton = <HTMLElement>optionsElements[i].querySelector(".text-change-reset");
                textChangeResetButton.addEventListener("click", () => {
                    if (!confirm(chrome.i18n.getMessage("areYouSureReset"))) return;

                    if (option === "serverAddress") setPrimaryServer(null);
                    else Config.config[option] = Config.syncDefaults[option];

                    textChangeInput.value = option === "serverAddress" ? getEffectiveServers().primary : Config.config[option];
                    if (option === "serverAddress") {
                        updatePrimaryServerSaveButton(textChangeInput, textChangeSetButton);
                        setTimeout(() => autoProbeAllServers(true), 100);
                    }
                });

                if (option === "serverAddress") {
                    updatePrimaryServerSaveButton(textChangeInput, textChangeSetButton);
                    textChangeInput.addEventListener("input", () => {
                        updatePrimaryServerSaveButton(textChangeInput, textChangeSetButton);
                        if (isPrimaryServerAddressChanged(textChangeInput)) {
                            setPrimaryServerDisplayState(null, false);
                        } else {
                            refreshServerStatus();
                        }
                    });
                }

                break;
            }
            case "server-list": {
                setupServerList(optionsElements[i] as HTMLElement);
                break;
            }
            case "keybind-change": {
                const root = createRoot(optionsElements[i].querySelector("div"));
                root.render(React.createElement(KeybindComponent, { option: option }));
                break;
            }
            case "display": {
                updateDisplayElement(<HTMLElement>optionsElements[i]);
                break;
            }
            case "number-change": {
                const configValue = Config.config[option];
                const numberInput = optionsElements[i].querySelector("input");

                if (isNaN(configValue) || configValue < 0) {
                    numberInput.value = Config.syncDefaults[option];
                } else {
                    numberInput.value = configValue;
                }

                numberInput.addEventListener("input", () => {
                    Config.config[option] = numberInput.value;
                });

                break;
            }
            case "selector": {
                const configValue = Config.config[option];
                const selectorElement = optionsElements[i].querySelector(".selector-element") as HTMLSelectElement;
                selectorElement.value = configValue;

                selectorElement.addEventListener("change", () => {
                    let value: string | number = selectorElement.value;
                    if (!isNaN(Number(value))) value = Number(value);

                    const selectedOption = selectorElement.selectedOptions[0];
                    const confirmMessage = selectedOption.getAttribute("data-confirm-message");

                    if (confirmMessage && !confirm(chrome.i18n.getMessage(confirmMessage))) {
                        selectorElement.value = Config.config[option];
                        return;
                    }

                    Config.config[option] = value;
                });
                break;
            }
            case "react-CategoryChooserComponent":
                categoryChoosers.push(new CategoryChooser(optionsElements[i]));
                break;
            case "react-WhitelistManagerComponent":
                whitelistManagers.push(new WhitelistManager(optionsElements[i]));
                break;
            case "cache-stats": {
                setupCacheManagement(optionsElements[i] as HTMLElement);
                break;
            }
        }
    }

    window.addEventListener("scroll", () => createStickyHeader());

    optionsContainer.classList.add("animated");
}

function createStickyHeader() {
    const container = document.getElementById("options-container");
    const options = document.getElementById("options");

    if (!embed && window.pageYOffset > 90 && (window.innerHeight <= 770 || window.innerWidth <= 1200)) {
        if (!container.classList.contains("sticky")) {
            options.style.marginTop = options.offsetTop.toString() + "px";
            container.classList.add("sticky");
        }
    } else {
        options.style.marginTop = "unset";
        container.classList.remove("sticky");
    }
}

/**
 * Handle special cases where an option shouldn't show
 */
async function shouldHideOption(element: Element): Promise<boolean> {
    return (
        (element.getAttribute("data-private-only") === "true" && !(await isIncognitoAllowed())) ||
        (element.getAttribute("data-no-safari") === "true" && navigator.vendor === "Apple Computer, Inc.")
    );
}

/** Local clicks and storage updates share one cancellable visibility transition. */
async function updateDependentOptions(container: Element, key: string): Promise<void> {
    for (const dependent of container.querySelectorAll(`[data-dependent-on='${key}']`)) {
        const forceHide = await shouldHideOption(dependent);
        const source = container.querySelector(`[data-sync='${key}']`);
        const reverse =
            source?.getAttribute("data-toggle-type") === "reverse" ||
            dependent.getAttribute("data-dependent-on-inverted") === "true";
        const hidden = forceHide || (reverse ? !!Config.config[key] : !Config.config[key]);
        clearTimeout(dependentOptionTimers.get(dependent));
        if (hidden) dependent.classList.add("hiding");
        else dependent.classList.remove("hidden");
        dependentOptionTimers.set(
            dependent,
            setTimeout(
                () => {
                    if (hidden) dependent.classList.add("hidden");
                    else dependent.classList.remove("hiding");
                    dependentOptionTimers.delete(dependent);
                },
                hidden ? 400 : 1
            )
        );
    }
}

/**
 * Called when the config is updated
 */
function optionsConfigUpdateListener(changes: StorageChangesObject) {
    if ("language" in changes) {
        if (!reloadingForLanguageChange) {
            window.location.reload();
        }
        return;
    }

    if (
        "enableUiCleaner" in changes ||
        "enableContentCleaner" in changes ||
        "enableCreatorCleaner" in changes ||
        "disableSkipping" in changes
    ) {
        syncSidebarModuleStatesFn?.(true, false);
    }

    const optionsContainer = document.getElementById("options");
    const optionsElements = optionsContainer.querySelectorAll("*");

    for (let i = 0; i < optionsElements.length; i++) {
        const key = optionsElements[i].getAttribute("data-sync");
        if (key && key in changes) {
            const element = optionsElements[i];
            const type = element.getAttribute("data-type");
            if (type === "toggle") {
                const input = element.querySelector("input") as HTMLInputElement;
                if (input) {
                    input.checked =
                        element.getAttribute("data-toggle-type") === "reverse"
                            ? !Config.config[key]
                            : !!Config.config[key];
                }
            } else if (type === "selector") {
                const select = element.querySelector("select") as HTMLSelectElement;
                if (select) select.value = String(Config.config[key]);
            } else if (type === "number-change") {
                const input = element.querySelector("input") as HTMLInputElement;
                if (input && document.activeElement !== input) input.value = String(Config.config[key]);
            }
        }
        switch (optionsElements[i].getAttribute("data-type")) {
            case "display":
                updateDisplayElement(<HTMLElement>optionsElements[i]);
                break;
        }
    }

    for (const key of Object.keys(changes)) void updateDependentOptions(optionsContainer, key);

    if (changes.darkMode || changes.themeMode) {
        syncOptionsThemeUI();
    }

    if (changes.categorySelections) {
        for (const chooser of categoryChoosers) {
            chooser.update();
        }
    }

    if (changes.whitelistedChannels) {
        for (const manager of whitelistManagers) {
            manager.update();
        }
    }

    if (changes.serverPreferences || changes.serverAddress || changes.mirrorServerAddresses) {
        refreshServerStatus();
    }
}

function createSparkleIconSvg(): SVGSVGElement {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "17");
    svg.setAttribute("height", "17");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.85");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const p1 = document.createElementNS(ns, "path");
    p1.setAttribute("d", "M12 3l1.9 4.7L18.6 9.6l-4.7 1.9L12 16.2l-1.9-4.7-4.7-1.9 4.7-1.9L12 3Z");
    const p2 = document.createElementNS(ns, "path");
    p2.setAttribute("d", "M19 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z");
    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
}

function createDismissIconSvg(): SVGSVGElement {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", "14");
    svg.setAttribute("height", "14");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("aria-hidden", "true");

    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M4 4l8 8M12 4l-8 8");
    svg.appendChild(path);
    return svg;
}

function acknowledgeWhatsNew(pendingVersion: string): void {
    if (!Config.local) return;
    const nextLastSeen = computeNextLastSeenVersion(
        chrome.runtime.getManifest().version,
        pendingVersion,
        Config.local.lastSeenWhatsNewVersion
    );
    if (nextLastSeen) {
        Config.local.lastSeenWhatsNewVersion = nextLastSeen;
    }
    Config.local.pendingWhatsNewVersion = null;
    syncWhatsNewBanner();
}

function syncWhatsNewBanner(): void {
    const banner = document.getElementById("bc-whats-new-banner");
    const versionElement = document.getElementById("version");
    const pendingVersion = Config.local
        ? resolvePendingWhatsNewVersion(
              Config.local.pendingWhatsNewVersion,
              Config.local.lastSeenWhatsNewVersion
          )
        : null;

    if (versionElement) {
        if (pendingVersion) {
            versionElement.setAttribute("data-has-update", "true");
            versionElement.title =
                chrome.i18n.getMessage("whatsNewBannerTitle", [`v${pendingVersion}`]) ||
                chrome.i18n.getMessage("whatsNewOpenTooltip");
        } else {
            versionElement.removeAttribute("data-has-update");
            versionElement.title = chrome.i18n.getMessage("whatsNewOpenTooltip");
        }
    }

    if (!banner) return;
    if (embed || !pendingVersion) {
        banner.classList.add("hidden");
        banner.replaceChildren();
        return;
    }

    const entry = getWhatsNewReleaseEntry(pendingVersion);
    const titleText = chrome.i18n.getMessage("whatsNewBannerTitle", [`v${pendingVersion}`]);
    const descText = entry
        ? chrome.i18n.getMessage(entry.summaryKey)
        : chrome.i18n.getMessage("whatsNewBannerFallbackDesc", [`v${pendingVersion}`]);

    banner.replaceChildren();

    const main = document.createElement("div");
    main.className = "bc-whats-new-banner-main";

    const iconWrap = document.createElement("span");
    iconWrap.className = "bc-whats-new-banner-icon";
    iconWrap.appendChild(createSparkleIconSvg());

    const copy = document.createElement("div");
    copy.className = "bc-whats-new-banner-copy";

    const titleRow = document.createElement("div");
    titleRow.className = "bc-whats-new-banner-title-row";

    const title = document.createElement("h2");
    title.className = "bc-whats-new-banner-title";
    title.textContent = titleText;

    const chip = document.createElement("span");
    chip.className = "bc-whats-new-banner-badge";
    chip.textContent = chrome.i18n.getMessage("whatsNewUnreadChip");

    titleRow.appendChild(title);
    titleRow.appendChild(chip);

    const desc = document.createElement("p");
    desc.className = "bc-whats-new-banner-desc";
    desc.textContent = descText;

    copy.appendChild(titleRow);
    copy.appendChild(desc);
    main.appendChild(iconWrap);
    main.appendChild(copy);

    const actions = document.createElement("div");
    actions.className = "bc-whats-new-banner-actions";

    const viewTipsBtn = document.createElement("a");
    viewTipsBtn.className = "bc-whats-new-btn bc-whats-new-btn-primary";
    viewTipsBtn.href = "../whats-new/index.html";
    viewTipsBtn.target = "_blank";
    viewTipsBtn.rel = "noopener noreferrer";
    viewTipsBtn.textContent = chrome.i18n.getMessage("whatsNewBannerOpenTips");

    const releaseBtn = document.createElement("a");
    releaseBtn.className = "bc-whats-new-btn bc-whats-new-btn-secondary";
    releaseBtn.href = getReleasePageUrl(pendingVersion);
    releaseBtn.target = "_blank";
    releaseBtn.rel = "noopener noreferrer";
    releaseBtn.textContent = chrome.i18n.getMessage("whatsNewViewRelease");

    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "bc-whats-new-dismiss";
    const dismissLabel = chrome.i18n.getMessage("whatsNewDismiss");
    dismissBtn.setAttribute("data-bc-tip", dismissLabel);
    dismissBtn.setAttribute("data-bc-tip-align", "right");
    dismissBtn.setAttribute("aria-label", dismissLabel);
    dismissBtn.appendChild(createDismissIconSvg());
    dismissBtn.addEventListener("click", () => {
        acknowledgeWhatsNew(pendingVersion);
    });

    actions.appendChild(viewTipsBtn);
    actions.appendChild(releaseBtn);
    actions.appendChild(dismissBtn);

    banner.appendChild(main);
    banner.appendChild(actions);
    banner.classList.remove("hidden");
}

function optionsLocalConfigUpdateListener(changes: StorageChangesObject) {
    if (changes[SERVER_ROUTER_STORAGE_KEY] || changes.officialServers) {
        refreshServerStatus();
    }
    if ("pendingWhatsNewVersion" in changes || "lastSeenWhatsNewVersion" in changes) {
        syncWhatsNewBanner();
    }
}

/**
 * Will set display elements to the proper text
 */
function updateDisplayElement(element: HTMLElement) {
    const displayOption = element.getAttribute("data-sync");
    const displayText = Config.config[displayOption];
    element.innerText = displayText;
}

/**
 * Validates the value used for the database server address.
 * Returns null and alerts the user if there is an issue.
 */
function validateServerAddress(input: string): string {
    input = normalizeServerAddress(input);

    if (!input.startsWith("https://") && !input.startsWith("http://")) {
        showMessage(chrome.i18n.getMessage("customAddressError", "error"));
        return null;
    }

    return input;
}

function getServerPermissionPattern(address: string): string | null {
    try {
        const url = new URL(address);
        return `${url.protocol}//${url.hostname}/*`;
    } catch {
        return null;
    }
}

async function requestServerPermissions(addresses: string[]): Promise<boolean> {
    const origins = [
        ...new Set(addresses.map(getServerPermissionPattern).filter((origin): origin is string => origin !== null)),
    ];
    if (origins.length === 0) return true;

    const hasPermissions = await new Promise<boolean>((resolve) => {
        chrome.permissions.contains({ origins, permissions: [] }, resolve);
    });
    if (hasPermissions) return true;

    return new Promise<boolean>((resolve) => {
        chrome.permissions.request({ origins, permissions: [] }, resolve);
    });
}

function setupServerList(element: HTMLElement): void {
    const input = element.querySelector(".server-new-address") as HTMLInputElement;
    const addButton = element.querySelector(".server-add-button") as HTMLButtonElement;
    const resetButton = element.querySelector(".server-list-reset") as HTMLButtonElement;
    const container = element.querySelector("#serverNodeList") as HTMLElement;
    const toggleButton = element.querySelector("#serverMirrorToggle") as HTMLButtonElement;
    const toggleCaret = toggleButton.querySelector(".server-mirror-caret") as HTMLElement;
    const mirrorContent = element.querySelector("#serverMirrorContent") as HTMLElement;

    const addServer = async (): Promise<void> => {
        const address = validateServerAddress(input.value);
        if (!address || !(await requestServerPermissions([address]))) return;

        addConfiguredServer(address);

        input.value = "";
        addButton.disabled = true;
        setTimeout(() => probeServerNode(address, addButton), 100);
    };

    addButton.addEventListener("click", addServer);
    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") void addServer();
    });

    resetButton.addEventListener("click", () => {
        if (!confirm(chrome.i18n.getMessage("areYouSureReset"))) return;
        resetServerList();
        setTimeout(() => autoProbeAllServers(true), 100);
    });

    toggleButton.addEventListener("click", () => {
        const expanded = toggleButton.getAttribute("aria-expanded") === "true";
        toggleButton.setAttribute("aria-expanded", String(!expanded));
        toggleButton.setAttribute(
            "aria-label",
            chrome.i18n.getMessage(expanded ? "expandMirrorServers" : "collapseMirrorServers")
        );
        toggleCaret.textContent = expanded ? "▶" : "▼";
        mirrorContent.hidden = expanded;
        if (!expanded) {
            autoProbeAllServers();
        }
    });

    container.addEventListener("click", (event) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-server-action]");
        const row = button?.closest<HTMLElement>(".server-node-row");
        const address = row?.dataset.serverAddress;
        if (!button || !address) return;

        if (button.dataset.serverAction === "remove") {
            removeServer(address);
        }
    });

    refreshServerStatus();
    // Automatically check server health on page load and periodically while viewing Server & Cache
    setTimeout(() => autoProbeAllServers(true), 150);
    if (autoProbeInterval !== null) clearInterval(autoProbeInterval);
    autoProbeInterval = setInterval(() => {
        const advancedPanel = document.getElementById("advanced");
        if (!document.hidden && advancedPanel && !advancedPanel.classList.contains("hidden")) {
            autoProbeAllServers();
        }
    }, AUTO_PROBE_PERIOD_MS);
}

function autoProbeAllServers(force = false): void {
    const now = Date.now();
    if (!force && now - lastAutoProbeAt < AUTO_PROBE_MIN_INTERVAL_MS) return;
    lastAutoProbeAt = now;

    const effective = getEffectiveServers();
    const addresses = [effective.primary, ...effective.mirrors]
        .map(normalizeServerAddress)
        .filter((addr, idx, arr) => Boolean(addr) && arr.indexOf(addr) === idx);

    for (const address of addresses) {
        probeServerNode(address);
    }
}

function probeServerNode(address: string, button?: HTMLButtonElement): void {
    if (button) button.disabled = true;
    setServerNodeChecking(address);

    chrome.runtime.sendMessage({ message: "probeServerNode", address }, (status: ServerRouterStatus) => {
        if (button) button.disabled = false;
        if (chrome.runtime.lastError || !status) {
            refreshServerStatus();
            return;
        }

        renderServerStatus(status);
    });
}

function setServerNodeChecking(address: string): void {
    if (normalizeServerAddress(address) === normalizeServerAddress(getEffectiveServers().primary)) {
        const primaryRow = document.getElementById("primaryServerRow");
        setPrimaryServerDisplayState("checking", Boolean(primaryRow?.classList.contains("active")));
    }

    const row = [...document.querySelectorAll<HTMLElement>(".server-node-row")].find(
        (element) => element.dataset.serverAddress === address
    );
    if (!row) return;

    setServerRowState(row, "checking");
    const state = row.querySelector(".server-node-state");
    if (state) setServerNodeState(state as HTMLElement, "checking");
}

function refreshServerStatus(): void {
    if (!document.getElementById("serverNodeList")) return;

    chrome.runtime.sendMessage({ message: "getServerStatus" }, (status: ServerRouterStatus) => {
        if (chrome.runtime.lastError || !status || !Array.isArray(status.nodes)) return;
        renderServerStatus(status);
    });
}

function renderServerStatus(status: ServerRouterStatus): void {
    if (!status || !Array.isArray(status.nodes)) return;
    const container = document.getElementById("serverNodeList");
    const primaryRow = document.getElementById("primaryServerRow");
    const primaryHealth = document.getElementById("primaryServerHealth");
    const mirrorState = document.getElementById("serverMirrorState");
    const mirrorHeading = mirrorState?.closest<HTMLElement>(".server-mirror-heading");
    const count = document.getElementById("serverNodeCount");
    if (!container || !primaryRow || !primaryHealth || !mirrorState || !mirrorHeading || !count) {
        return;
    }

    const primaryInput = primaryRow.querySelector<HTMLInputElement>(".server-address-input");
    const primaryAddress = normalizeServerAddress(getEffectiveServers().primary);
    const primaryRole = primaryRow.querySelector<HTMLElement>(".server-node-role");
    const primaryKind = getServerKind(primaryAddress, getOfficialServers());
    primaryRow.dataset.serverKind = primaryKind;
    if (primaryRole) primaryRole.textContent = chrome.i18n.getMessage(SERVER_KIND_MESSAGE[primaryKind]);
    const primarySource = document.getElementById("primaryServerSource");
    if (primarySource) {
        primarySource.textContent = chrome.i18n.getMessage(
            Config.config.serverPreferences.primary === null ? "serverSourceOfficial" : "serverSourceManual"
        );
    }
    if (
        primaryInput &&
        primaryInput.dataset.resolvedAddress !== primaryAddress &&
        document.activeElement !== primaryInput &&
        (!primaryInput.dataset.resolvedAddress || primaryInput.value === primaryInput.dataset.resolvedAddress)
    ) {
        primaryInput.value = primaryAddress;
        const save = primaryRow.querySelector<HTMLButtonElement>(".text-change-set");
        if (save) updatePrimaryServerSaveButton(primaryInput, save);
    }
    const primary = status.nodes.find((node) => node.address === primaryAddress);
    if (primaryInput) primaryInput.dataset.resolvedAddress = primaryAddress;
    if (primaryInput && isPrimaryServerAddressChanged(primaryInput)) {
        setPrimaryServerDisplayState(null, false);
    } else if (primary) {
        setServerNodeState(primaryHealth, primary.healthState);
        setServerRowState(primaryRow, primary.healthState);
        primaryRow.classList.toggle("active", primary.active);
    } else {
        primaryHealth.className = "server-node-state";
        primaryHealth.textContent = chrome.i18n.getMessage("serverNodeUnknown");
        setServerRowState(primaryRow, null);
        primaryRow.classList.remove("active");
    }

    const mirrorAddresses = new Set(getEffectiveServers().mirrors.map(normalizeServerAddress));
    const mirrors = status.nodes.filter((node) => node.address !== primaryAddress && mirrorAddresses.has(node.address));
    count.textContent = chrome.i18n.getMessage("serverNodeCount", [String(mirrors.length)]);
    const mirrorHealth = getMirrorSummaryState(mirrors);
    mirrorState.hidden = mirrorHealth === null;
    setServerRowState(mirrorHeading, mirrorHealth);
    if (mirrorHealth) setServerNodeState(mirrorState, mirrorHealth);
    container.replaceChildren();

    if (mirrors.length === 0) {
        const empty = document.createElement("div");
        empty.className = "server-empty-state";
        empty.textContent = chrome.i18n.getMessage("serverNodeEmpty");
        container.append(empty);
        return;
    }

    for (const node of mirrors) {
        const row = document.createElement("div");
        row.className = `server-node-row ${node.healthState}${node.active ? " active" : ""}`;
        row.dataset.serverAddress = node.address;

        const copy = document.createElement("div");
        copy.className = "server-node-copy";

        const address = document.createElement("span");
        address.className = "server-node-address";
        address.textContent = node.address;

        const meta = document.createElement("div");
        meta.className = "server-node-meta";

        const kind = getServerKind(node.address, getOfficialServers());
        row.dataset.serverKind = kind;
        const badge = document.createElement("span");
        badge.className = `server-node-badge ${kind === "custom" ? "community" : "official"}`;
        badge.textContent = chrome.i18n.getMessage(SERVER_KIND_MESSAGE[kind]);
        meta.append(badge);
        const source = document.createElement("span");
        source.className = "server-node-badge";
        source.textContent = chrome.i18n.getMessage(
            Config.config.serverPreferences.added.includes(node.address)
                ? "serverSourceManual"
                : "serverSourceOfficial"
        );
        meta.append(source);

        copy.append(address, meta);

        const statusBlock = document.createElement("div");
        statusBlock.className = "server-node-status";

        const state = document.createElement("span");
        setServerNodeState(state, node.healthState);
        statusBlock.append(state);

        const nextProbeAt = node.openUntil > Date.now() ? node.openUntil : node.nextRecoveryProbeAt;
        if (nextProbeAt > Date.now()) {
            const retryTime = document.createElement("span");
            retryTime.className = "server-node-retry-time";
            retryTime.textContent = chrome.i18n.getMessage("serverNodeRetryAt", [
                new Date(nextProbeAt).toLocaleString(),
            ]);
            statusBlock.append(retryTime);
        }

        const actions = document.createElement("div");
        actions.className = "server-node-actions";
        actions.append(createServerNodeAction("removeServer", "remove"));

        row.append(copy, statusBlock, actions);
        container.append(row);
    }
}

type ServerNodeDisplayState = ServerRouterStatus["nodes"][number]["healthState"] | "checking";

function setServerNodeState(element: HTMLElement, state: ServerNodeDisplayState): void {
    element.className = `server-node-state ${state}`;
    element.textContent = chrome.i18n.getMessage(
        {
            available: "serverNodeAvailable",
            open: "serverNodeOpen",
            recovering: "serverNodeRecovering",
            checking: "serverNodeChecking",
        }[state]
    );
}

function setServerRowState(element: HTMLElement, state: ServerNodeDisplayState | null): void {
    element.classList.remove("available", "open", "recovering", "checking");
    if (state) element.classList.add(state);
}

function isPrimaryServerAddressChanged(input: HTMLInputElement): boolean {
    return normalizeServerAddress(input.value) !== normalizeServerAddress(getEffectiveServers().primary);
}

function updatePrimaryServerSaveButton(input: HTMLInputElement, button: HTMLButtonElement): void {
    button.disabled = !isPrimaryServerAddressChanged(input);
}

function setPrimaryServerDisplayState(state: ServerNodeDisplayState | null, active: boolean): void {
    const primaryHealth = document.getElementById("primaryServerHealth");
    const primaryRow = document.getElementById("primaryServerRow");
    if (!primaryHealth || !primaryRow) return;

    if (state) {
        setServerNodeState(primaryHealth, state);
    } else {
        primaryHealth.className = "server-node-state";
        primaryHealth.textContent = chrome.i18n.getMessage("serverNodeUnknown");
    }
    setServerRowState(primaryRow, state);
    primaryRow.classList.toggle("active", active);
}

function getMirrorSummaryState(
    mirrors: ServerRouterStatus["nodes"]
): ServerRouterStatus["nodes"][number]["healthState"] | null {
    if (mirrors.length === 0) return null;
    if (mirrors.some((node) => node.healthState === "available")) return "available";
    if (mirrors.some((node) => node.healthState === "recovering")) return "recovering";
    return "open";
}

function createServerNodeAction(message: string, action: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.className = "server-node-action";
    button.type = "button";
    button.dataset.serverAction = action;
    button.textContent = chrome.i18n.getMessage(message);
    return button;
}

function isIncognitoAllowed(): Promise<boolean> {
    return new Promise((resolve) => chrome.extension.isAllowedIncognitoAccess(resolve));
}

/**
 * Setup cache management functionality
 */
function setupCacheManagement(element: HTMLElement) {
    const clearButton = element.querySelector("#clearAllCache") as HTMLElement;

    refreshCacheStats();

    clearButton?.addEventListener("click", () => {
        const confirmMessage = clearButton.getAttribute("data-confirm-message");
        if (confirmMessage && !confirm(chrome.i18n.getMessage(confirmMessage))) {
            return;
        }
        clearAllCache();
    });
}

/**
 * Refresh cache statistics display
 */
function refreshCacheStats() {
    if (!Config.config?.enableCache) {
        updateCacheStatsDisplay({
            segments: { entryCount: 0, sizeBytes: 0, dailyStats: { date: "", hits: 0, sizeBytes: 0 } },
            videoLabels: { entryCount: 0, sizeBytes: 0, dailyStats: { date: "", hits: 0, sizeBytes: 0 } },
        });
        return;
    }

    chrome.runtime.sendMessage({ message: "getCacheStats" }, (response) => {
        if (response?.stats) {
            updateCacheStatsDisplay(response.stats);
        } else {
            updateCacheStatsDisplay({
                segments: {
                    entryCount: 0,
                    sizeBytes: 0,
                    dailyStats: { date: "", hits: 0, sizeBytes: 0 },
                },
                videoLabels: {
                    entryCount: 0,
                    sizeBytes: 0,
                    dailyStats: { date: "", hits: 0, sizeBytes: 0 },
                },
            });
        }
    });
}

/**
 * Clear all cache and refresh display
 */
function clearAllCache() {
    chrome.runtime.sendMessage({ message: "clearAllCache" }, (response) => {
        const error = chrome.runtime.lastError;
        if (response?.ok) {
            showMessage(chrome.i18n.getMessage("clearAllCacheSuccess"), "success");
            refreshCacheStats();
        } else {
            const detail = error?.message || response?.error;
            showMessage(
                `${chrome.i18n.getMessage("clearAllCacheFailed")}${detail ? `: ${detail}` : ""}`,
                "error"
            );
        }
    });
}

/**
 * Update cache statistics in the UI
 */
function updateCacheStatsDisplay(stats: { segments: CacheStats; videoLabels: CacheStats }) {
    const segmentSizeElement = document.getElementById("segmentCacheSize");
    const segmentEntriesElement = document.getElementById("segmentCacheEntries");
    const segmentHitsElement = document.getElementById("segmentCacheHits");
    const segmentDataRetrievedElement = document.getElementById("segmentCacheDataRetrieved");

    const videoLabelSizeElement = document.getElementById("videoLabelCacheSize");
    const videoLabelEntriesElement = document.getElementById("videoLabelCacheEntries");
    const videoLabelHitsElement = document.getElementById("videoLabelCacheHits");
    const videoLabelDataRetrievedElement = document.getElementById("videoLabelCacheDataRetrieved");

    const totalSizeElement = document.getElementById("totalCacheSize");
    const totalEntriesElement = document.getElementById("totalCacheEntries");
    const totalHitsElement = document.getElementById("totalCacheHits");
    const totalDataRetrievedElement = document.getElementById("totalCacheDataRetrieved");

    if (segmentSizeElement) {
        segmentSizeElement.textContent = Math.round(stats.segments.sizeBytes / 1024).toString();
    }
    if (segmentEntriesElement) {
        segmentEntriesElement.textContent = stats.segments.entryCount.toString();
    }
    if (segmentHitsElement) {
        segmentHitsElement.textContent = stats.segments.dailyStats?.hits.toString();
    }
    if (segmentDataRetrievedElement) {
        segmentDataRetrievedElement.textContent = Math.round(stats.segments.dailyStats?.sizeBytes / 1024).toString();
    }

    if (videoLabelEntriesElement) {
        videoLabelEntriesElement.textContent = stats.videoLabels.entryCount.toString();
    }
    if (videoLabelSizeElement) {
        videoLabelSizeElement.textContent = Math.round(stats.videoLabels.sizeBytes / 1024).toString();
    }
    if (videoLabelHitsElement) {
        videoLabelHitsElement.textContent = stats.videoLabels.dailyStats?.hits.toString();
    }
    if (videoLabelDataRetrievedElement) {
        videoLabelDataRetrievedElement.textContent = Math.round(
            stats.videoLabels.dailyStats?.sizeBytes / 1024
        ).toString();
    }

    if (totalSizeElement) {
        totalSizeElement.textContent = Math.round(
            (stats.segments.sizeBytes + stats.videoLabels.sizeBytes) / 1024
        ).toString();
    }
    if (totalEntriesElement) {
        totalEntriesElement.textContent = (stats.segments.entryCount + stats.videoLabels.entryCount).toString();
    }
    if (totalHitsElement) {
        totalHitsElement.textContent = (
            stats.segments.dailyStats?.hits + stats.videoLabels.dailyStats?.hits
        ).toString();
    }
    if (totalDataRetrievedElement) {
        totalDataRetrievedElement.textContent = Math.round(
            (stats.segments.dailyStats?.sizeBytes + stats.videoLabels.dailyStats?.sizeBytes) / 1024
        ).toString();
    }
}
