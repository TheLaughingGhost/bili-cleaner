import test from "node:test";
import assert from "node:assert/strict";
import {
    compileAllCleanerPatterns,
    evaluateVideoCard,
    extractDurationFromCandidates,
    findMatchingPattern,
    formatDurationLabel,
    parseDurationSeconds,
    testSampleAgainstGroup,
    validateRegexPattern,
} from "../src/content/cleanerCore.ts";

test("parseDurationSeconds handles MM:SS, HH:MM:SS, and rejects non-durations", () => {
    assert.equal(parseDurationSeconds("0:25"), 25);
    assert.equal(parseDurationSeconds("01:30"), 90);
    assert.equal(parseDurationSeconds("1:02:03"), 3723);
    assert.equal(parseDurationSeconds("LIVE"), null);
    assert.equal(parseDurationSeconds(""), null);
    assert.equal(parseDurationSeconds(null), null);
});

test("extractDurationFromCandidates picks the duration stat from multi-stat cover cards", () => {
    assert.equal(extractDurationFromCandidates(["1.6w", "26", "23:42"]), "23:42");
    assert.equal(extractDurationFromCandidates(["120", "00:18"]), "00:18");
    assert.equal(extractDurationFromCandidates(["1.2k", "LIVE", ""]), null);
});

test("evaluateVideoCard also matches card badge tagsText against common and video rules", () => {
    const compiled = compileAllCleanerPatterns({
        cleanerCustomCommonPatterns: ["ChargeExclusive"],
        cleanerCustomVideoPatterns: ["CookingShow"],
    });

    const tagHit = evaluateVideoCard(
        { durationStr: "23:42", title: "Normal Vlog", tagsText: "ChargeExclusive", upName: "ChefChannel" },
        compiled,
        { cleanerFilterShortVideos: true, cleanerMinVideoDuration: 30, cleanerFilterVideoTitles: true }
    );
    assert.equal(tagHit.shouldRemove, true);
    assert.equal(tagHit.reason, "title");

    const titleOff = evaluateVideoCard(
        { durationStr: "23:42", title: "Normal Vlog", tagsText: "ChargeExclusive", upName: "ChefChannel" },
        compiled,
        { cleanerFilterShortVideos: true, cleanerMinVideoDuration: 30, cleanerFilterVideoTitles: false }
    );
    assert.equal(titleOff.shouldRemove, false);
});

test("compileAllCleanerPatterns compiles user custom rules safely with empty defaults", () => {
    const empty = compileAllCleanerPatterns({});
    assert.equal(empty.status.length, 0);
    assert.equal(empty.comment.length, 0);
    assert.equal(empty.video.length, 0);
    assert.equal(empty.up.length, 0);

    const compiled = compileAllCleanerPatterns({
        cleanerCustomCommonPatterns: ["^sponsored", "[invalid-regex"],
        cleanerCustomCommentPatterns: ["^\\d+$"],
        cleanerCustomStatusPatterns: ["giveaway"],
        cleanerCustomVideoPatterns: ["clickbait"],
        cleanerCustomUpPatterns: ["SpamChannel"],
    });

    // Common patterns inherit into status, comment, and video, but not uploader
    assert.ok(findMatchingPattern("sponsored showcase", compiled.video));
    assert.ok(findMatchingPattern("sponsored post", compiled.status));
    assert.ok(findMatchingPattern("sponsored reply", compiled.comment));
    assert.equal(findMatchingPattern("sponsored", compiled.up), null);

    // Group-specific patterns work and invalid regex was safely skipped
    assert.ok(findMatchingPattern("12345", compiled.comment));
    assert.ok(findMatchingPattern("big giveaway", compiled.status));
    assert.ok(findMatchingPattern("pure clickbait video", compiled.video));
    assert.ok(findMatchingPattern("SpamChannel", compiled.up));
});

test("evaluateVideoCard respects per-function toggles and custom duration threshold", () => {
    const compiled = compileAllCleanerPatterns({
        cleanerCustomVideoPatterns: ["Clickbait"],
        cleanerCustomUpPatterns: ["SpamBot"],
    });

    // Short video blocked when enabled (< 30s)
    const shortHit = evaluateVideoCard(
        { durationStr: "0:18", title: "Normal clip", upName: "Creator" },
        compiled,
        { cleanerFilterShortVideos: true, cleanerMinVideoDuration: 30 }
    );
    assert.equal(shortHit.shouldRemove, true);
    assert.equal(shortHit.reason, "duration");

    // Same video kept when short-video toggle is off
    const shortOff = evaluateVideoCard(
        { durationStr: "0:18", title: "Normal clip", upName: "Creator" },
        compiled,
        { cleanerFilterShortVideos: false, cleanerFilterVideoTitles: true, cleanerFilterUploaders: true }
    );
    assert.equal(shortOff.shouldRemove, false);

    // Uploader filter toggle respected
    const upHit = evaluateVideoCard(
        { durationStr: "5:00", title: "Normal clip", upName: "SpamBot" },
        compiled,
        { cleanerFilterUploaders: true }
    );
    assert.equal(upHit.shouldRemove, true);
    assert.equal(upHit.reason, "uploader");

    const upOff = evaluateVideoCard(
        { durationStr: "5:00", title: "Normal clip", upName: "SpamBot" },
        compiled,
        { cleanerFilterUploaders: false }
    );
    assert.equal(upOff.shouldRemove, false);
});

test("validateRegexPattern validates user-entered custom patterns", () => {
    assert.equal(validateRegexPattern("^Promo|Ad$").ok, true);
    assert.equal(validateRegexPattern("").ok, false);
    assert.equal(validateRegexPattern("(unclosed").ok, false);
});

test("formatDurationLabel and testSampleAgainstGroup power Preferences UX", () => {
    assert.equal(formatDurationLabel(0), "Off");
    assert.equal(formatDurationLabel(30), "0:30");
    assert.equal(formatDurationLabel(125), "2:05");

    const customHit = testSampleAgainstGroup("Breaking Clickbait", "video", {
        cleanerCustomVideoPatterns: ["Clickbait"],
    });
    assert.equal(customHit.matched, true);
    assert.equal(customHit.origin, "custom");

    const inheritedHit = testSampleAgainstGroup("GlobalSpam alert", "comment", {
        cleanerCustomCommonPatterns: ["GlobalSpam"],
    });
    assert.equal(inheritedHit.matched, true);
    assert.equal(inheritedHit.origin, "common-custom");

    const upIsolated = testSampleAgainstGroup("GlobalSpam", "up", {
        cleanerCustomCommonPatterns: ["GlobalSpam"],
    });
    assert.equal(upIsolated.matched, false);
});

test("resolveEffectiveTheme supports Light, Dark, System, and legacy darkMode", async () => {
    const { resolveEffectiveTheme } = await import("../src/utils/theme.ts");
    assert.equal(resolveEffectiveTheme("light", true, true), "light");
    assert.equal(resolveEffectiveTheme("dark", false, false), "dark");
    assert.equal(resolveEffectiveTheme("system", false, true), "dark");
    assert.equal(resolveEffectiveTheme("system", true, false), "light");
    assert.equal(resolveEffectiveTheme(undefined, false, true), "light");
    assert.equal(resolveEffectiveTheme(undefined, true, false), "dark");
});

test("i18n helpers normalize language preferences and format placeholders", async () => {
    const {
        isValidLanguagePreference,
        normalizeLanguagePreference,
        getEffectiveLanguageTag,
        formatLocaleMessage,
    } = await import("../src/utils/i18n.ts");
    assert.equal(isValidLanguagePreference("auto"), true);
    assert.equal(isValidLanguagePreference("en"), true);
    assert.equal(isValidLanguagePreference("zh_TW"), true);
    assert.equal(isValidLanguagePreference("zh_CN"), false);
    assert.equal(normalizeLanguagePreference("invalid"), "auto");
    assert.equal(getEffectiveLanguageTag("en"), "en");
    assert.equal(getEffectiveLanguageTag("zh_TW"), "zh-TW");
    assert.equal(
        formatLocaleMessage(
            {
                message: "Found $COUNT$ items for \"$QUERY$\" ($$100)",
                placeholders: { count: { content: "$1" }, query: { content: "$2" } },
            },
            ["3", "ad"]
        ),
        'Found 3 items for "ad" ($100)'
    );
});

