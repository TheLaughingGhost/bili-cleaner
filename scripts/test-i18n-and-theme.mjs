import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { getBrowserExtensionsGuide } from "../src/utils/extensionSettings.ts";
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

        await applyLanguagePreference("auto");
        assert.equal(docEl.lang, "zh-Hans", "host page lang must remain untouched for auto preference");

        // On extension pages, documentElement.lang SHOULD update cleanly
        globalThis.window = { location: { protocol: "chrome-extension:", href: "chrome-extension://test/options/options.html" } };
        await applyLanguagePreference("zh_TW");
        assert.equal(docEl.lang, "zh-TW", "extension page lang should update to zh-TW");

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

test("content.css hides search bar placeholders in separate vendor-safe !important rule blocks", () => {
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
});

test("getBrowserExtensionsGuide resolves Chrome, Edge, and Firefox extension management paths", () => {
    const chromeGuide = getBrowserExtensionsGuide("Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36", "abcdef123456");
    assert.deepEqual(chromeGuide, {
        pagePath: "chrome://extensions",
        canOpenDirectly: true,
        directUrl: "chrome://extensions/?id=abcdef123456",
    });

    const edgeGuide = getBrowserExtensionsGuide("Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0", "abcdef123456");
    assert.deepEqual(edgeGuide, {
        pagePath: "edge://extensions",
        canOpenDirectly: true,
        directUrl: "edge://extensions/?id=abcdef123456",
    });

    const firefoxGuide = getBrowserExtensionsGuide("Mozilla/5.0 Gecko/20100101 Firefox/132.0", "bili-cleaner@id");
    assert.deepEqual(firefoxGuide, {
        pagePath: "about:addons",
        canOpenDirectly: false,
        directUrl: null,
    });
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

test("content.css hides search popover trending section and collapses empty search popovers cleanly", () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, "public/content.css"), "utf8");
    assert.ok(
        css.includes('html[data-bc-hide-search-trending="on"] .search-panel .trending'),
        "content.css must hide .trending inside .search-panel"
    );
    assert.ok(
        css.includes('html[data-bc-hide-search-trending="on"] .search-panel:not(:has(.history-item, .suggest-item, .history .header))'),
        "content.css must collapse empty .search-panel when only trending was present"
    );
    assert.ok(
        css.includes('html[data-bc-hide-search-trending="on"] .center-search__bar:not(:has(.search-panel .history-item, .search-panel .suggest-item, .search-panel .history .header)) #nav-searchform'),
        "content.css must restore #nav-searchform border-radius via valid non-nested :has() when empty search panel is collapsed"
    );
});

test("options sidebar places module toggle switches beside cleaner group titles and styles disabled menu items", () => {
    const html = fs.readFileSync(path.join(REPO_ROOT, "public/options/options.html"), "utf8");
    const css = fs.readFileSync(path.join(REPO_ROOT, "public/options/options.css"), "utf8");

    for (const group of ["ui-cleaner", "content-cleaner", "video-cleaner"]) {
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
    assert.ok(css.includes(".bc-nav-switch"), "options.css must style .bc-nav-switch");
    assert.ok(css.includes(".bc-nav-group.is-disabled .tab-heading"), "options.css must style disabled group menu items");
});
