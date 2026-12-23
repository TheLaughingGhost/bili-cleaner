import test from "node:test";
import assert from "node:assert/strict";
import {
    detectPageThemeFromColor,
    getSubmitActionState,
    resolveSidebarMountTarget,
    resolveSidebarPanelTheme,
    shouldShowVideoFragmentPanel,
    sortCommunitySegments,
} from "../src/content/videoFragmentPanelCore.ts";
import { isPageMountReady, readPageMountState } from "../src/document/pageMount.ts";
import { resolveSettledPageReadyReason } from "../src/content/pageReadinessCore.ts";
import { stripBilibiliLocalePrefix } from "../src/content/cleanerCore.ts";

class FakeComment {
    constructor(data = "") {
        this.nodeType = 8;
        this.data = data;
        this.parentElement = null;
        this.parentNode = null;
    }

    get nextSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.childNodes.indexOf(this);
        return idx >= 0 && idx + 1 < this.parentElement.childNodes.length
            ? this.parentElement.childNodes[idx + 1]
            : null;
    }
}

class FakeElement {
    constructor(tagName, { id = "", classes = [], attrs = {}, hidden = false, style = {} } = {}) {
        this.nodeType = 1;
        this.tagName = tagName;
        this.id = id;
        this._classes = new Set(classes);
        this._attrs = new Map(Object.entries(attrs));
        this.hidden = hidden;
        this.style = { display: "", visibility: "", ...style };
        this.childNodes = [];
        this.parentElement = null;
        this.parentNode = null;
    }

    get children() {
        return this.childNodes.filter((n) => n instanceof FakeElement);
    }

    append(child) {
        child.parentElement = this;
        child.parentNode = this;
        this.childNodes.push(child);
        return child;
    }

    get firstChild() {
        return this.childNodes[0] ?? null;
    }

    get firstElementChild() {
        return this.children[0] ?? null;
    }

    get nextSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.childNodes.indexOf(this);
        return idx >= 0 && idx + 1 < this.parentElement.childNodes.length
            ? this.parentElement.childNodes[idx + 1]
            : null;
    }

    get nextElementSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.childNodes.indexOf(this);
        if (idx < 0) return null;
        for (let i = idx + 1; i < this.parentElement.childNodes.length; i++) {
            if (this.parentElement.childNodes[i] instanceof FakeElement) {
                return this.parentElement.childNodes[i];
            }
        }
        return null;
    }

    getAttribute(name) {
        return this._attrs.has(name) ? this._attrs.get(name) : null;
    }

    matches(selectorList) {
        return selectorList
            .split(",")
            .map((s) => s.trim())
            .some((selector) => {
                if (selector.startsWith("#")) return this.id === selector.slice(1);
                if (selector.startsWith(".")) return this._classes.has(selector.slice(1));
                return false;
            });
    }

    closest(selectorList) {
        let cur = this;
        while (cur) {
            if (typeof cur.matches === "function" && cur.matches(selectorList)) return cur;
            cur = cur.parentElement;
        }
        return null;
    }
}

function createMockDoc({
    screen = "normal",
    withUpPanel = true,
    withTrailingCommentAfterUp = false,
    withRcmdTab = true,
    useDanmakuFallback = false,
    withHiddenDuplicate = false,
} = {}) {
    const player = new FakeElement("div", {
        classes: ["bpx-player-container"],
        attrs: screen ? { "data-screen": screen } : {},
    });

    if (useDanmakuFallback) {
        const parent = new FakeElement("div", { classes: ["custom-sidebar"] });
        const danmaku = parent.append(new FakeElement("div", { id: "danmukuBox" }));
        const map = new Map([
            [".bpx-player-container", [player]],
            ["#danmukuBox", [danmaku]],
        ]);
        return {
            doc: {
                querySelector: (sel) => map.get(sel)?.[0] ?? null,
                querySelectorAll: (sel) => map.get(sel) ?? [],
            },
            parent,
            danmaku,
        };
    }

    const hiddenInner = withHiddenDuplicate
        ? new FakeElement("div", {
              classes: ["right-container-inner"],
              style: { display: "none" },
          })
        : null;
    const inner = new FakeElement("div", { classes: ["right-container-inner", "scroll-sticky"] });
    const upPanel = withUpPanel ? inner.append(new FakeElement("div", { classes: ["up-panel-container"] })) : null;
    if (withTrailingCommentAfterUp) {
        inner.append(new FakeComment("v-if"));
    }
    const aboveModules = inner.append(new FakeElement("div", { classes: ["video-pod-above-modules"] }));
    const rcmdTab = withRcmdTab ? inner.append(new FakeElement("div", { classes: ["rcmd-tab"] })) : null;
    const map = new Map([
        [".bpx-player-container", [player]],
        [".right-container-inner", hiddenInner ? [hiddenInner, inner] : [inner]],
    ]);
    return {
        doc: {
            querySelector: (sel) => map.get(sel)?.[0] ?? null,
            querySelectorAll: (sel) => map.get(sel) ?? [],
        },
        hiddenInner,
        inner,
        upPanel,
        aboveModules,
        rcmdTab,
    };
}

test("resolveSidebarMountTarget mounts directly under .up-panel-container in normal mode, skips trailing Vue comment anchors, and falls back when absent", () => {
    const prevHtmlElement = globalThis.HTMLElement;
    globalThis.HTMLElement = FakeElement;
    try {
        const { doc, inner, aboveModules } = createMockDoc({
            screen: "normal",
            withUpPanel: true,
            withTrailingCommentAfterUp: true,
        });
        const target = resolveSidebarMountTarget(doc);
        assert.ok(target);
        assert.equal(target.mode, "normal");
        assert.equal(target.container, inner);
        assert.equal(target.referenceNode, aboveModules);

        const withoutUp = createMockDoc({ screen: "normal", withUpPanel: false });
        const fallbackTarget = resolveSidebarMountTarget(withoutUp.doc);
        assert.ok(fallbackTarget);
        assert.equal(fallbackTarget.mode, "normal");
        assert.equal(fallbackTarget.container, withoutUp.inner);
        assert.equal(fallbackTarget.referenceNode, withoutUp.aboveModules);
    } finally {
        globalThis.HTMLElement = prevHtmlElement;
    }
});

test("resolveSidebarMountTarget skips hidden duplicate sidebar containers", () => {
    const prevHtmlElement = globalThis.HTMLElement;
    globalThis.HTMLElement = FakeElement;
    try {
        const { doc, inner, aboveModules } = createMockDoc({ screen: "normal", withHiddenDuplicate: true });
        const target = resolveSidebarMountTarget(doc);
        assert.ok(target);
        assert.equal(target.container, inner);
        assert.equal(target.referenceNode, aboveModules);
    } finally {
        globalThis.HTMLElement = prevHtmlElement;
    }
});

test("resolveSidebarMountTarget avoids pushing .up-panel-container under player in widescreen mode", () => {
    const prevHtmlElement = globalThis.HTMLElement;
    globalThis.HTMLElement = FakeElement;
    try {
        const { doc, inner, rcmdTab } = createMockDoc({ screen: "wide", withRcmdTab: true });
        const target = resolveSidebarMountTarget(doc);
        assert.ok(target);
        assert.equal(target.mode, "wide");
        assert.equal(target.container, inner);
        assert.equal(target.referenceNode, rcmdTab);

        const withoutRcmd = createMockDoc({ screen: "wide", withRcmdTab: false });
        const fallbackTarget = resolveSidebarMountTarget(withoutRcmd.doc);
        assert.ok(fallbackTarget);
        assert.equal(fallbackTarget.mode, "wide");
        assert.equal(fallbackTarget.container, withoutRcmd.inner);
        assert.equal(fallbackTarget.referenceNode, null);
    } finally {
        globalThis.HTMLElement = prevHtmlElement;
    }
});

test("resolveSidebarMountTarget falls back to #danmukuBox parent when standard sidebar is absent", () => {
    const prevHtmlElement = globalThis.HTMLElement;
    globalThis.HTMLElement = FakeElement;
    try {
        const { doc, parent, danmaku } = createMockDoc({ useDanmakuFallback: true });
        const target = resolveSidebarMountTarget(doc);
        assert.ok(target);
        assert.equal(target.container, parent);
        assert.equal(target.referenceNode, danmaku);
    } finally {
        globalThis.HTMLElement = prevHtmlElement;
    }
});

test("readPageMountState and isPageMountReady guard unhydrated #app against #biliMainHeader micro-app and early window.player", () => {
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    try {
        // Case 1: #app is still unhydrated SSR HTML while #biliMainHeader[data-v-app] and window.player
        // are already mounted — MUST stay unready so extension injectors don't break video.*.js hydration.
        const appNoVue = new FakeElement("div", { id: "app", classes: ["app-v1"] });
        const headerVue3 = appNoVue.append(new FakeElement("div", { id: "biliMainHeader", attrs: { "data-v-app": "" } }));
        headerVue3.__vue_app__ = { version: "3" };
        const playerNode = appNoVue.append(new FakeElement("div", { classes: ["bpx-player-container"] }));
        globalThis.document = {
            querySelector: (sel) => {
                if (sel === "#app") return appNoVue;
                if (sel === ".bpx-player-container") return playerNode;
                return null;
            },
            querySelectorAll: (sel) => (sel === "[data-v-app]" ? [headerVue3] : []),
        };
        globalThis.window = { player: { getManifest: () => ({ bvid: "BV1demo000001" }) } };
        const stateUnhydratedApp = readPageMountState();
        assert.equal(stateUnhydratedApp.hasAppRoot, true);
        assert.equal(stateUnhydratedApp.vue2, false);
        assert.equal(stateUnhydratedApp.vue3, false);
        assert.equal(stateUnhydratedApp.playerMounted, true);
        assert.equal(isPageMountReady(stateUnhydratedApp), false);

        // Case 1b: #app with data-server-rendered="true" MUST stay unready even if a subtree has Vue props
        const ssrApp = new FakeElement("div", {
            id: "app",
            classes: ["app-v1"],
            attrs: { "data-server-rendered": "true" },
        });
        const earlySubtree = ssrApp.append(new FakeElement("div", { id: "mirror-vdcon" }));
        earlySubtree.__vue__ = { _isVue: true };
        globalThis.document = {
            querySelector: (sel) => {
                if (sel === "#app") return ssrApp;
                if (sel === "#mirror-vdcon") return earlySubtree;
                if (sel === ".bpx-player-container") return playerNode;
                return null;
            },
            querySelectorAll: (sel) => (sel === "[data-v-app]" ? [headerVue3] : []),
        };
        const stateSsrUnhydrated = readPageMountState();
        assert.equal(stateSsrUnhydrated.hasServerRenderedApp, true);
        assert.equal(isPageMountReady(stateSsrUnhydrated), false);

        // Case 2: Once data-server-rendered is removed and #mirror-vdcon (or #app) has Vue 2/3, ready becomes true
        const mirrorVdcon = appNoVue.append(new FakeElement("div", { id: "mirror-vdcon" }));
        mirrorVdcon.__vueParentComponent = { uid: 1 };
        globalThis.document = {
            querySelector: (sel) => {
                if (sel === "#app") return appNoVue;
                if (sel === "#mirror-vdcon") return mirrorVdcon;
                if (sel === ".bpx-player-container") return playerNode;
                return null;
            },
            querySelectorAll: (sel) => (sel === "[data-v-app]" ? [headerVue3] : []),
        };
        const stateHydratedSubtree = readPageMountState();
        assert.equal(stateHydratedSubtree.hasServerRenderedApp, false);
        assert.equal(stateHydratedSubtree.vue3, true);
        assert.equal(isPageMountReady(stateHydratedSubtree), true);

        // Case 3: Standalone non-header [data-v-app] or bare player page WITHOUT #app is ready
        const standaloneApp = new FakeElement("div", { id: "customRoot", attrs: { "data-v-app": "" } });
        standaloneApp.__vue_app__ = { version: "3" };
        globalThis.document = {
            querySelector: (sel) => (sel === ".bpx-player-container" ? playerNode : null),
            querySelectorAll: (sel) => (sel === "[data-v-app]" ? [headerVue3, standaloneApp] : []),
        };
        const stateStandaloneVue3 = readPageMountState();
        assert.equal(stateStandaloneVue3.hasAppRoot, false);
        assert.equal(stateStandaloneVue3.vue3, true);
        assert.equal(isPageMountReady(stateStandaloneVue3), true);

        globalThis.document = {
            querySelector: (sel) => (sel === ".bpx-player-container" ? playerNode : null),
            querySelectorAll: () => [],
        };
        const stateBarePlayer = readPageMountState();
        assert.equal(stateBarePlayer.hasAppRoot, false);
        assert.equal(stateBarePlayer.playerMounted, true);
        assert.equal(isPageMountReady(stateBarePlayer), true);

        // Case 4: Next.js SSR page before hydration stays unready even if player exists
        const nextRoot = new FakeElement("div", { id: "__next" });
        globalThis.document = {
            querySelector: (sel) => {
                if (sel === "#__next") return nextRoot;
                if (sel === ".bpx-player-container") return playerNode;
                return null;
            },
            querySelectorAll: () => [],
        };
        const stateNextDehydrated = readPageMountState();
        assert.equal(stateNextDehydrated.next, true);
        assert.equal(stateNextDehydrated.reactHydrated, false);
        assert.equal(isPageMountReady(stateNextDehydrated), false);
    } finally {
        globalThis.document = prevDoc;
        globalThis.window = prevWin;
    }
});

test("resolveSettledPageReadyReason never bypasses data-server-rendered roots or active MAIN-world framework observers", () => {
    assert.equal(
        resolveSettledPageReadyReason({
            elapsedMs: 400,
            completeElapsedMs: 400,
            readyState: "complete",
            hasFrameworkRoot: true,
            hasRenderedAppSurface: true,
            hasServerRenderedRoot: false,
            mainWorldAlive: false,
        }),
        null
    );
    // Unhydrated Vue 2 SSR root (#app[data-server-rendered="true"]) MUST stay blocked even long after window.load
    assert.equal(
        resolveSettledPageReadyReason({
            elapsedMs: 12000,
            completeElapsedMs: 10000,
            readyState: "complete",
            hasFrameworkRoot: true,
            hasRenderedAppSurface: true,
            hasServerRenderedRoot: true,
            hasNextRoot: false,
            mainWorldAlive: false,
        }),
        null
    );
    // Next.js SSR root while MAIN-world observer is alive MUST stay blocked until React hydration completes
    assert.equal(
        resolveSettledPageReadyReason({
            elapsedMs: 8000,
            completeElapsedMs: 5000,
            readyState: "complete",
            hasFrameworkRoot: true,
            hasRenderedAppSurface: true,
            hasServerRenderedRoot: false,
            hasNextRoot: true,
            mainWorldAlive: true,
        }),
        null
    );
    // Non-SSR #app without Vue markers waits for the extended MAIN-world settle window, then falls back cleanly
    assert.equal(
        resolveSettledPageReadyReason({
            elapsedMs: 2000,
            completeElapsedMs: 1500,
            readyState: "complete",
            hasFrameworkRoot: true,
            hasRenderedAppSurface: true,
            hasServerRenderedRoot: false,
            hasNextRoot: false,
            mainWorldAlive: true,
        }),
        null
    );
    assert.equal(
        resolveSettledPageReadyReason({
            elapsedMs: 3200,
            completeElapsedMs: 2600,
            readyState: "complete",
            hasFrameworkRoot: true,
            hasRenderedAppSurface: true,
            hasServerRenderedRoot: false,
            hasNextRoot: false,
            mainWorldAlive: true,
        }),
        "settled-dom fallback: document complete"
    );
    // Reloaded already-hydrated tab (no data-server-rendered and MAIN-world script absent) unlocks after settle delay
    assert.equal(
        resolveSettledPageReadyReason({
            elapsedMs: 2000,
            completeElapsedMs: 1250,
            readyState: "complete",
            hasFrameworkRoot: true,
            hasRenderedAppSurface: true,
            hasServerRenderedRoot: false,
            hasNextRoot: false,
            mainWorldAlive: false,
        }),
        "settled-dom fallback: document complete"
    );
    assert.equal(
        resolveSettledPageReadyReason({
            elapsedMs: 3600,
            completeElapsedMs: null,
            readyState: "interactive",
            hasFrameworkRoot: true,
            hasRenderedAppSurface: true,
        }),
        null
    );
    assert.equal(
        resolveSettledPageReadyReason({
            elapsedMs: 3600,
            completeElapsedMs: null,
            readyState: "interactive",
            hasFrameworkRoot: false,
            hasRenderedAppSurface: true,
        }),
        "settled-dom fallback: rendered app surface"
    );
    assert.equal(
        resolveSettledPageReadyReason({
            elapsedMs: 3600,
            completeElapsedMs: null,
            readyState: "loading",
            hasFrameworkRoot: false,
            hasRenderedAppSurface: true,
        }),
        null
    );
});

test("stripBilibiliLocalePrefix normalizes localized watch and list paths", () => {
    assert.equal(stripBilibiliLocalePrefix("/zh-Hans/video/BV1Demo123456/"), "/video/BV1Demo123456/");
    assert.equal(stripBilibiliLocalePrefix("/zh-Hant/video/BV1Demo123456/"), "/video/BV1Demo123456/");
    assert.equal(stripBilibiliLocalePrefix("/en/list/watchlater"), "/list/watchlater");
    assert.equal(stripBilibiliLocalePrefix("/video/BV1Demo123456/"), "/video/BV1Demo123456/");
    assert.equal(stripBilibiliLocalePrefix("/english/video/BV1Demo123456/"), "/english/video/BV1Demo123456/");
});

test("detectPageThemeFromColor classifies opaque dark and light colors and ignores transparent", () => {
    assert.equal(detectPageThemeFromColor("rgb(255, 255, 255)"), "light");
    assert.equal(detectPageThemeFromColor("rgb(241, 242, 243)"), "light");
    assert.equal(detectPageThemeFromColor("rgb(23, 24, 26)"), "dark");
    assert.equal(detectPageThemeFromColor("rgba(18, 20, 24, 0.95)"), "dark");
    assert.equal(detectPageThemeFromColor("rgba(0, 0, 0, 0)"), null);
    assert.equal(detectPageThemeFromColor("transparent"), null);
    assert.equal(detectPageThemeFromColor(null), null);
});

test("resolveSidebarPanelTheme respects explicit themeMode and adapts to Bilibili page theme in system mode", () => {
    assert.equal(
        resolveSidebarPanelTheme({
            themeMode: "dark",
            darkMode: false,
            pageBgColor: "rgb(255, 255, 255)",
            hasDarkThemeSheet: false,
            systemPrefersDark: false,
        }),
        "dark"
    );
    assert.equal(
        resolveSidebarPanelTheme({
            themeMode: "light",
            darkMode: true,
            pageBgColor: "rgb(18, 20, 24)",
            hasDarkThemeSheet: true,
            systemPrefersDark: true,
        }),
        "light"
    );
    assert.equal(
        resolveSidebarPanelTheme({
            themeMode: "system",
            darkMode: true,
            pageBgColor: "rgb(255, 255, 255)",
            hasDarkThemeSheet: false,
            systemPrefersDark: true,
        }),
        "light"
    );
    assert.equal(
        resolveSidebarPanelTheme({
            themeMode: "system",
            darkMode: false,
            pageBgColor: "rgb(255, 255, 255)",
            hasDarkThemeSheet: true,
            systemPrefersDark: false,
        }),
        "dark"
    );
    assert.equal(
        resolveSidebarPanelTheme({
            themeMode: "system",
            darkMode: true,
            pageBgColor: "rgba(0, 0, 0, 0)",
            hasDarkThemeSheet: false,
            systemPrefersDark: true,
        }),
        "dark"
    );
});

test("getSubmitActionState derives capture, submit, and clear flags accurately", () => {
    assert.deepEqual(getSubmitActionState([]), {
        isCapturing: false,
        captureStartTime: null,
        completedCount: 0,
        totalCount: 0,
        canSubmit: false,
        canClear: false,
    });

    assert.deepEqual(getSubmitActionState([{ segment: [42.5] }]), {
        isCapturing: true,
        captureStartTime: 42.5,
        completedCount: 0,
        totalCount: 1,
        canSubmit: true,
        canClear: false,
    });

    assert.deepEqual(getSubmitActionState([{ segment: [10, 25] }, { segment: [50] }]), {
        isCapturing: true,
        captureStartTime: 50,
        completedCount: 1,
        totalCount: 2,
        canSubmit: true,
        canClear: true,
    });

    assert.deepEqual(getSubmitActionState([{ segment: [10, 25] }]), {
        isCapturing: false,
        captureStartTime: null,
        completedCount: 1,
        totalCount: 1,
        canSubmit: true,
        canClear: true,
    });
});

test("shouldShowVideoFragmentPanel respects video presence, embed context, and module/panel toggles", () => {
    assert.equal(
        shouldShowVideoFragmentPanel({
            hasVideoId: true,
            isEmbed: false,
            disableSkipping: false,
            hideVideoPlayerControls: false,
        }),
        true
    );
    assert.equal(
        shouldShowVideoFragmentPanel({
            hasVideoId: false,
            isEmbed: false,
            disableSkipping: false,
            hideVideoPlayerControls: false,
        }),
        false
    );
    assert.equal(
        shouldShowVideoFragmentPanel({
            hasVideoId: true,
            isEmbed: true,
            disableSkipping: false,
            hideVideoPlayerControls: false,
        }),
        false
    );
    assert.equal(
        shouldShowVideoFragmentPanel({
            hasVideoId: true,
            isEmbed: false,
            disableSkipping: true,
            hideVideoPlayerControls: false,
        }),
        false
    );
    assert.equal(
        shouldShowVideoFragmentPanel({
            hasVideoId: true,
            isEmbed: false,
            disableSkipping: false,
            hideVideoPlayerControls: true,
        }),
        false
    );
});

test("sortCommunitySegments orders segments by start time then end time without mutating input", () => {
    const input = [
        { UUID: "b", segment: [60, 90] },
        { UUID: "a2", segment: [15, 40] },
        { UUID: "a1", segment: [15, 25] },
    ];
    const sorted = sortCommunitySegments(input);
    assert.deepEqual(
        sorted.map((s) => s.UUID),
        ["a1", "a2", "b"]
    );
    assert.equal(input[0].UUID, "b");
});

test("VideoFragmentPanel enforces an 18px bottom gap and pointer-events:auto against Bilibili light-DOM resets without breaking display:none hiding", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const { VIDEO_FRAGMENT_PANEL_STYLES } = await import("../src/components/videoFragmentPanel/videoFragmentPanelStyles.ts");

    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const contentCss = fs.readFileSync(path.join(repoRoot, "public/content.css"), "utf8");
    const panelTsx = fs.readFileSync(path.join(repoRoot, "src/render/VideoFragmentPanel.tsx"), "utf8");

    assert.match(
        VIDEO_FRAGMENT_PANEL_STYLES,
        /:host\s*\{[\s\S]*?margin:\s*0\s+0\s+18px\s+0\s*!important;/,
        "Shadow DOM :host must enforce 18px bottom margin with !important so light-DOM resets cannot zero it out"
    );
    assert.match(
        VIDEO_FRAGMENT_PANEL_STYLES,
        /:host\s*\{[\s\S]*?pointer-events:\s*auto\s*!important;/,
        "Shadow DOM :host must restore pointer-events:auto because Bilibili .right-container sets pointer-events:none"
    );
    const hostRuleMatch = contentCss.match(
        /#bcVideoFragmentPanel\[data-bc-role="video-fragment-panel"\]\s*\{([\s\S]*?)\}/
    );
    assert.ok(hostRuleMatch, "public/content.css must define explicit spacing for #bcVideoFragmentPanel");
    assert.match(
        hostRuleMatch[1],
        /margin:\s*0\s+0\s+18px\s+0\s*!important;/,
        "content.css #bcVideoFragmentPanel rule must preserve the 18px bottom gap matching Bilibili sidebar blocks"
    );
    assert.match(
        hostRuleMatch[1],
        /pointer-events:\s*auto\s*!important;/,
        "content.css #bcVideoFragmentPanel rule must restore pointer-events:auto inside .right-container-inner"
    );
    assert.equal(
        /display:\s*block\s*!important/.test(hostRuleMatch[1]),
        false,
        "content.css must not use !important on display so inline display:none still hides the panel"
    );
    assert.ok(
        panelTsx.includes('host.style.margin = "0 0 18px 0";'),
        "VideoFragmentPanel must also initialize host.style.margin to 0 0 18px 0"
    );
    assert.ok(
        panelTsx.includes('host.style.pointerEvents = "auto";'),
        "VideoFragmentPanel must also initialize host.style.pointerEvents to auto"
    );
});

