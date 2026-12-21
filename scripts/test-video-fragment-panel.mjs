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

class FakeElement {
    constructor(tagName, { id = "", classes = [], attrs = {} } = {}) {
        this.tagName = tagName;
        this.id = id;
        this._classes = new Set(classes);
        this._attrs = new Map(Object.entries(attrs));
        this.children = [];
        this.parentElement = null;
        this.parentNode = null;
    }

    append(child) {
        child.parentElement = this;
        child.parentNode = this;
        this.children.push(child);
        return child;
    }

    get firstChild() {
        return this.children[0] ?? null;
    }

    get nextSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.children.indexOf(this);
        return idx >= 0 && idx + 1 < this.parentElement.children.length
            ? this.parentElement.children[idx + 1]
            : null;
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
}

function createMockDoc({ screen = "normal", withRcmdTab = true, useDanmakuFallback = false } = {}) {
    const player = new FakeElement("div", {
        classes: ["bpx-player-container"],
        attrs: screen ? { "data-screen": screen } : {},
    });

    if (useDanmakuFallback) {
        const parent = new FakeElement("div", { classes: ["custom-sidebar"] });
        const danmaku = parent.append(new FakeElement("div", { id: "danmukuBox" }));
        const map = new Map([
            [".bpx-player-container", player],
            ["#danmukuBox", danmaku],
        ]);
        return {
            doc: { querySelector: (sel) => map.get(sel) ?? null },
            parent,
            danmaku,
        };
    }

    const inner = new FakeElement("div", { classes: ["right-container-inner", "scroll-sticky"] });
    const upPanel = inner.append(new FakeElement("div", { classes: ["up-panel-container"] }));
    const aboveModules = inner.append(new FakeElement("div", { classes: ["video-pod-above-modules"] }));
    const rcmdTab = withRcmdTab ? inner.append(new FakeElement("div", { classes: ["rcmd-tab"] })) : null;
    const map = new Map([
        [".bpx-player-container", player],
        [".right-container-inner", inner],
    ]);
    return {
        doc: { querySelector: (sel) => map.get(sel) ?? null },
        inner,
        upPanel,
        aboveModules,
        rcmdTab,
    };
}

test("resolveSidebarMountTarget mounts at top of right sidebar in normal mode", () => {
    const prevHtmlElement = globalThis.HTMLElement;
    globalThis.HTMLElement = FakeElement;
    try {
        const { doc, inner, upPanel } = createMockDoc({ screen: "normal" });
        const target = resolveSidebarMountTarget(doc);
        assert.ok(target);
        assert.equal(target.mode, "normal");
        assert.equal(target.container, inner);
        assert.equal(target.referenceNode, upPanel);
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
