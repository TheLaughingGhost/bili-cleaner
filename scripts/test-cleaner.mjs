import test from "node:test";
import assert from "node:assert/strict";
import {
    compileAllCleanerPatterns,
    evaluateVideoCard,
    extractDurationFromCandidates,
    extractSpaceUidFromUrl,
    findMatchingPattern,
    formatDurationLabel,
    isUploaderInChargingList,
    normalizeChargingListMode,
    normalizeChargingUpList,
    parseDurationSeconds,
    parseManualChargingEntry,
    shouldHideChargingForUploader,
    testSampleAgainstGroup,
    toggleUploaderInChargingList,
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
    assert.equal(extractDurationFromCandidates(["10k", "5", "08:15"]), "08:15");
    assert.equal(extractDurationFromCandidates(["120", "00:18"]), "00:18");
    assert.equal(extractDurationFromCandidates(["1.2k", "LIVE", ""]), null);
});

test("evaluateVideoCard also matches card badge tagsText against common and video rules", () => {
    const compiled = compileAllCleanerPatterns({
        cleanerCustomCommonPatterns: ["PromoBadge"],
        cleanerCustomVideoPatterns: ["SampleTopic"],
    });

    const tagHit = evaluateVideoCard(
        { durationStr: "08:15", title: "Normal Vlog", tagsText: "PromoBadge", upName: "SampleCreator" },
        compiled,
        { cleanerFilterShortVideos: true, cleanerMinVideoDuration: 30, cleanerFilterVideoTitles: true }
    );
    assert.equal(tagHit.shouldRemove, true);
    assert.equal(tagHit.reason, "title");

    const titleOff = evaluateVideoCard(
        { durationStr: "08:15", title: "Normal Vlog", tagsText: "PromoBadge", upName: "SampleCreator" },
        compiled,
        { cleanerFilterShortVideos: true, cleanerMinVideoDuration: 30, cleanerFilterVideoTitles: false }
    );
    assert.equal(titleOff.shouldRemove, false);
});

test("per-UP charge-only Blocklist and Allowlist modes evaluate and toggle accurately", () => {
    assert.equal(extractSpaceUidFromUrl("https://space.bilibili.com/10001/upload/video"), "10001");
    assert.equal(extractSpaceUidFromUrl("https://space.bilibili.com/en/20002/upload/video?tid=0"), "20002");
    assert.equal(extractSpaceUidFromUrl("//space.bilibili.com/30003"), "30003");
    assert.equal(extractSpaceUidFromUrl("/zh-Hans/40004/upload/video"), "40004");
    assert.equal(extractSpaceUidFromUrl("https://www.bilibili.com/video/BV1xx411c7mD"), null);

    assert.deepEqual(parseManualChargingEntry("10001"), { id: "10001", name: "UID 10001" });
    assert.deepEqual(parseManualChargingEntry("UID 10001"), { id: "10001", name: "UID 10001" });
    assert.deepEqual(parseManualChargingEntry("#10001"), { id: "10001", name: "UID 10001" });
    assert.deepEqual(parseManualChargingEntry("https://space.bilibili.com/20002/upload/video"), {
        id: "20002",
        name: "UID 20002",
    });
    assert.deepEqual(parseManualChargingEntry("CreatorAlpha"), { id: "", name: "CreatorAlpha" });
    assert.equal(parseManualChargingEntry("   "), null);

    assert.equal(normalizeChargingListMode("allowlist"), "allowlist");
    assert.equal(normalizeChargingListMode("blocklist"), "blocklist");
    assert.equal(normalizeChargingListMode("invalid"), "blocklist");

    const deduped = normalizeChargingUpList([
        { id: "10001", name: "Alpha" },
        { id: "10001", name: "AlphaDup" },
        { id: "", name: "Beta" },
        { id: "", name: "beta" },
    ]);
    assert.equal(deduped.length, 2);
    assert.equal(isUploaderInChargingList({ id: "10001", name: "Other" }, deduped), true);
    // Distinct UIDs must NOT match by stale/same display name during SPA transitions
    assert.equal(isUploaderInChargingList({ id: "20002", name: "Alpha" }, deduped), false);
    assert.equal(isUploaderInChargingList({ id: "99999", name: "BETA" }, deduped), true);
    assert.equal(isUploaderInChargingList({ id: "99999", name: "Gamma" }, deduped), false);

    // Blocklist mode: only listed UPs have charge-only videos/selectors hidden
    const blockCfg = {
        enableUiCleaner: true,
        cleanerHideChargingVideos: true,
        cleanerChargingListMode: "blocklist",
        cleanerChargingUpList: deduped,
    };
    assert.equal(shouldHideChargingForUploader({ id: "10001", name: "Alpha" }, blockCfg), true);
    assert.equal(shouldHideChargingForUploader({ id: "99999", name: "Gamma" }, blockCfg), false);

    // Allowlist mode: all UPs except listed UPs have charge-only videos/selectors hidden
    const allowCfg = {
        ...blockCfg,
        cleanerChargingListMode: "allowlist",
    };
    assert.equal(shouldHideChargingForUploader({ id: "10001", name: "Alpha" }, allowCfg), false);
    assert.equal(shouldHideChargingForUploader({ id: "99999", name: "Gamma" }, allowCfg), true);

    // Master or feature toggle off disables charging hiding
    assert.equal(
        shouldHideChargingForUploader({ id: "10001", name: "Alpha" }, { ...blockCfg, cleanerHideChargingVideos: false }),
        false
    );

    // evaluateVideoCard hides charging cards according to mode & list
    const compiled = compileAllCleanerPatterns({});
    const blockedCard = evaluateVideoCard(
        { durationStr: "10:00", title: "Episode 1", upId: "10001", upName: "Alpha", isCharging: true },
        compiled,
        blockCfg
    );
    assert.equal(blockedCard.shouldRemove, true);
    assert.equal(blockedCard.reason, "charging");

    const allowedRegularCard = evaluateVideoCard(
        { durationStr: "10:00", title: "Episode 2", upId: "10001", upName: "Alpha", isCharging: false },
        compiled,
        blockCfg
    );
    assert.equal(allowedRegularCard.shouldRemove, false);

    // Toggle helper adds and removes cleanly
    const added = toggleUploaderInChargingList(deduped, { id: "50005", name: "Delta" });
    assert.equal(added.added, true);
    assert.equal(added.list.length, 3);
    const removed = toggleUploaderInChargingList(added.list, { id: "50005", name: "Delta" });
    assert.equal(removed.added, false);
    assert.equal(removed.list.length, 2);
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

