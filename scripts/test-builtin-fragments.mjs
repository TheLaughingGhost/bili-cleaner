import test from "node:test";
import assert from "node:assert/strict";

import {
    parseBuiltinFragments,
    isBuiltinFragmentMarked,
    fetchBuiltinFragments,
    clearBuiltinFragmentsCache,
} from "../src/utils/builtinFragments.ts";
import { generateGhostBackdropStamps } from "../src/utils/ghostBackdrop.ts";

function createSeededRng(seed) {
    let state = seed >>> 0;
    return () => {
        state = (1664525 * state + 1013904223) >>> 0;
        return state / 0x100000000;
    };
}

test("parseBuiltinFragments filters invalid items, clamps to duration, deduplicates, and sorts", () => {
    const raw = [
        { content: "  Outro  ", from: 320, to: 410, type: 2 },
        { content: "Intro", from: 0, to: 65, type: 2 },
        { content: "Sponsor Read", from: 180, to: 245, type: 2 },
        { content: "Duplicate Sponsor", from: 180.1, to: 244.9, type: 2 },
        { content: "Invalid zero length", from: 100, to: 100, type: 1 },
        { content: "Invalid reversed", from: 200, to: 150, type: 2 },
        { content: "Negative start", from: -5, to: 10, type: 2 },
        { content: "", from: 65, to: 120, type: 2 },
        null,
    ];

    const parsed = parseBuiltinFragments(raw, 400);
    assert.deepEqual(parsed, [
        { title: "Intro", start: 0, end: 65, type: 2 },
        { title: "Chapter #4", start: 65, end: 120, type: 2 },
        { title: "Sponsor Read", start: 180, end: 245, type: 2 },
        { title: "Outro", start: 320, end: 400, type: 2 },
    ]);
});

test("isBuiltinFragmentMarked detects matching complete segments within tolerance", () => {
    const segments = [
        { segment: [10] },
        { segment: [180.2, 244.8] },
    ];
    assert.equal(isBuiltinFragmentMarked({ start: 180, end: 245 }, segments), true);
    assert.equal(isBuiltinFragmentMarked({ start: 0, end: 65 }, segments), false);
    assert.equal(isBuiltinFragmentMarked({ start: 10, end: 20 }, segments), false);
});

test("fetchBuiltinFragments uses wbi/v2 primary endpoint and caches by bvid+cid", async () => {
    clearBuiltinFragmentsCache();
    let calls = 0;
    const mockFetch = async (url) => {
        calls++;
        assert.match(url, /api\.bilibili\.com\/x\/player\/wbi\/v2\?bvid=BV1TEST12345&cid=998877/);
        return {
            ok: true,
            json: async () => ({
                code: 0,
                data: {
                    cid: 998877,
                    view_points: [
                        { content: "Main Topic", from: 0, to: 120, type: 2 },
                        { content: "Sponsor", from: 120, to: 185, type: 2 },
                    ],
                },
            }),
        };
    };

    const first = await fetchBuiltinFragments("BV1TEST12345", "998877", 180, mockFetch);
    assert.equal(calls, 1);
    assert.deepEqual(first, [
        { title: "Main Topic", start: 0, end: 120, type: 2 },
        { title: "Sponsor", start: 120, end: 180, type: 2 },
    ]);

    // Second call hits memory cache without extra network request and applies updated duration
    const second = await fetchBuiltinFragments("BV1TEST12345", "998877", 200, mockFetch);
    assert.equal(calls, 1);
    assert.equal(second[1].end, 185);
});

test("fetchBuiltinFragments falls back to /x/player/v2 and rejects cid mismatch", async () => {
    clearBuiltinFragmentsCache();
    const urls = [];
    const mockFetch = async (url) => {
        urls.push(url);
        if (url.includes("/wbi/v2")) {
            return { ok: false, json: async () => ({}) };
        }
        return {
            ok: true,
            json: async () => ({
                code: 0,
                data: {
                    cid: 555,
                    view_points: [{ content: "Ad Segment", from: 50, to: 90, type: 2 }],
                },
            }),
        };
    };

    const result = await fetchBuiltinFragments("BV1FALLBACK1", 555, 300, mockFetch);
    assert.equal(urls.length, 2);
    assert.match(urls[0], /\/x\/player\/wbi\/v2/);
    assert.match(urls[1], /\/x\/player\/v2/);
    assert.deepEqual(result, [{ title: "Ad Segment", start: 50, end: 90, type: 2 }]);

    // Mismatched cid must be rejected and NOT cached
    clearBuiltinFragmentsCache();
    let mismatchCalls = 0;
    const mismatchFetch = async () => {
        mismatchCalls++;
        return {
            ok: true,
            json: async () => ({
                code: 0,
                data: {
                    cid: 999999,
                    view_points: [{ content: "Wrong Video", from: 0, to: 30, type: 2 }],
                },
            }),
        };
    };
    const rejected = await fetchBuiltinFragments("BV1MISMATCH", 123, 300, mismatchFetch);
    assert.deepEqual(rejected, []);
    assert.equal(mismatchCalls, 2);
});

test("generateGhostBackdropStamps fills padding zones without overlapping content or stamps", () => {
    const viewport = { width: 1920, height: 1080 };
    const contentBox = { left: 372, top: 36, right: 1548, bottom: 1044 };
    const stamps = generateGhostBackdropStamps(viewport, contentBox, createSeededRng(42));

    assert.ok(stamps.length >= 16, `Expected rich scatter in wide gutters, got ${stamps.length}`);

    let leftCount = 0;
    let rightCount = 0;
    for (let i = 0; i < stamps.length; i++) {
        const s = stamps[i];
        assert.ok(s.x >= 0 && s.y >= 0, "Stamp starts inside viewport");
        assert.ok(s.x + s.size <= viewport.width && s.y + s.size <= viewport.height, "Stamp fits inside viewport");
        assert.ok(s.opacity >= 0.08 && s.opacity <= 0.18, "Stamp opacity stays subtle");

        const overlapsContent =
            s.x < contentBox.right &&
            s.x + s.size > contentBox.left &&
            s.y < contentBox.bottom &&
            s.y + s.size > contentBox.top;
        assert.equal(overlapsContent, false, "Stamp must never overlap sidebar or settings panel");

        if (s.x + s.size <= contentBox.left) leftCount++;
        if (s.x >= contentBox.right) rightCount++;

        for (let j = i + 1; j < stamps.length; j++) {
            const other = stamps[j];
            const dist = Math.hypot(
                s.x + s.size / 2 - (other.x + other.size / 2),
                s.y + s.size / 2 - (other.y + other.size / 2)
            );
            assert.ok(dist >= (s.size + other.size) / 2, "Stamps must never overlap each other");
        }
    }

    assert.ok(leftCount >= 6, `Expected stamps in left gutter, got ${leftCount}`);
    assert.ok(rightCount >= 6, `Expected stamps in right gutter, got ${rightCount}`);
});
