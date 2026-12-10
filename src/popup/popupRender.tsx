import * as React from "react";
import { createRoot } from "react-dom/client";
import Config from "../config";
import { waitFor } from "../utils/index";
import { applyLanguagePreference } from "../utils/i18n";
import { applyThemeToDocument, persistThemeModeHint, resolveEffectiveTheme } from "../utils/theme";
import App from "./app";

document.body.innerHTML = '<div id="app"></div>';

// To prevent clickjacking
let allowPopup = window === window.top;
window.addEventListener("message", async (e): Promise<void> => {
    if (e.source !== window.parent) return;
    if (e.origin.endsWith(".bilibili.com")) {
        allowPopup = true;

        if (e.data && e.data?.type === "style") {
            const style = document.createElement("style");
            style.textContent = e.data.css;
            document.head.appendChild(style);
        }
    }
});

waitFor(() => Config.config !== null && allowPopup, 5000, 5).then(async () => {
    persistThemeModeHint(Config.config.themeMode, Config.config.darkMode);
    applyThemeToDocument(resolveEffectiveTheme(Config.config.themeMode, Config.config.darkMode));
    await applyLanguagePreference(Config.config.language);
    const root = createRoot(document.getElementById("app"));
    root.render(<App />);
    setTimeout(() => {
        document.getElementById("sponsorblockPopup")?.classList.remove("sb-preload");
    }, 10);
});
