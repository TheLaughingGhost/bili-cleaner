import * as React from "react";
import { createRoot } from "react-dom/client";
import Config from "../config";
import { waitFor } from "../utils/index";
import { applyLanguagePreference } from "../utils/i18n";
import { applyThemeToDocument, persistThemeModeHint, resolveEffectiveTheme } from "../utils/theme";
import App from "./app";

document.body.innerHTML = '<div id="app"></div>';

waitFor(() => Config.config !== null, 5000, 5).then(async () => {
    persistThemeModeHint(Config.config.themeMode, Config.config.darkMode);
    applyThemeToDocument(resolveEffectiveTheme(Config.config.themeMode, Config.config.darkMode));
    await applyLanguagePreference(Config.config.language);
    const mountEl = document.getElementById("app");
    if (!mountEl) return;
    const root = createRoot(mountEl);
    root.render(<App />);
    setTimeout(() => {
        document.getElementById("sponsorblockPopup")?.classList.remove("sb-preload");
    }, 10);
});
