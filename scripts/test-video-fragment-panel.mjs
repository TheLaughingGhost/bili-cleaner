import test from "node:test";
import assert from "node:assert/strict";
import {
    HOLD_REPEAT_FRAME_INTERVAL_MS,
    HOLD_REPEAT_INITIAL_DELAY_MS,
    HOLD_REPEAT_SECOND_INTERVAL_MS,
    STANDALONE_PREVIEW_PADDING_SECONDS,
    computeStandalonePreviewWindow,
    createHoldRepeatController,
    detectPageThemeFromColor,
    evaluateStandalonePreviewTick,
    getStandalonePreviewPhase,
    getSubmitActionState,
    normalizeFragmentActionKind,
    nudgeSegmentBoundaryByFrames,
    nudgeSegmentBoundaryBySeconds,
    resolveEffectiveActiveDrawer,
    resolveEffectiveFrameRate,
    resolveNextActionType,
    resolveSidebarMountTarget,
    resolveSidebarPanelTheme,
    resolveSupportedActionTypes,
    shouldShowVideoFragmentPanel,
    sortCommunitySegments,
    validateDraftSegmentsForSubmit,
} from "../src/content/videoFragmentPanelCore.ts";
import { isPageMountReady, readPageMountState } from "../src/document/pageMount.ts";
import { resolveSettledPageReadyReason } from "../src/content/pageReadinessCore.ts";
import { stripBilibiliLocalePrefix } from "../src/content/cleanerCore.ts";
import { GenericUtils, mergeTimestampRanges } from "../src/utils/genericUtils.ts";
import { createMainWorldScriptEnsurer } from "../src/utils/mainWorldScript.ts";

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

test("computeStandalonePreviewWindow builds symmetric +/-3s windows with clamping and handles POI, Full, and incomplete segments", () => {
    assert.equal(STANDALONE_PREVIEW_PADDING_SECONDS, 3);

    // Normal range inside video
    assert.deepEqual(
        computeStandalonePreviewWindow({ segment: [20, 35], actionType: "skip" }, 120),
        {
            previewStart: 17,
            previewEnd: 38,
            fragmentStart: 20,
            fragmentEnd: 35,
        }
    );

    // Start < 3 clamps previewStart to 0
    assert.deepEqual(
        computeStandalonePreviewWindow({ segment: [1.25, 8.5], actionType: "mute" }, 120),
        {
            previewStart: 0,
            previewEnd: 11.5,
            fragmentStart: 1.25,
            fragmentEnd: 8.5,
        }
    );

    // End + 3 > duration clamps previewEnd to duration
    assert.deepEqual(
        computeStandalonePreviewWindow({ segment: [110, 118.8], actionType: "skip" }, 120),
        {
            previewStart: 107,
            previewEnd: 120,
            fragmentStart: 110,
            fragmentEnd: 118.8,
        }
    );

    // POI jumps directly to the highlight point and plays +3s
    assert.deepEqual(
        computeStandalonePreviewWindow({ segment: [45, 45], actionType: "poi" }, 120),
        {
            previewStart: 45,
            previewEnd: 48,
            fragmentStart: 45,
            fragmentEnd: 45,
        }
    );

    // Full-video, empty, zero-length, and incomplete 1-bound segments return null
    assert.equal(computeStandalonePreviewWindow({ segment: [0, 0], actionType: "full" }, 120), null);
    assert.equal(computeStandalonePreviewWindow({ segment: [15], actionType: "skip" }, 120), null);
    assert.equal(computeStandalonePreviewWindow({ segment: [15, 15], actionType: "skip" }, 120), null);
    assert.equal(computeStandalonePreviewWindow({ segment: [], actionType: "skip" }, 120), null);
});

test("getStandalonePreviewPhase transitions cleanly through lead-in, inside, lead-out, and ended", () => {
    const win = {
        previewStart: 17,
        previewEnd: 38,
        fragmentStart: 20,
        fragmentEnd: 35,
    };
    assert.equal(getStandalonePreviewPhase(17, win), "lead-in");
    assert.equal(getStandalonePreviewPhase(19.99, win), "lead-in");
    assert.equal(getStandalonePreviewPhase(20, win), "inside");
    assert.equal(getStandalonePreviewPhase(27.5, win), "inside");
    assert.equal(getStandalonePreviewPhase(35, win), "inside");
    assert.equal(getStandalonePreviewPhase(35.01, win), "lead-out");
    assert.equal(getStandalonePreviewPhase(37.95, win), "lead-out");
    assert.equal(getStandalonePreviewPhase(37.985, win), "ended");
    assert.equal(getStandalonePreviewPhase(38.1, win), "ended");
    assert.equal(getStandalonePreviewPhase(Number.NaN, win), "ended");
});

test("evaluateStandalonePreviewTick skips directly across skip fragments, mutes across mute fragments, and stops at previewEnd", () => {
    const skipState = {
        action: "skip",
        hasSkipped: false,
        previewStart: 17,
        previewEnd: 38,
        fragmentStart: 20,
        fragmentEnd: 35,
    };
    assert.deepEqual(evaluateStandalonePreviewTick(17.5, skipState), {
        kind: "continue",
        phase: "lead-in",
        muted: false,
    });
    assert.deepEqual(evaluateStandalonePreviewTick(19.98, skipState), {
        kind: "jump",
        targetTime: 35,
    });
    const afterSkip = { ...skipState, hasSkipped: true };
    assert.deepEqual(evaluateStandalonePreviewTick(35.0, afterSkip), {
        kind: "continue",
        phase: "lead-out",
        muted: false,
    });
    assert.deepEqual(evaluateStandalonePreviewTick(37.99, afterSkip), {
        kind: "stop",
        stopTime: 38,
    });

    // Skip fragment ending at end of video stops immediately at fragmentStart without playing the fragment
    const outroSkip = {
        action: "skip",
        hasSkipped: false,
        previewStart: 107,
        previewEnd: 120,
        fragmentStart: 110,
        fragmentEnd: 120,
    };
    assert.deepEqual(evaluateStandalonePreviewTick(110, outroSkip), {
        kind: "stop",
        stopTime: 120,
    });

    // Mute fragment plays unmuted during lead-in/lead-out and muted while inside
    const muteState = {
        action: "mute",
        hasSkipped: false,
        previewStart: 17,
        previewEnd: 38,
        fragmentStart: 20,
        fragmentEnd: 35,
    };
    assert.deepEqual(evaluateStandalonePreviewTick(18.5, muteState), {
        kind: "continue",
        phase: "lead-in",
        muted: false,
    });
    assert.deepEqual(evaluateStandalonePreviewTick(25, muteState), {
        kind: "continue",
        phase: "inside",
        muted: true,
    });
    assert.deepEqual(evaluateStandalonePreviewTick(36, muteState), {
        kind: "continue",
        phase: "lead-out",
        muted: false,
    });

    // POI plays from highlight point to +3s
    const poiState = {
        action: "poi",
        hasSkipped: false,
        previewStart: 45,
        previewEnd: 48,
        fragmentStart: 45,
        fragmentEnd: 45,
    };
    assert.deepEqual(evaluateStandalonePreviewTick(46, poiState), {
        kind: "continue",
        phase: "lead-out",
        muted: false,
    });
    assert.deepEqual(evaluateStandalonePreviewTick(48, poiState), {
        kind: "stop",
        stopTime: 48,
    });
});

test("nudgeSegmentBoundaryByFrames steps accurately by 1f, 5f, and 1s while respecting bounds and minimum frame gap", () => {
    // 25 fps => 1 frame = 0.04s
    assert.deepEqual(nudgeSegmentBoundaryByFrames([10, 20], 0, 1, 25, 100, "skip"), [10.04, 20]);
    assert.deepEqual(nudgeSegmentBoundaryByFrames([10, 20], 0, -5, 25, 100, "skip"), [9.8, 20]);
    assert.deepEqual(nudgeSegmentBoundaryByFrames([10, 20], 1, 25, 25, 100, "skip"), [10, 21]);
    assert.deepEqual(nudgeSegmentBoundaryByFrames([10, 20], 1, -1, 25, 100, "skip"), [10, 19.96]);

    // Clamps to [0, duration]
    assert.deepEqual(nudgeSegmentBoundaryByFrames([0.02, 10], 0, -5, 25, 100, "skip"), [0, 10]);
    assert.deepEqual(nudgeSegmentBoundaryByFrames([90, 99.98], 1, 5, 25, 100, "skip"), [90, 100]);

    // Prevents start >= end by preserving at least one frame gap
    assert.deepEqual(nudgeSegmentBoundaryByFrames([19.92, 20], 0, 10, 25, 100, "skip"), [19.96, 20]);
    assert.deepEqual(nudgeSegmentBoundaryByFrames([19.92, 20], 1, -10, 25, 100, "skip"), [19.92, 19.96]);

    // POI keeps both timestamps identical
    assert.deepEqual(nudgeSegmentBoundaryByFrames([30, 30], 0, 1, 25, 100, "poi"), [30.04, 30.04]);

    // Incomplete 1-bound draft steps start without inventing an end
    assert.deepEqual(nudgeSegmentBoundaryByFrames([12], 0, 1, 25, 100, "skip"), [12.04]);
});

test("nudgeSegmentBoundaryBySeconds steps exact +/-1s and +/-5s even on fractional FPS while respecting bounds and min frame gap", () => {
    // 29.97 fps => +/-1s and +/-5s stay exact to the millisecond instead of drifting to 1.001s
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([10, 20], 0, -1, 29.97, 100, "skip"), [9, 20]);
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([10, 20], 0, 1, 29.97, 100, "skip"), [11, 20]);
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([10, 20], 1, 5, 59.94, 100, "skip"), [10, 25]);
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([10, 20], 1, -5, 59.94, 100, "skip"), [10, 15]);

    // Clamps cleanly to [0, duration]
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([0.4, 10], 0, -1, 30, 100, "skip"), [0, 10]);
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([90, 99.6], 1, 1, 30, 100, "skip"), [90, 100]);

    // Preserves at least 1-frame gap when stepping across the opposite boundary
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([19.5, 20], 0, 1, 25, 100, "skip"), [19.96, 20]);
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([19.5, 20], 1, -1, 25, 100, "skip"), [19.5, 19.54]);

    // POI and 1-bound incomplete draft
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([30, 30], 0, 1, 29.97, 100, "poi"), [31, 31]);
    assert.deepEqual(nudgeSegmentBoundaryBySeconds([12], 0, -1, 29.97, 100, "skip"), [11]);
});

test("createHoldRepeatController fires once immediately, ignores quick release, repeats after delay, and stops cleanly", () => {
    assert.ok(HOLD_REPEAT_INITIAL_DELAY_MS >= 250 && HOLD_REPEAT_INITIAL_DELAY_MS <= 500);
    assert.ok(HOLD_REPEAT_FRAME_INTERVAL_MS >= 40 && HOLD_REPEAT_FRAME_INTERVAL_MS <= 150);
    assert.ok(HOLD_REPEAT_SECOND_INTERVAL_MS >= 80 && HOLD_REPEAT_SECOND_INTERVAL_MS <= 250);

    let nextId = 1;
    const timeouts = new Map();
    const intervals = new Map();
    const scheduler = {
        setTimeout(fn, ms) {
            const id = nextId++;
            timeouts.set(id, { fn, ms });
            return id;
        },
        clearTimeout(id) {
            timeouts.delete(id);
        },
        setInterval(fn, ms) {
            const id = nextId++;
            intervals.set(id, { fn, ms });
            return id;
        },
        clearInterval(id) {
            intervals.delete(id);
        },
    };

    const controller = createHoldRepeatController({ initialDelayMs: 350, scheduler });

    // Quick click: start -> immediate step -> stop before delay -> zero repeats
    let clicks = 0;
    controller.start(() => {
        clicks += 1;
    }, 80);
    assert.equal(clicks, 1);
    assert.equal(controller.isActive(), true);
    assert.equal(timeouts.size, 1);
    assert.equal(intervals.size, 0);
    controller.stop();
    assert.equal(controller.isActive(), false);
    assert.equal(timeouts.size, 0);
    assert.equal(intervals.size, 0);
    assert.equal(clicks, 1);

    // Long press: immediate step + delay trigger + 3 interval ticks -> stop clears timers
    let holds = 0;
    controller.start(() => {
        holds += 1;
    }, 130);
    assert.equal(holds, 1);
    const delayEntry = [...timeouts.values()][0];
    assert.equal(delayEntry.ms, 350);
    delayEntry.fn();
    assert.equal(holds, 2);
    assert.equal(intervals.size, 1);
    const intervalEntry = [...intervals.values()][0];
    assert.equal(intervalEntry.ms, 130);
    intervalEntry.fn();
    intervalEntry.fn();
    intervalEntry.fn();
    assert.equal(holds, 5);
    controller.stop();
    assert.equal(intervals.size, 0);
    assert.equal(controller.isActive(), false);
    // Calling stale interval callback after stop must not step
    intervalEntry.fn();
    assert.equal(holds, 5);
});

test("resolveEffectiveFrameRate, action type resolution, and draft validation enforce clean defaults and invariants", () => {
    assert.equal(resolveEffectiveFrameRate(59.94, 30), 59.94);
    assert.equal(resolveEffectiveFrameRate(0, 24), 24);
    assert.equal(resolveEffectiveFrameRate(Number.NaN, 500), 30);
    assert.equal(normalizeFragmentActionKind("mute"), "mute");
    assert.equal(normalizeFragmentActionKind("invalid"), "skip");

    const support = {
        sponsor: ["skip", "mute", "full"],
        poi_highlight: ["poi"],
        intro: ["skip", "mute"],
    };
    assert.deepEqual(resolveSupportedActionTypes("sponsor", support), ["skip", "mute", "full"]);
    assert.deepEqual(resolveSupportedActionTypes("poi_highlight", support), ["poi"]);
    assert.deepEqual(resolveSupportedActionTypes("unknown", support), ["skip"]);

    assert.equal(resolveNextActionType("poi_highlight", "skip", support), "poi");
    assert.equal(resolveNextActionType("intro", "mute", support), "mute");
    assert.equal(resolveNextActionType("intro", "full", support), "skip");
    assert.equal(resolveNextActionType("chooseACategory", "poi", support), "skip");

    assert.deepEqual(
        validateDraftSegmentsForSubmit([
            { UUID: "d1", category: "sponsor", segment: [10, 20], actionType: "skip" },
            { UUID: "d2", category: "chooseACategory", segment: [30], actionType: "skip" },
            { UUID: "d3", category: "sponsor", segment: [0, 0], actionType: "full" },
            { UUID: "d4", category: "poi_highlight", segment: [55, 55], actionType: "poi" },
        ]),
        {
            valid: false,
            missingCategoryIds: ["d2"],
            incompleteIds: ["d2"],
        }
    );

    assert.deepEqual(
        validateDraftSegmentsForSubmit([
            { UUID: "d1", category: "sponsor", segment: [10, 20], actionType: "skip" },
            { UUID: "d3", category: "sponsor", segment: [0, 0], actionType: "full" },
            { UUID: "d4", category: "poi_highlight", segment: [55, 55], actionType: "poi" },
        ]),
        {
            valid: true,
            missingCategoryIds: [],
            incompleteIds: [],
        }
    );
});

test("all legacy original-repo UI files and antd imports are completely removed from src/", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { fileURLToPath } = await import("node:url");

    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const removedLegacyFiles = [
        "src/render/SubmissionNotice.tsx",
        "src/components/SubmissionNoticeComponent.tsx",
        "src/components/SponsorTimeEditComponent.tsx",
        "src/components/NoticeComponent.tsx",
        "src/components/NoticeTextSectionComponent.tsx",
        "src/render/GenericNotice.tsx",
        "src/render/RectangleTooltip.tsx",
        "src/components/SelectorComponent.tsx",
        "src/render/CategoryPill.tsx",
        "src/components/CategoryPillComponent.tsx",
        "src/render/PersistedTooltip.tsx",
        "src/render/ChapterVote.tsx",
        "src/components/ChapterVoteComponent.tsx",
        "src/render/Tooltip.tsx",
        "src/components/Tooltip.tsx",
        "src/components/component-types.ts",
        "src/components/SkipNoticeComponent.tsx",
        "src/components/StackNoticeComponent.tsx",
        "src/components/icon/refresh.tsx",
        "src/render/playerMessage.ts",
        "src/svg-icons/sb_svg.tsx",
        "src/svg-icons/pencil_svg.tsx",
        "src/svg-icons/thumbs_up_svg.tsx",
        "src/svg-icons/thumbs_down_svg.tsx",
    ];
    for (const rel of removedLegacyFiles) {
        assert.equal(
            fs.existsSync(path.join(repoRoot, rel)),
            false,
            `Legacy original-repo UI file must stay removed: ${rel}`
        );
    }

    const walk = (dir, out = []) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full, out);
            } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
                out.push(full);
            }
        }
        return out;
    };

    const srcFiles = walk(path.join(repoRoot, "src"));
    for (const file of srcFiles) {
        const content = fs.readFileSync(file, "utf8");
        assert.equal(
            /from\s+["'](?:antd|@ant-design\/)/.test(content),
            false,
            `antd import must not exist in ${path.relative(repoRoot, file)}`
        );
    }

    const en = JSON.parse(fs.readFileSync(path.join(repoRoot, "public/_locales/en/messages.json"), "utf8"));
    const zhTw = JSON.parse(fs.readFileSync(path.join(repoRoot, "public/_locales/zh_TW/messages.json"), "utf8"));
    const zhHk = JSON.parse(fs.readFileSync(path.join(repoRoot, "public/_locales/zh_HK/messages.json"), "utf8"));
    const ja = JSON.parse(fs.readFileSync(path.join(repoRoot, "public/_locales/ja/messages.json"), "utf8"));
    const requiredKeys = [
        "actionType",
        "poi",
        "bcFragmentTabDrafts",
        "bcFragmentNoDrafts",
        "bcFragmentStart",
        "bcFragmentEnd",
        "bcFragmentPoint",
        "bcFragmentGoTo",
        "bcFragmentNow",
        "bcFragmentSetNowTitle",
        "bcFragmentSeekFrame",
        "bcFragmentPrevFrame",
        "bcFragmentNextFrame",
        "bcFragmentPrevSecond",
        "bcFragmentNextSecond",
        "bcFragmentHoldToRepeatHint",
        "bcFragmentPreviewOnlyThisSegment",
        "bcFragmentPreviewStandalone",
        "bcFragmentPreviewStandaloneTooltip",
        "bcFragmentPreviewMute",
        "bcFragmentPreviewMuteTooltip",
        "bcFragmentPreviewPoi",
        "bcFragmentPreviewPoiTooltip",
        "bcFragmentPreviewStop",
        "bcFragmentPreviewLeadIn",
        "bcFragmentPreviewInside",
        "bcFragmentPreviewMuted",
        "bcFragmentPreviewSkipped",
        "bcFragmentPreviewLeadOut",
        "bcFragmentPreviewDone",
        "bcFragmentIncompleteDraft",
        "bcFragmentUsernamePlaceholder",
        "bcFragmentSaveAndSubmit",
        "bcSkipToastPauseTimer",
        "bcSkipToastResumeTimer",
    ];
    for (const key of requiredKeys) {
        assert.ok(en[key]?.message, `Missing EN locale message for ${key}`);
        assert.ok(zhTw[key]?.message, `Missing zh_TW locale message for ${key}`);
        assert.ok(zhHk[key]?.message, `Missing zh_HK locale message for ${key}`);
        assert.ok(ja[key]?.message, `Missing ja locale message for ${key}`);
    }
});

test("mergeTimestampRanges merges unsorted, overlapping, adjacent, contained, reversed, and skips invalid entries", () => {
    assert.deepEqual(mergeTimestampRanges([]), []);
    assert.deepEqual(mergeTimestampRanges([[5, 10]]), [[5, 10]]);
    assert.deepEqual(
        mergeTimestampRanges([
            [20, 10],
            [0, 5],
            [5, 12],
            [15, 18],
            [25, 30],
            [26, 28],
            [Number.NaN, 10],
            [1, Number.POSITIVE_INFINITY],
            [42],
        ]),
        [
            [0, 20],
            [25, 30],
        ]
    );
    assert.deepEqual(
        mergeTimestampRanges([
            [30, 40],
            [10, 20],
            [0, 5],
        ]),
        [
            [0, 5],
            [10, 20],
            [30, 40],
        ]
    );
});

test("GenericUtils.getLuminance handles uppercase, shorthand, and malformed colors safely and indexesOf finds all matches", () => {
    assert.equal(Math.round(GenericUtils.getLuminance("#FFFFFF")), 255);
    assert.equal(Math.round(GenericUtils.getLuminance("#fff")), 255);
    assert.equal(Math.round(GenericUtils.getLuminance("ffffff")), 255);
    assert.equal(GenericUtils.getLuminance("#000000"), 0);
    assert.equal(GenericUtils.getLuminance("not-a-color"), 0);
    assert.equal(
        Math.round(GenericUtils.getLuminance("#00D4D6")),
        Math.round(GenericUtils.getLuminance("#00d4d6"))
    );
    assert.deepEqual(GenericUtils.indexesOf([3, 1, 3, 2, 3], 3), [0, 2, 4]);
    assert.deepEqual(GenericUtils.indexesOf([1, 2], 9), []);
});

test("first-principles cleanup invariants: dead deps, dead files, and bloated web_accessible_resources stay removed", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const repoRoot = process.cwd();

    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    for (const removedDep of ["antd", "@ant-design/icons", "content-scripts-register-polyfill"]) {
        assert.equal(removedDep in allDeps, false, `Unused dependency ${removedDep} must stay removed`);
    }

    for (const removedPath of [
        "src/config/configUtils.ts",
        "src/utils/animationUtils.ts",
        "src/permissions.ts",
        "public/permissions",
    ]) {
        assert.equal(
            fs.existsSync(path.join(repoRoot, removedPath)),
            false,
            `Dead path ${removedPath} must stay removed`
        );
    }

    const expectedWar = [
        "icons/beep.ogg",
        "content.css",
        "js/document.js",
        "_locales/en/messages.json",
        "_locales/zh_TW/messages.json",
        "_locales/zh_HK/messages.json",
        "_locales/ja/messages.json",
    ];
    for (const manifestExtra of [
        "manifest/chrome-manifest-extra.json",
        "manifest/firefox-manifest-extra.json",
        "manifest/safari-manifest-extra.json",
    ]) {
        const parsed = JSON.parse(fs.readFileSync(path.join(repoRoot, manifestExtra), "utf8"));
        const resources = Array.isArray(parsed.web_accessible_resources)
            ? typeof parsed.web_accessible_resources[0] === "string"
                ? parsed.web_accessible_resources
                : parsed.web_accessible_resources[0]?.resources
            : [];
        assert.deepEqual(resources, expectedWar, `${manifestExtra} must expose only the minimal runtime WAR set`);
        const optPerms = parsed.optional_permissions || [];
        assert.equal(optPerms.includes("webNavigation"), false, `${manifestExtra} must not request unused webNavigation`);
    }
});

test("createMainWorldScriptEnsurer coalesces concurrent startup + onInstalled calls without duplicate registration", async () => {
    const registered = new Set();
    let getCalls = 0;
    let registerCalls = 0;
    let updateCalls = 0;

    const api = {
        async getRegisteredContentScripts({ ids }) {
            getCalls++;
            await new Promise((resolve) => setTimeout(resolve, 15));
            return ids.filter((id) => registered.has(id)).map((id) => ({ id }));
        },
        async registerContentScripts(scripts) {
            registerCalls++;
            for (const script of scripts) {
                if (registered.has(script.id)) {
                    throw new Error(`Duplicate script ID '${script.id}'`);
                }
                registered.add(script.id);
            }
        },
        async updateContentScripts(scripts) {
            updateCalls++;
            for (const script of scripts) {
                if (!registered.has(script.id)) {
                    throw new Error(`Nonexistent script ID '${script.id}'`);
                }
            }
        },
    };

    const ensure = createMainWorldScriptEnsurer(() => api, { id: "bsb-document-main" });

    // Simulate top-level SW startup and chrome.runtime.onInstalled firing concurrently
    await Promise.all([ensure(), ensure(), ensure()]);
    assert.equal(getCalls, 1, "Concurrent callers must coalesce into a single getRegisteredContentScripts call");
    assert.equal(registerCalls, 1, "Concurrent callers must register only once");
    assert.equal(updateCalls, 0);

    // Subsequent call (e.g. extension update on warm SW) updates cleanly
    await ensure();
    assert.equal(getCalls, 2);
    assert.equal(registerCalls, 1);
    assert.equal(updateCalls, 1);
});

test("createMainWorldScriptEnsurer recovers from external Duplicate script ID and Nonexistent script ID races", async () => {
    let updateCount = 0;
    let registerCount = 0;

    // Case 1: Cross-worker race where getRegisteredContentScripts returned [] but registerContentScripts throws Duplicate
    const duplicateRaceApi = {
        async getRegisteredContentScripts() {
            return [];
        },
        async registerContentScripts() {
            registerCount++;
            throw new Error("Duplicate script ID 'bsb-document-main'");
        },
        async updateContentScripts() {
            updateCount++;
        },
    };
    const ensureDup = createMainWorldScriptEnsurer(() => duplicateRaceApi, { id: "bsb-document-main" });
    await ensureDup();
    assert.equal(registerCount, 1);
    assert.equal(updateCount, 1, "Must fall back to updateContentScripts on Duplicate script ID error");

    // Case 2: Opposite race where script vanished between getRegisteredContentScripts and updateContentScripts
    let regFallbackCount = 0;
    const missingRaceApi = {
        async getRegisteredContentScripts() {
            return [{ id: "bsb-document-main" }];
        },
        async updateContentScripts() {
            throw new Error("Nonexistent script ID 'bsb-document-main'");
        },
        async registerContentScripts() {
            regFallbackCount++;
        },
    };
    const ensureMissing = createMainWorldScriptEnsurer(() => missingRaceApi, { id: "bsb-document-main" });
    await ensureMissing();
    assert.equal(regFallbackCount, 1, "Must fall back to registerContentScripts on Nonexistent script ID error");

    // Case 3: Unrelated error propagates and clears in-flight lock so next call can retry
    let attempts = 0;
    const transientErrApi = {
        async getRegisteredContentScripts() {
            attempts++;
            if (attempts === 1) {
                throw new Error("Transient IPC failure");
            }
            return [];
        },
        async registerContentScripts() {
            return undefined;
        },
        async updateContentScripts() {
            return undefined;
        },
    };
    const ensureRetry = createMainWorldScriptEnsurer(() => transientErrApi, { id: "bsb-document-main" });
    await assert.rejects(() => ensureRetry(), /Transient IPC failure/);
    await ensureRetry();
    assert.equal(attempts, 2, "In-flight lock must reset after rejection so retries succeed");
});

test("every icon-only button and link across src/**/*.tsx exposes tips text and aria-label", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const repoRoot = process.cwd();

    const collectFiles = (dir, out = []) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                collectFiles(fullPath, out);
            } else if (entry.name.endsWith(".tsx")) {
                out.push(fullPath);
            }
        }
        return out;
    };

    const tsxFiles = collectFiles(path.join(repoRoot, "src"));
    const violations = [];
    let checkedIconButtons = 0;

    for (const file of tsxFiles) {
        const src = fs.readFileSync(file, "utf8");
        const openRe = /<(button|a)\b/g;
        let match;
        while ((match = openRe.exec(src))) {
            const tag = match[1];
            const start = match.index;
            const line = src.slice(0, start).split("\n").length;
            let i = start + match[0].length;
            let brace = 0;
            let quote = null;
            while (i < src.length) {
                const ch = src[i];
                if (quote) {
                    if (ch === "\\" && quote !== "`") {
                        i += 2;
                        continue;
                    }
                    if (ch === quote) {
                        quote = null;
                    }
                    i += 1;
                    continue;
                }
                if (ch === "\"" || ch === "'" || ch === "`") {
                    quote = ch;
                    i += 1;
                    continue;
                }
                if (ch === "{") {
                    brace += 1;
                    i += 1;
                    continue;
                }
                if (ch === "}") {
                    brace = Math.max(0, brace - 1);
                    i += 1;
                    continue;
                }
                if (brace === 0 && ch === ">") {
                    break;
                }
                i += 1;
            }
            const openTag = src.slice(start, i + 1);
            const selfClosing = openTag.endsWith("/>");
            let body = "";
            if (!selfClosing) {
                const closeRe = new RegExp(`</?${tag}\\b`, "g");
                closeRe.lastIndex = i + 1;
                let depth = 1;
                let closeMatch;
                while ((closeMatch = closeRe.exec(src))) {
                    if (closeMatch[0].startsWith("</")) {
                        depth -= 1;
                    } else {
                        depth += 1;
                    }
                    if (depth === 0) {
                        body = src.slice(i + 1, closeMatch.index);
                        break;
                    }
                }
            }

            const strippedBody = body
                .replace(/<svg[\s\S]*?<\/svg>/g, "")
                .replace(/<img[^>]*\/?>/g, "")
                .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
                .replace(/<[^>]+>/g, " ")
                .replace(/\s+/g, " ")
                .trim();

            const isIconOrSymbolOnly =
                strippedBody === "" ||
                strippedBody === "×" ||
                strippedBody === "✕" ||
                strippedBody === "+" ||
                strippedBody === "-" ||
                strippedBody === "−" ||
                strippedBody === "&times;";

            if (!isIconOrSymbolOnly) {
                continue;
            }

            // Custom heatmap cells manage their own floating React tooltip via aria-describedby.
            if (/\baria-describedby=/.test(openTag)) {
                continue;
            }

            checkedIconButtons += 1;
            const hasTip = /\bdata-bc-tip=/.test(openTag) || /\btitle=/.test(openTag);
            const hasAriaLabel = /\baria-label=/.test(openTag);
            if (!hasTip || !hasAriaLabel) {
                violations.push(
                    `${path.relative(repoRoot, file)}:${line} <${tag}> missing ${!hasTip ? "tip" : ""}${
                        !hasTip && !hasAriaLabel ? "+" : ""
                    }${!hasAriaLabel ? "aria-label" : ""}`
                );
            }
        }
    }

    assert.ok(checkedIconButtons >= 25, `Expected to audit >=25 icon-only buttons, audited ${checkedIconButtons}`);
    assert.deepEqual(violations, [], `Icon-only buttons missing tips/aria-label:\n${violations.join("\n")}`);
});

test("resolveEffectiveActiveDrawer keeps Drafts expanded by default whenever drafts exist unless manually collapsed", () => {
    // 0 drafts -> stays none
    assert.equal(
        resolveEffectiveActiveDrawer({
            currentDrawer: "none",
            draftCount: 0,
            userCollapsedDrafts: false,
            hideUploadControls: false,
            hideInfoSection: false,
            chapterCount: 0,
        }),
        "none"
    );
    // >=1 draft and not manually collapsed -> auto-opens drafts
    assert.equal(
        resolveEffectiveActiveDrawer({
            currentDrawer: "none",
            draftCount: 1,
            userCollapsedDrafts: false,
            hideUploadControls: false,
            hideInfoSection: false,
            chapterCount: 0,
        }),
        "drafts"
    );
    // Manually collapsed -> respects user choice
    assert.equal(
        resolveEffectiveActiveDrawer({
            currentDrawer: "none",
            draftCount: 2,
            userCollapsedDrafts: true,
            hideUploadControls: false,
            hideInfoSection: false,
            chapterCount: 0,
        }),
        "none"
    );
    // Another tab active -> does not hijack user tab
    assert.equal(
        resolveEffectiveActiveDrawer({
            currentDrawer: "segments",
            draftCount: 1,
            userCollapsedDrafts: false,
            hideUploadControls: false,
            hideInfoSection: false,
            chapterCount: 0,
        }),
        "segments"
    );
    // Drafts cleared while drafts drawer was open -> collapses back to none
    assert.equal(
        resolveEffectiveActiveDrawer({
            currentDrawer: "drafts",
            draftCount: 0,
            userCollapsedDrafts: false,
            hideUploadControls: false,
            hideInfoSection: false,
            chapterCount: 0,
        }),
        "none"
    );
    // Upload controls hidden -> drafts never auto-open
    assert.equal(
        resolveEffectiveActiveDrawer({
            currentDrawer: "none",
            draftCount: 1,
            userCollapsedDrafts: false,
            hideUploadControls: true,
            hideInfoSection: false,
            chapterCount: 0,
        }),
        "none"
    );
});

test("DraftFragmentCard and sidebar styles enforce top-left preview icon, unified Go to/Now header, flanking frame icons, and clean toolbar", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const repoRoot = process.cwd();

    const cardSrc = fs.readFileSync(
        path.join(repoRoot, "src/components/videoFragmentPanel/DraftFragmentCard.tsx"),
        "utf8"
    );
    const panelSrc = fs.readFileSync(
        path.join(repoRoot, "src/components/videoFragmentPanel/VideoFragmentPanelComponent.tsx"),
        "utf8"
    );
    const stylesSrc = fs.readFileSync(
        path.join(repoRoot, "src/components/videoFragmentPanel/videoFragmentPanelStyles.ts"),
        "utf8"
    );

    assert.ok(cardSrc.includes("bc-vfp-bound-grid"), "DraftFragmentCard must use 2-column .bc-vfp-bound-grid");
    assert.ok(cardSrc.includes("bc-vfp-icon-btn is-preview"), "Preview button must be an icon button in top-left corner");
    assert.ok(cardSrc.includes("bc-vfp-icon-btn is-delete"), "Draft delete button must use semantic red .is-delete");
    assert.ok(cardSrc.includes("bc-vfp-bound-text-btn is-start"), "Go to must be a unified text button at start");
    assert.ok(cardSrc.includes("bc-vfp-bound-text-btn is-end"), "Now must be a unified text button at end");
    assert.ok(cardSrc.includes("bc-vfp-time-editor"), "Frame and second steppers must flank the time editor");
    assert.ok(cardSrc.includes("bc-vfp-frame-icon-btn"), "Prev/Next frame and second buttons must be icon-only");
    assert.ok(cardSrc.includes('data-action="sec-dec"'), "Previous second button must exist around time editor");
    assert.ok(cardSrc.includes('data-action="sec-inc"'), "Next second button must exist around time editor");
    assert.ok(cardSrc.includes("createHoldRepeatController"), "Stepper buttons must use hold-repeat controller");
    assert.ok(cardSrc.includes("onPointerDown"), "Stepper buttons must support pointer long-press");
    assert.equal(cardSrc.includes("shiftKey"), false, "Stepper buttons must not rely on Shift modifier key");
    assert.equal(cardSrc.includes("altKey"), false, "Stepper buttons must not rely on Alt modifier key");
    assert.equal(panelSrc.includes("bc-vfp-fps-chip"), false, "FPS tag must be removed from drafts toolbar");
    assert.equal(panelSrc.includes("export-drafts"), false, "Draft export icon must be removed from drafts toolbar");
    assert.ok(
        panelSrc.includes("bcFragmentPreviewOnlyThisSegment"),
        "Preview checkbox must be labeled Only skip this segment during preview"
    );
    assert.ok(
        panelSrc.includes("bc-vfp-btn bc-vfp-btn-square is-delete"),
        "Clear segments trash button must use semantic red .is-delete"
    );
    assert.ok(
        stylesSrc.includes("grid-template-columns: repeat(2, minmax(0, 1fr))"),
        "Sidebar styles must render Start & End side-by-side on one row"
    );
    assert.ok(
        stylesSrc.includes("grid-template-columns: 1fr auto 1fr"),
        "Boundary header must center timer title between Go to and Now"
    );
    assert.ok(
        stylesSrc.includes("[data-bc-tip]:hover::after"),
        "Sidebar Shadow-DOM styles must render instant [data-bc-tip] tooltips on hover/focus"
    );
});






