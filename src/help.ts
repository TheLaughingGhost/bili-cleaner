import Config from "./config";
import type { StorageChangesObject } from "./config/config";
import { waitFor } from "./utils/";
import { applyLanguagePreference } from "./utils/i18n";
import { localizeHtmlPage } from "./utils/setup";
import { applyThemeToDocument, resolveEffectiveTheme, subscribeSystemTheme } from "./utils/theme";

if (document.readyState === "complete") {
    init();
} else {
    document.addEventListener("DOMContentLoaded", init);
}

async function init() {
    await waitFor(() => Config.config !== null);
    await applyLanguagePreference(Config.config.language);
    localizeHtmlPage();

    const versionElement = document.getElementById("welcome-version");
    if (versionElement) {
        versionElement.textContent = "v" + chrome.runtime.getManifest().version;
    }

    const syncTheme = (changes?: StorageChangesObject) => {
        if (changes && "language" in changes) {
            window.location.reload();
            return;
        }
        applyThemeToDocument(resolveEffectiveTheme(Config.config.themeMode, Config.config.darkMode));
    };
    syncTheme();
    Config.configSyncListeners.push(syncTheme);
    subscribeSystemTheme(() => syncTheme());
}
