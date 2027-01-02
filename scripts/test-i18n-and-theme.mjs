import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { applyLanguagePreference, isExtensionPage } from "../src/utils/i18n.ts";
import {
    THEME_MODE_STORAGE_KEY,
    normalizeThemeMode,
    persistThemeModeHint,
    readThemeModeHint,
    resolveEffectiveTheme,
} from "../src/utils/theme.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("isExtensionPage distinguishes extension pages from host websites", () => {
    assert.equal(isExtensionPage({ protocol: "chrome-extension:" }), true);
    assert.equal(isExtensionPage({ protocol: "moz-extension:" }), true);
    assert.equal(isExtensionPage({ protocol: "safari-web-extension:" }), true);
    assert.equal(isExtensionPage({ protocol: "extension:" }), true);

    assert.equal(isExtensionPage({ protocol: "https:" }), false);
    assert.equal(isExtensionPage({ protocol: "http:" }), false);
    assert.equal(isExtensionPage({ protocol: "file:" }), false);
    assert.equal(isExtensionPage(null), false);
});

test("applyLanguagePreference never mutates host website <html lang> (protects Bilibili font shaping)", async () => {
    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    const prevChrome = globalThis.chrome;
    const prevFetch = globalThis.fetch;

    try {
        const docEl = { lang: "zh-Hans" };
        globalThis.document = { documentElement: docEl };
        globalThis.window = { location: { protocol: "https:", href: "https://www.bilibili.com/video/BV1xx411c7mD" } };
        globalThis.chrome = {
            runtime: { getURL: (p) => `chrome-extension://test/${p}` },
            i18n: {
                getMessage: (k) => k,
                getUILanguage: () => "en-US",
            },
        };
        globalThis.fetch = async () => ({
            ok: true,
            json: async () => ({ fullName: { message: "Bili-Cleaner" } }),
        });

        await applyLanguagePreference("en");
        assert.equal(docEl.lang, "zh-Hans", "host page lang must remain untouched for en preference");

        await applyLanguagePreference("zh_TW");
        assert.equal(docEl.lang, "zh-Hans", "host page lang must remain untouched for zh_TW preference");

        await applyLanguagePreference("zh_HK");
        assert.equal(docEl.lang, "zh-Hans", "host page lang must remain untouched for zh_HK preference");

        await applyLanguagePreference("ja");
        assert.equal(docEl.lang, "zh-Hans", "host page lang must remain untouched for ja preference");

        await applyLanguagePreference("auto");
        assert.equal(docEl.lang, "zh-Hans", "host page lang must remain untouched for auto preference");

        // On extension pages, documentElement.lang SHOULD update cleanly
        globalThis.window = { location: { protocol: "chrome-extension:", href: "chrome-extension://test/options/options.html" } };
        await applyLanguagePreference("zh_TW");
        assert.equal(docEl.lang, "zh-TW", "extension page lang should update to zh-TW");

        await applyLanguagePreference("zh_HK");
        assert.equal(docEl.lang, "zh-HK", "extension page lang should update to zh-HK");

        await applyLanguagePreference("ja");
        assert.equal(docEl.lang, "ja", "extension page lang should update to ja");

        await applyLanguagePreference("en");
        assert.equal(docEl.lang, "en", "extension page lang should update to en");
    } finally {
        globalThis.window = prevWindow;
        globalThis.document = prevDocument;
        globalThis.chrome = prevChrome;
        globalThis.fetch = prevFetch;
    }
});

test("theme mode hint persistence and resolution work synchronously without dark flash", () => {
    const map = new Map();
    const fakeStorage = {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
    };

    assert.equal(readThemeModeHint(fakeStorage), null);
    assert.equal(normalizeThemeMode("light", true), "light");
    assert.equal(normalizeThemeMode("invalid", false), "light");
    assert.equal(normalizeThemeMode(undefined, true), "system");

    persistThemeModeHint("light", false, fakeStorage);
    assert.equal(map.get(THEME_MODE_STORAGE_KEY), "light");
    assert.equal(readThemeModeHint(fakeStorage), "light");
    assert.equal(resolveEffectiveTheme("light", true, true), "light");

    persistThemeModeHint("dark", true, fakeStorage);
    assert.equal(readThemeModeHint(fakeStorage), "dark");
    assert.equal(resolveEffectiveTheme("dark", false, false), "dark");

    persistThemeModeHint("system", true, fakeStorage);
    assert.equal(readThemeModeHint(fakeStorage), "system");
    assert.equal(resolveEffectiveTheme("system", true, false), "light");
    assert.equal(resolveEffectiveTheme("system", false, true), "dark");
});

test("all themed extension HTML pages load theme-init.js before their stylesheets", () => {
    const htmlPages = [
        "public/options/options.html",
        "public/popup.html",
        "public/help/index.html",
        "public/whats-new/index.html",
        "public/contributions/index.html",
    ];
    for (const rel of htmlPages) {
        const html = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
        const initIdx = html.indexOf("theme-init.js");
        const cssIdx = html.search(/<link[^>]+rel=["']stylesheet["']/i);
        assert.ok(initIdx > 0, `${rel} must include theme-init.js`);
        assert.ok(cssIdx > 0, `${rel} must include a stylesheet`);
        assert.ok(initIdx < cssIdx, `${rel} must execute theme-init.js before stylesheets paint`);
    }
});

test("popup.css scopes body and form font rules to #sponsorBlockPopupBody", () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, "public/popup.css"), "utf8");
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.equal(/(^|\})\s*body\s*\{/m.test(stripped), false, "popup.css must not style bare body");
    assert.equal(/(^|\})\s*input\s*,/m.test(stripped), false, "popup.css must not style bare input/button/select");
});

test("content.css and uiCleaner.ts clean search bar placeholders reversibly while protecting creator Space inner search", () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, "public/content.css"), "utf8");
    const blocks = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)]
        .map((m) => ({ selector: m[1].trim(), body: m[2].trim() }))
        .filter((b) => b.selector.includes('data-bc-hide-search-placeholder="on"'));

    assert.equal(blocks.length, 3, "must split ::placeholder, ::-webkit-input-placeholder, and ::-moz-placeholder into 3 separate blocks");
    const hasStandard = blocks.some(
        (b) => b.selector.includes("::placeholder") && !b.selector.includes("::-webkit-") && !b.selector.includes("::-moz-")
    );
    const hasWebkit = blocks.some(
        (b) => b.selector.includes("::-webkit-input-placeholder") && !b.selector.includes("::placeholder") && !b.selector.includes("::-moz-")
    );
    const hasMoz = blocks.some(
        (b) => b.selector.includes("::-moz-placeholder") && !b.selector.includes("::placeholder") && !b.selector.includes("::-webkit-")
    );
    assert.equal(hasStandard, true, "standard ::placeholder block required");
    assert.equal(hasWebkit, true, "separate ::-webkit-input-placeholder block required");
    assert.equal(hasMoz, true, "separate ::-moz-placeholder block required");

    for (const block of blocks) {
        assert.match(block.body, /color:\s*transparent\s*!important/);
        assert.match(block.body, /opacity:\s*0\s*!important/);
        assert.ok(block.selector.includes("#nav-searchform input"));
        assert.ok(block.selector.includes(".bili-header input.nav-search-input"));
        assert.ok(block.selector.includes(".center-search-container input.nav-search-input"));
        assert.ok(block.selector.includes(".search-input-wrap input.search-input-el"));
        // Must never target unscoped input.nav-search-input (which would hide creator Space's inner search tip placeholder)
        assert.equal(
            /data-bc-hide-search-placeholder="on"\]\s+input\.nav-search-input/.test(block.selector),
            false,
            "must not target unscoped input.nav-search-input outside the top main header search bar"
        );
    }

    const cleanerTs = fs.readFileSync(path.join(REPO_ROOT, "src/content/uiCleaner.ts"), "utf8");
    const searchSelMatch = cleanerTs.match(/const SEARCH_INPUT_SELECTOR\s*=\s*([\s\S]*?);/);
    assert.ok(searchSelMatch, "SEARCH_INPUT_SELECTOR must exist in uiCleaner.ts");
    assert.equal(
        /(?:^|,\s*)input\.nav-search-input/.test(searchSelMatch[1]),
        false,
        "SEARCH_INPUT_SELECTOR must scope input.nav-search-input to top header containers"
    );
    assert.ok(searchSelMatch[1].includes(".search-input-wrap input.search-input-el"), "SEARCH_INPUT_SELECTOR must cover search.bilibili.com");
    assert.ok(cleanerTs.includes("SAVED_PLACEHOLDER_ATTR"), "uiCleaner.ts must reversibly clear and restore placeholder attributes");
    assert.ok(cleanerTs.includes("PLACEHOLDER_HIDDEN_ATTR"), "uiCleaner.ts must mark cleaned search inputs for fallback CSS placeholder hiding");
    assert.ok(cleanerTs.includes("EXCLUDED_SPACE_SEARCH_SELECTOR"), "uiCleaner.ts must explicitly exclude creator Space inner search inputs");
    assert.ok(cleanerTs.includes('"placeholder"'), "MutationObserver must watch placeholder attribute updates");
    assert.ok(css.includes(".center-search-container.white-bg-bar input.nav-search-input"), "content.css must cover white-bg-bar header search inputs");
    assert.ok(css.includes('input[data-bc-placeholder-hidden="on"]'), "content.css must hide placeholders on marked search inputs");
});

test("content.css collapses filtered video card grid-item wrappers to avoid blank grid holes", () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, "public/content.css"), "utf8");
    for (const expected of [
        'div.items__item:has(> [data-bc-filtered="on"][data-bc-filtered-kind="video"])',
        'div.video-list__item:has(> [data-bc-filtered="on"][data-bc-filtered-kind="video"])',
        '.items > div:has(> [data-bc-filtered="on"][data-bc-filtered-kind="video"])',
        '.video-list > div:has(> [data-bc-filtered="on"][data-bc-filtered-kind="video"])',
        '.video-header__bottom:has(.video-type-filter[data-bc-filtered="on"]) .video-type-filter-switcher',
    ]) {
        assert.ok(css.includes(expected), `content.css missing expected selector: ${expected}`);
    }
});

test("content.css and uiCleaner.ts hide search popover trending (single & double column) and collapse empty popovers cleanly", () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, "public/content.css"), "utf8");
    const cleanerTs = fs.readFileSync(path.join(REPO_ROOT, "src/content/uiCleaner.ts"), "utf8");
    const contentTs = fs.readFileSync(path.join(REPO_ROOT, "src/content.ts"), "utf8");

    assert.ok(
        css.includes('html[data-bc-hide-search-trending="on"] .search-panel .trending'),
        "content.css must hide .trending inside .search-panel"
    );
    assert.ok(
        css.includes('html[data-bc-hide-search-trending="on"] .search-panel .trendings-single'),
        "content.css must hide single-column .trendings-single inside .search-panel"
    );
    assert.ok(
        css.includes('html[data-bc-hide-search-trending="on"] .center-search-container .nav-search-panel .trending'),
        "content.css must hide .trending inside .center-search-container .nav-search-panel"
    );
    assert.ok(
        css.includes('html[data-bc-hide-search-trending="on"] .search-panel:not(:has(.history-item, .suggest-item, .suggest_item, .suggestion-item, .suggestions > *))'),
        "content.css must collapse empty .search-panel when only trending (or hidden empty history) is present while preserving suggestions"
    );
    assert.ok(
        css.includes('html[data-bc-hide-search-trending="on"] .center-search__bar:not(:has(.search-panel .history-item, .search-panel .suggest-item'),
        "content.css must restore #nav-searchform border-radius via valid non-nested :has() when empty search panel is collapsed"
    );
    assert.ok(
        css.includes("border-bottom: 1px solid var(--line_regular"),
        "content.css must restore #nav-searchform.is-focus bottom border when empty search panel is collapsed"
    );
    assert.ok(
        cleanerTs.includes("syncSearchPopoverTrending"),
        "uiCleaner.ts must actively hide trending search popover sections and collapse empty panels"
    );
    assert.ok(
        cleanerTs.includes("ensureSearchShadowStyles"),
        "uiCleaner.ts must inject scoped shadow styles instead of mutating Vue-owned inline display styles on search popovers"
    );
    assert.equal(
        cleanerTs.includes('"ui-trending", true'),
        false,
        "uiCleaner.ts must never apply inline display:none mutations to ui-trending elements so Vue v-show suggestions stay visible"
    );
    assert.ok(
        cleanerTs.includes("SEARCH_KEPT_SECTION_SELECTOR"),
        "uiCleaner.ts must explicitly protect .suggestions and .history sections from trending classification"
    );
    assert.ok(
        cleanerTs.includes("isSearchMutationRecord"),
        "uiCleaner.ts must react synchronously to search input and popover DOM mutations"
    );
    assert.ok(
        cleanerTs.includes("setupReadinessListeners"),
        "uiCleaner.ts must re-sync on DOMContentLoaded/load after document_start"
    );
    assert.ok(
        cleanerTs.includes("setupSearchUiListeners"),
        "uiCleaner.ts must react immediately to search box focus/click/input interactions"
    );
    assert.ok(
        contentTs.indexOf("setupUiCleaner();") < contentTs.indexOf("createContentApp();"),
        "content.ts must initialize UI cleaner before video skipper bootstrap"
    );
});

test("options sidebar splits UI Cleaner pages, moves skipper popup controls to Video Fragments Cleaner, keeps Text Rules horizontal tabs, and removes search box & native extension guide", () => {
    const html = fs.readFileSync(path.join(REPO_ROOT, "public/options/options.html"), "utf8");
    const optionsCss = fs.readFileSync(path.join(REPO_ROOT, "public/options/options.css"), "utf8");
    const cleanerCss = fs.readFileSync(path.join(REPO_ROOT, "public/options/cleaner.css"), "utf8");
    const prefsTsx = fs.readFileSync(path.join(REPO_ROOT, "src/options/cleaner/CleanerPreferences.tsx"), "utf8");
    const popupMenuTsx = fs.readFileSync(path.join(REPO_ROOT, "src/popup/ControlMenu.tsx"), "utf8");
    const enMessages = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/en/messages.json"), "utf8"));
    const zhTwMessages = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/zh_TW/messages.json"), "utf8"));

    assert.equal(enMessages.optionsGroupVideoCleaner.message, "Video Fragments Cleaner");
    assert.equal(enMessages.bcToggleVideoCleaner.message, "Toggle Video Fragments Cleaner");
    assert.equal(enMessages.whatsNewActionOpenVideoCleaner.message, "Open Video Fragments Cleaner");
    assert.equal(zhTwMessages.optionsGroupVideoCleaner.message, "\u5f71\u7247\u7247\u6bb5\u6e05\u7406");
    assert.equal(zhTwMessages.bcToggleVideoCleaner.message, "\u5207\u63db\u5f71\u7247\u7247\u6bb5\u6e05\u7406\u958b\u95dc");
    assert.equal(zhTwMessages.whatsNewActionOpenVideoCleaner.message, "\u524d\u5f80\u5f71\u7247\u7247\u6bb5\u6e05\u7406");

    for (const group of [
        "ui-cleaner",
        "content-cleaner",
        "creator-cleaner",
        "video-cleaner",
    ]) {
        assert.ok(
            html.includes(`data-module-toggle="${group}"`),
            `options.html must provide a sidebar module toggle for ${group}`
        );
    }
    assert.equal(
        html.includes('data-module-toggle="settings"'),
        false,
        "Settings group must not have a cleaner disable switch"
    );

    // Unified Creator Cleaner group sits between Content Cleaner and Video Fragments Cleaner
    const creatorGroupMatch = html.match(/data-nav-group="creator-cleaner"[\s\S]*?data-nav-group="video-cleaner"/);
    assert.ok(creatorGroupMatch, "creator-cleaner nav group must exist before video-cleaner");
    assert.ok(
        creatorGroupMatch[0].includes('data-tab-id="creator-types"'),
        "creator-types must live inside the unified creator-cleaner group"
    );
    assert.ok(
        creatorGroupMatch[0].includes('data-tab-id="charging-rules"'),
        "charging-rules must live inside the unified creator-cleaner group"
    );
    assert.ok(
        html.indexOf('data-nav-group="content-cleaner"') < html.indexOf('data-nav-group="creator-cleaner"'),
        "creator-cleaner nav group must appear after content-cleaner"
    );
    assert.ok(html.includes('<option value="zh_HK">__MSG_languageZhHK__</option>'), "options.html must offer zh_HK language option");
    assert.ok(html.includes('<option value="ja">__MSG_languageJa__</option>'), "options.html must offer ja language option");

    // Split UI Cleaner items: Title Bar Icons, Main Page, Video Page, Dynamic Page, Creator Space
    for (const tabId of ["ui-header", "ui-main", "ui-video", "ui-dynamic", "ui-space"]) {
        assert.ok(
            html.includes(`data-tab-id="${tabId}"`),
            `options.html must contain split UI Cleaner tab ${tabId}`
        );
    }

    // Skipper Player & Popup controls live under Video Fragments Cleaner (not UI Cleaner)
    const videoGroupMatch = html.match(/data-nav-group="video-cleaner"[\s\S]*?data-nav-group="settings"/);
    assert.ok(videoGroupMatch, "video-cleaner nav group must exist before settings");
    assert.ok(
        videoGroupMatch[0].includes('data-tab-id="skip-controls"'),
        "skip-controls (Player & Popup) must be inside the video-cleaner group"
    );

    // Settings group splits Server and standalone Cloud Sync & Merge into separate menu items
    const settingsGroupMatch = html.match(/data-nav-group="settings"[\s\S]*?<\/nav>/);
    assert.ok(settingsGroupMatch, "settings nav group must exist");
    assert.ok(
        settingsGroupMatch[0].includes('data-tab-id="advanced"'),
        "settings nav group must include the Server tab (advanced)"
    );
    assert.ok(
        settingsGroupMatch[0].includes('data-tab-id="sync-data"'),
        "settings nav group must include the standalone Cloud Sync & Merge tab (sync-data)"
    );
    const syncPanelMatch = html.match(/<div id="sync-data"[\s\S]*?<\/div>\s*<\/div>/);
    assert.ok(
        syncPanelMatch && syncPanelMatch[0].includes('id="bc-settings-sync-root"'),
        "#sync-data panel must host #bc-settings-sync-root"
    );

    // Horizontal tabs restored in Text Rules
    assert.ok(prefsTsx.includes('className="bc-subtabs"'), "CleanerPreferences.tsx must render horizontal .bc-subtabs in Text Rules");
    assert.ok(cleanerCss.includes(".bc-subtabs"), "cleaner.css must style horizontal .bc-subtabs");

    // Sidebar menu groups are cardified with distinct surface, border, active-group highlight, and disabled states
    assert.ok(optionsCss.includes("--nav-card-bg:"), "options.css must define --nav-card-bg surface token for sidebar group cards");
    assert.ok(
        optionsCss.includes(".bc-nav-group:has(.tab-heading.selected:not(:disabled))"),
        "options.css must highlight the active sidebar group card"
    );
    assert.ok(
        optionsCss.includes(".bc-nav-group.is-disabled"),
        "options.css must style disabled sidebar group cards cleanly"
    );

    // Removed setting search box & native browser extension toggler guide
    assert.equal(prefsTsx.includes("bc-search-input"), false, "setting item search box must be removed from Options");
    assert.equal(prefsTsx.includes("bc-ext-guide-bar"), false, "native extension toggler guide must be removed from Options");
    assert.equal(popupMenuTsx.includes("sbControlsMenu-guide"), false, "native extension toggler guide must be removed from Popup");
    assert.equal(cleanerCss.includes(".bc-search-input"), false, "unused .bc-search-input CSS must be removed");
    assert.equal(cleanerCss.includes(".bc-ext-guide-bar"), false, "unused .bc-ext-guide-bar CSS must be removed");

    assert.ok(optionsCss.includes(".bc-nav-switch"), "options.css must style .bc-nav-switch");
    assert.ok(optionsCss.includes(".bc-nav-group.is-disabled .tab-heading"), "options.css must style disabled group menu items");
});

test("decodeBarColors preserves default colors on null slots and resolveCategoryBarColor guards missing category barTypes", async () => {
    const {
        DEFAULT_CATEGORY_BAR_COLOR,
        decodeBarColors,
        encodeBarColors,
        resolveCategoryBarColor,
    } = await import("../src/config/categoryColors.ts");
    const defaults = {
        sponsor: { color: "#00d400", opacity: "0.7" },
        "preview-sponsor": { color: "#007800", opacity: "0.7" },
        "preview-chooseACategory": { color: "#ffffff", opacity: "0.7" },
        exclusive_access: { color: "#008a5c", opacity: "0.7" },
    };

    const decoded = decodeBarColors({ sponsor: [null, "#123456"], custom_removed: [null, null] }, defaults);
    assert.deepEqual(decoded.sponsor, { color: "#00d400", opacity: "0.7" }, "null slot must never delete a default category color");
    assert.deepEqual(decoded["preview-sponsor"], { color: "#123456", opacity: "0.7" });
    assert.equal("custom_removed" in decoded, false);

    const encoded = encodeBarColors({ ...decoded, broken: undefined });
    assert.deepEqual(encoded.sponsor, ["#00d400", "#123456"]);

    assert.equal(resolveCategoryBarColor(decoded, defaults, "sponsor"), "#00d400");
    assert.equal(resolveCategoryBarColor({}, defaults, "sponsor"), "#00d400");
    assert.equal(resolveCategoryBarColor(decoded, defaults, "chooseACategory"), "#ffffff");
    assert.equal(resolveCategoryBarColor(decoded, defaults, "unknown_server_category"), DEFAULT_CATEGORY_BAR_COLOR);
    assert.equal(resolveCategoryBarColor(undefined, undefined, undefined), DEFAULT_CATEGORY_BAR_COLOR);

    const skipToastTsx = fs.readFileSync(path.join(REPO_ROOT, "src/components/skipToast/SkipToastComponent.tsx"), "utf8");
    assert.equal(
        /barTypes\[this\.segments\[0\]\.category\]\.color/.test(skipToastTsx),
        false,
        "SkipToastComponent must guard barTypes[category]?.color with a safe fallback"
    );
    assert.ok(
        skipToastTsx.includes("resolveCategoryBarColor("),
        "SkipToastComponent must resolve accent colors via resolveCategoryBarColor"
    );
});

test("extension popup unifies Creator Cleaner with other cleaners, adds settings icons for every cleaner, and keeps mode switcher in Options only", () => {
    const popupAppTsx = fs.readFileSync(path.join(REPO_ROOT, "src/popup/app.tsx"), "utf8");
    const popupHiddenTsx = fs.readFileSync(path.join(REPO_ROOT, "src/popup/HiddenItemsBox.tsx"), "utf8");
    const popupCreatorTsx = fs.readFileSync(path.join(REPO_ROOT, "src/popup/CreatorCleanerBox.tsx"), "utf8");
    const popupCss = fs.readFileSync(path.join(REPO_ROOT, "public/popup.css"), "utf8");
    const optionsChargingTsx = fs.readFileSync(
        path.join(REPO_ROOT, "src/options/cleaner/ChargingListControl.tsx"),
        "utf8"
    );
    const enMessages = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/en/messages.json"), "utf8"));
    const zhTwMessages = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, "public/_locales/zh_TW/messages.json"), "utf8")
    );
    const zhHkMessages = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, "public/_locales/zh_HK/messages.json"), "utf8")
    );
    const jaMessages = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, "public/_locales/ja/messages.json"), "utf8")
    );

    assert.equal(
        popupCreatorTsx.includes("data-popup-charging-mode"),
        false,
        "CreatorCleanerBox must not render the Blocklist/Allowlist mode toggler in the popup"
    );
    assert.equal(
        popupCreatorTsx.includes("sbChargingMode"),
        false,
        "CreatorCleanerBox must not reference removed .sbChargingMode markup"
    );
    assert.equal(
        popupCreatorTsx.includes("sbChargingConfirm"),
        false,
        "CreatorCleanerBox must not render the removed popup mode-switch confirmation panel"
    );
    assert.equal(
        /cleanerChargingListMode\s*=/.test(popupCreatorTsx),
        false,
        "CreatorCleanerBox must never mutate cleanerChargingListMode from the popup"
    );
    assert.ok(
        popupCreatorTsx.includes("normalizeChargingListMode(Config.config?.cleanerChargingListMode)"),
        "CreatorCleanerBox must still read cleanerChargingListMode for accurate list and action labels"
    );

    // Unified header layout & per-cleaner settings icons across all 4 cleaners
    assert.ok(
        popupAppTsx.includes("openOptionsAt={openOptionsAt}"),
        "Popup App must wire openOptionsAt to HiddenItemsBox and CreatorCleanerBox"
    );
    assert.ok(
        popupHiddenTsx.includes("export const CleanerCardHeader") &&
            popupHiddenTsx.includes("data-cleaner-settings={group}") &&
            popupHiddenTsx.includes("export function getCleanerGroupOptionsHash"),
        "HiddenItemsBox must export shared CleanerCardHeader with per-cleaner settings icon and route mapping"
    );
    for (const targetHash of ['"ui-header"', '"text-rules"', '"creator-types"', '"behavior"']) {
        assert.ok(
            popupHiddenTsx.includes(targetHash),
            `getCleanerGroupOptionsHash must map a cleaner group to Options hash ${targetHash}`
        );
    }
    assert.ok(
        popupCreatorTsx.includes("<CleanerCardHeader") &&
            popupCreatorTsx.includes('getCleanerGroupOptionsHash("creator")'),
        "CreatorCleanerBox must render the shared CleanerCardHeader aligned with other cleaners"
    );
    assert.equal(
        popupCreatorTsx.includes("sbChargingBox-manageBtn"),
        false,
        "CreatorCleanerBox must replace the text Settings link with the shared settings icon button"
    );
    assert.equal(
        popupCreatorTsx.includes("data-charging-hidden-toggle"),
        false,
        "CreatorCleanerBox must expand hidden items directly from the card header like other cleaners"
    );
    assert.equal(
        popupCreatorTsx.includes("sbChargingPausedNote"),
        false,
        "CreatorCleanerBox must use the unified is-module-off header state instead of a separate paused banner"
    );

    assert.equal(popupCss.includes(".sbChargingMode"), false, "unused .sbChargingMode CSS must be removed");
    assert.equal(popupCss.includes(".sbChargingConfirm"), false, "unused .sbChargingConfirm CSS must be removed");
    assert.equal(popupCss.includes(".sbChargingBox-manageBtn"), false, "unused .sbChargingBox-manageBtn CSS must be removed");
    assert.equal(popupCss.includes(".sbChargingBox-header"), false, "unused .sbChargingBox-header CSS must be removed");
    assert.ok(popupCss.includes(".sbCleanerSettingsBtn"), "popup.css must style per-cleaner settings icon buttons");

    assert.ok(
        optionsChargingTsx.includes('data-charging-mode-btn="blocklist"') &&
            optionsChargingTsx.includes('data-charging-mode-btn="allowlist"'),
        "Options ChargingListControl must keep the Blocklist/Allowlist mode switcher"
    );
    assert.ok(
        optionsChargingTsx.includes("bcChargingModeConfirmTitle"),
        "Options ChargingListControl must keep the guarded mode-switch confirmation modal"
    );

    for (const [name, catalog] of [
        ["en", enMessages],
        ["zh_TW", zhTwMessages],
        ["zh_HK", zhHkMessages],
        ["ja", jaMessages],
    ]) {
        assert.ok("bcPopupOpenModuleSettings" in catalog, `bcPopupOpenModuleSettings must exist in ${name}`);
        assert.ok("optionsGroupCreatorCleaner" in catalog, `optionsGroupCreatorCleaner must exist in ${name}`);
        assert.ok("languageZhHK" in catalog, `languageZhHK must exist in ${name}`);
        assert.ok("languageJa" in catalog, `languageJa must exist in ${name}`);
    }

    for (const removedKey of [
        "bcManageRules",
        "bcPopupChargingConfirmAllowTitle",
        "bcPopupChargingConfirmAllowWithList",
        "bcPopupChargingConfirmAllowEmpty",
        "bcPopupChargingConfirmBlockTitle",
        "bcPopupChargingConfirmBlockWithList",
        "bcPopupChargingConfirmBlockEmpty",
        "bcPopupChargingConfirmAck",
    ]) {
        assert.equal(removedKey in enMessages, false, `removed popup key ${removedKey} must be absent from EN`);
        assert.equal(removedKey in zhTwMessages, false, `removed popup key ${removedKey} must be absent from zh_TW`);
        assert.equal(removedKey in zhHkMessages, false, `removed popup key ${removedKey} must be absent from zh_HK`);
        assert.equal(removedKey in jaMessages, false, `removed popup key ${removedKey} must be absent from ja`);
    }
});

test("Space main-page filtered cards, watch-page special sidebar ad cards, and Text Rules compact small-card view are wired cleanly", () => {
    const contentCss = fs.readFileSync(path.join(REPO_ROOT, "public/content.css"), "utf8");
    const cleanerTs = fs.readFileSync(path.join(REPO_ROOT, "src/content/uiCleaner.ts"), "utf8");
    const prefsTsx = fs.readFileSync(path.join(REPO_ROOT, "src/options/cleaner/CleanerPreferences.tsx"), "utf8");
    const cleanerCss = fs.readFileSync(path.join(REPO_ROOT, "public/options/cleaner.css"), "utf8");
    const enMessages = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/en/messages.json"), "utf8"));
    const zhTwMessages = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/zh_TW/messages.json"), "utf8"));
    const zhHkMessages = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/zh_HK/messages.json"), "utf8"));
    const jaMessages = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/ja/messages.json"), "utf8"));

    // Space main-page high-specificity filter selectors & inline fallback
    assert.ok(
        contentCss.includes('html body #app .items > div.items__item[data-bc-filtered="on"]'),
        "content.css must include high-specificity #app selector for Space Home .items__item filtered cards"
    );
    assert.ok(
        contentCss.includes('html body #app .masterpiece-block > div.masterpiece-block__item[data-bc-filtered="on"]'),
        "content.css must include high-specificity #app selector for Space Home .masterpiece-block__item filtered cards"
    );
    assert.ok(
        cleanerTs.includes("ensureFilteredElementsVisuallyHidden"),
        "uiCleaner.ts must apply computed-style inline !important fallback when page CSS overrides [data-bc-filtered='on']"
    );

    // Watch-page right-sidebar internal special promo ad card
    assert.ok(
        contentCss.includes('html[data-bc-hide-video-ad-small="on"] div.video-page-special-card-small'),
        "content.css must hide div.video-page-special-card-small under cleanerHideVideoAdSmall"
    );
    assert.ok(
        cleanerTs.includes("div.video-page-special-card-small"),
        "uiCleaner.ts must count and inspect div.video-page-special-card-small under cleanerHideVideoAdSmall"
    );

    // Text Rules compact small-card view mode & removed Clear Group / Reset Defaults buttons
    assert.ok(
        prefsTsx.includes('data-rules-view-switcher="true"') &&
            prefsTsx.includes('data-rules-view-option="list"') &&
            prefsTsx.includes('data-rules-view-option="cards"'),
        "CleanerPreferences must render the Text Rules list/cards view mode switcher"
    );
    assert.ok(
        prefsTsx.includes("bc-pattern-item-card") && prefsTsx.includes("bc-rule-icon-btn"),
        "CleanerPreferences must render compact small cards with icon-only inner action buttons in cards view"
    );
    assert.equal(
        prefsTsx.includes("bcClearGroup"),
        false,
        "CleanerPreferences must remove the Clear Group button from Text Rules groups"
    );
    assert.equal(
        prefsTsx.includes("bcResetDefaults"),
        false,
        "CleanerPreferences must remove the global Reset Defaults button from the header"
    );
    assert.ok(
        cleanerCss.includes(".bc-pattern-list-cards") &&
            cleanerCss.includes(".bc-pattern-item-card") &&
            cleanerCss.includes(".bc-rule-icon-btn"),
        "cleaner.css must style compact Text Rules cards and icon-only inner buttons"
    );
    for (const key of ["bcTextRulesViewModeAria", "bcRulesViewList", "bcRulesViewCards"]) {
        assert.ok(key in enMessages, `${key} must exist in EN messages.json`);
        assert.ok(key in zhTwMessages, `${key} must exist in zh_TW messages.json`);
        assert.ok(key in zhHkMessages, `${key} must exist in zh_HK messages.json`);
        assert.ok(key in jaMessages, `${key} must exist in ja messages.json`);
    }
});


