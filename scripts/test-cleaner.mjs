import test from "node:test";
import assert from "node:assert/strict";
import {
    assertNever,
    buildBilibiliDynamicUrl,
    buildBilibiliSpaceUrl,
    compileAllCleanerPatterns,
    evaluateStatusCard,
    evaluateVideoCard,
    extractCanonicalCoverKey,
    extractDurationFromCandidates,
    extractSpaceUidFromUrl,
    findActivePaidChargingEntry,
    findMatchingPattern,
    formatBilibiliOriginHostPath,
    formatDurationLabel,
    formatVideoSegmentTimeRange,
    getHiddenItemCleanerGroup,
    getNextPaidChargingExpiryMs,
    groupHiddenPageItems,
    HIDDEN_CLEANER_GROUPS,
    isCompactUiIconReason,
    isHiddenItemKind,
    isHiddenItemReason,
    isUiIconReason,
    isUploaderInChargingList,
    isVideoSegmentAction,
    movePatternBetweenGroups,
    normalizeBilibiliImageUrl,
    normalizeBilibiliOriginUrl,
    normalizeBilibiliStatusUrl,
    normalizeBilibiliVideoUrl,
    normalizeChargingListMode,
    normalizeChargingUpList,
    normalizeComparableTitle,
    normalizeHiddenPageItems,
    normalizeOriginSvgIcon,
    normalizePaidChargingUpList,
    normalizeTextRulesViewMode,
    parseDurationSeconds,
    parseManualChargingEntry,
    shouldHideChargingForUploader,
    testSampleAgainstGroup,
    toggleUploaderInChargingList,
    truncateHiddenLabel,
    validateRegexPattern,
} from "../src/content/cleanerCore.ts";
import { extractDynamicItemMeta } from "../src/document/dynamicAuthors.ts";
import {
    buildChargeRecordUrl,
    formatExpiryDateIso,
    getRemainingExpiryParts,
    mergePaidChargingPages,
    normalizeEpochMs,
    normalizePaidChargingList,
    parseBilibiliChargeRecordPage,
    partitionPaidChargingEntries,
    shouldAutoSyncPaidCharging,
} from "../src/utils/paidChargingCore.ts";
import {
    avToBvPure,
    extractVideoTargetFromUrl,
    parseVideoResolutionCriteria,
    resolveInitialStateChannelId,
    resolveInitialStateDescription,
    resolveInitialStateVideoId,
    resolveManifestVideoId,
} from "../src/utils/videoTargetCore.ts";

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
    assert.throws(() => assertNever("unexpected"), /Unexpected value: unexpected/);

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

test("evaluateStatusCard hides charge-only statuses per UP in Blocklist/Allowlist modes and handles reposts", () => {
    const compiled = compileAllCleanerPatterns({
        cleanerCustomStatusPatterns: ["BlockedKeyword"],
    });
    const list = [{ id: "10001", name: "CreatorAlpha" }];
    const blockCfg = {
        cleanerHideChargingVideos: true,
        cleanerChargingListMode: "blocklist",
        cleanerChargingUpList: list,
        cleanerFilterStatuses: false,
    };
    const allowCfg = {
        ...blockCfg,
        cleanerChargingListMode: "allowlist",
    };

    // Blocklist: hides blocked UP's charge-only status even when text status filter is OFF
    const blockedCharging = evaluateStatusCard(
        { text: "Exclusive Q&A post", upId: "10001", upName: "CreatorAlpha", isCharging: true },
        compiled,
        blockCfg
    );
    assert.equal(blockedCharging.shouldRemove, true);
    assert.equal(blockedCharging.reason, "charging");

    // Blocklist: keeps blocked UP's normal (non-charging) status
    const blockedNormal = evaluateStatusCard(
        { text: "Normal daily update", upId: "10001", upName: "CreatorAlpha", isCharging: false },
        compiled,
        blockCfg
    );
    assert.equal(blockedNormal.shouldRemove, false);

    // Blocklist: keeps unlisted UP's charge-only status
    const unlistedCharging = evaluateStatusCard(
        { text: "Other UP exclusive post", upId: "20002", upName: "CreatorBeta", isCharging: true },
        compiled,
        blockCfg
    );
    assert.equal(unlistedCharging.shouldRemove, false);

    // Allowlist: keeps listed UP's charge-only status, hides unlisted UP's charge-only status
    assert.equal(
        evaluateStatusCard(
            { text: "Exclusive Q&A post", upId: "10001", upName: "CreatorAlpha", isCharging: true },
            compiled,
            allowCfg
        ).shouldRemove,
        false
    );
    const allowHidden = evaluateStatusCard(
        { text: "Other UP exclusive post", upId: "20002", upName: "CreatorBeta", isCharging: true },
        compiled,
        allowCfg
    );
    assert.equal(allowHidden.shouldRemove, true);
    assert.equal(allowHidden.reason, "charging");

    // Repost in Blocklist: hides if either original author OR reposter is blocked
    assert.equal(
        evaluateStatusCard(
            {
                text: "Reposting exclusive",
                upId: "20002",
                upName: "CreatorBeta",
                origUpId: "10001",
                origUpName: "CreatorAlpha",
                isRepost: true,
                isCharging: true,
            },
            compiled,
            blockCfg
        ).shouldRemove,
        true
    );
    assert.equal(
        evaluateStatusCard(
            {
                text: "Blocked UP reposts other exclusive",
                upId: "10001",
                upName: "CreatorAlpha",
                origUpId: "20002",
                origUpName: "CreatorBeta",
                isRepost: true,
                isCharging: true,
            },
            compiled,
            blockCfg
        ).shouldRemove,
        true
    );
    assert.equal(
        evaluateStatusCard(
            {
                text: "Unlisted repost of unlisted exclusive",
                upId: "30003",
                upName: "CreatorGamma",
                origUpId: "20002",
                origUpName: "CreatorBeta",
                isRepost: true,
                isCharging: true,
            },
            compiled,
            blockCfg
        ).shouldRemove,
        false
    );

    // Repost in Allowlist: allows only when original paywall author is in allowlist
    assert.equal(
        evaluateStatusCard(
            {
                text: "Other UP reposts allowed UP exclusive",
                upId: "20002",
                upName: "CreatorBeta",
                origUpId: "10001",
                origUpName: "CreatorAlpha",
                isRepost: true,
                isCharging: true,
            },
            compiled,
            allowCfg
        ).shouldRemove,
        false
    );
    assert.equal(
        evaluateStatusCard(
            {
                text: "Allowed UP reposts unlisted UP exclusive",
                upId: "10001",
                upName: "CreatorAlpha",
                origUpId: "20002",
                origUpName: "CreatorBeta",
                isRepost: true,
                isCharging: true,
            },
            compiled,
            allowCfg
        ).shouldRemove,
        true
    );
    // Repost with missing orig author falls back to outer author
    assert.equal(
        evaluateStatusCard(
            {
                text: "Allowed UP repost without orig metadata",
                upId: "10001",
                upName: "CreatorAlpha",
                isRepost: true,
                isCharging: true,
            },
            compiled,
            allowCfg
        ).shouldRemove,
        false
    );

    // Feature toggle OFF disables charging hiding while preserving text status filtering
    assert.equal(
        evaluateStatusCard(
            { text: "Exclusive Q&A post", upId: "10001", upName: "CreatorAlpha", isCharging: true },
            compiled,
            { ...blockCfg, cleanerHideChargingVideos: false, cleanerFilterStatuses: true }
        ).shouldRemove,
        false
    );
    const textHit = evaluateStatusCard(
        { text: "Post containing BlockedKeyword", upId: "20002", upName: "CreatorBeta", isCharging: false },
        compiled,
        { ...blockCfg, cleanerHideChargingVideos: false, cleanerFilterStatuses: true }
    );
    assert.equal(textHit.shouldRemove, true);
    assert.equal(textHit.reason, "status");
});

test("extractDynamicItemMeta parses Vue 2/3 authors, repost authors, dynamic links, and all charge-only dynamic types", () => {
    // No Vue instance on plain element
    assert.deepEqual(extractDynamicItemMeta({}), {
        hasVueData: false,
        authorId: null,
        authorIsNormal: false,
        origAuthorId: null,
        origAuthorIsNormal: false,
        isCharging: false,
        dynamicId: null,
        dynamicUrl: null,
    });

    // Vue 2 MAJOR_TYPE_UPOWER_COMMON with id_str
    const upowerCommon = extractDynamicItemMeta({
        __vue__: {
            author: { mid: 10001, type: "AUTHOR_TYPE_NORMAL" },
            data: {
                id_str: "990011223344556677",
                modules: {
                    module_author: { mid: 10001, type: "AUTHOR_TYPE_NORMAL" },
                    module_dynamic: { major: { type: "MAJOR_TYPE_UPOWER_COMMON", upower_common: {} } },
                },
            },
        },
    });
    assert.equal(upowerCommon.hasVueData, true);
    assert.equal(upowerCommon.authorId, "10001");
    assert.equal(upowerCommon.authorIsNormal, true);
    assert.equal(upowerCommon.isCharging, true);
    assert.equal(upowerCommon.dynamicId, "990011223344556677");
    assert.equal(upowerCommon.dynamicUrl, null);

    // Vue 2 opus jump_url extracts canonical /opus/ URL and dynamic ID
    const opusPost = extractDynamicItemMeta({
        __vue__: {
            data: {
                modules: {
                    module_author: { mid: 10005, type: "AUTHOR_TYPE_NORMAL" },
                    module_dynamic: {
                        major: {
                            type: "MAJOR_TYPE_OPUS",
                            opus: { jump_url: "//www.bilibili.com/opus/991122334455667788?spm_id_from=333" },
                        },
                    },
                },
            },
        },
    });
    assert.equal(opusPost.dynamicId, "991122334455667788");
    assert.equal(opusPost.dynamicUrl, "https://www.bilibili.com/opus/991122334455667788");

    // Vue 2 MAJOR_TYPE_BLOCKED (blocked_type === 3)
    const blockedCharge = extractDynamicItemMeta({
        __vue__: {
            data: {
                modules: {
                    module_author: { mid: "10002", type: "AUTHOR_TYPE_NORMAL" },
                    module_dynamic: { major: { type: "MAJOR_TYPE_BLOCKED", blocked: { blocked_type: 3 } } },
                },
            },
        },
    });
    assert.equal(blockedCharge.authorId, "10002");
    assert.equal(blockedCharge.isCharging, true);

    // Vue 2 non-charging blocked_type without charging hint/url is NOT treated as charging
    const nonChargeBlocked = extractDynamicItemMeta({
        __vue__: {
            data: {
                modules: {
                    module_author: { mid: 10002, type: "AUTHOR_TYPE_NORMAL" },
                    module_dynamic: {
                        major: {
                            type: "MAJOR_TYPE_BLOCKED",
                            blocked: { blocked_type: 99, hint_message: "Region restricted", jump_url: "/help" },
                        },
                    },
                },
            },
        },
    });
    assert.equal(nonChargeBlocked.isCharging, false);

    // Vue 2 ADDITIONAL_TYPE_UPOWER_LOTTERY
    const upowerLottery = extractDynamicItemMeta({
        __vue__: {
            data: {
                modules: {
                    module_author: { mid: 10003, type: "AUTHOR_TYPE_NORMAL" },
                    module_dynamic: { additional: { type: "ADDITIONAL_TYPE_UPOWER_LOTTERY", upower_lottery: {} } },
                },
            },
        },
    });
    assert.equal(upowerLottery.isCharging, true);

    // Vue 2 archive badge: charge-only vs normal dynamic video badge
    const chargingVideo = extractDynamicItemMeta({
        __vue__: {
            data: {
                modules: {
                    module_author: { mid: 10004, type: "AUTHOR_TYPE_NORMAL" },
                    module_dynamic: {
                        major: {
                            type: "MAJOR_TYPE_ARCHIVE",
                            archive: { badge: { text: "\u5145\u7535\u4e13\u5c5e" } },
                        },
                    },
                },
            },
        },
    });
    assert.equal(chargingVideo.isCharging, true);

    const normalDynVideo = extractDynamicItemMeta({
        __vue__: {
            data: {
                modules: {
                    module_author: { mid: 10004, type: "AUTHOR_TYPE_NORMAL" },
                    module_dynamic: {
                        major: {
                            type: "MAJOR_TYPE_ARCHIVE",
                            archive: { badge: { text: "\u52a8\u6001\u89c6\u9891" } },
                        },
                    },
                },
            },
        },
    });
    assert.equal(normalDynVideo.isCharging, false);

    // Vue 3 unlocked is_only_fans + repost orig author
    const vue3Repost = extractDynamicItemMeta({
        __vueParentComponent: {
            props: {
                data: {
                    modules: {
                        module_author: { mid: 20001, type: "AUTHOR_TYPE_NORMAL" },
                        module_dynamic: {},
                    },
                    orig: {
                        basic: { is_only_fans: true },
                        modules: {
                            module_author: { mid: 30001, type: "AUTHOR_TYPE_NORMAL" },
                            module_dynamic: {},
                        },
                    },
                },
            },
        },
    });
    assert.equal(vue3Repost.hasVueData, true);
    assert.equal(vue3Repost.authorId, "20001");
    assert.equal(vue3Repost.origAuthorId, "30001");
    assert.equal(vue3Repost.origAuthorIsNormal, true);
    assert.equal(vue3Repost.isCharging, true);

    // Non-normal PGC author sets authorIsNormal = false while retaining authorId
    const pgcAuthor = extractDynamicItemMeta({
        __vue__: {
            data: {
                modules: {
                    module_author: { mid: 40001, type: "AUTHOR_TYPE_PGC" },
                    module_dynamic: { major: { common: { jump_url: "https://www.bilibili.com/upower/40001" } } },
                },
            },
        },
    });
    assert.equal(pgcAuthor.authorId, "40001");
    assert.equal(pgcAuthor.authorIsNormal, false);
    assert.equal(pgcAuthor.isCharging, true);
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
        detectAutoShimLocale,
        isValidLanguagePreference,
        normalizeLanguagePreference,
        getEffectiveLanguageTag,
        formatLocaleMessage,
    } = await import("../src/utils/i18n.ts");
    assert.equal(isValidLanguagePreference("auto"), true);
    assert.equal(isValidLanguagePreference("en"), true);
    assert.equal(isValidLanguagePreference("zh_TW"), true);
    assert.equal(isValidLanguagePreference("zh_HK"), true);
    assert.equal(isValidLanguagePreference("ja"), true);
    assert.equal(isValidLanguagePreference("zh_CN"), false);
    assert.equal(normalizeLanguagePreference("invalid"), "auto");
    assert.equal(getEffectiveLanguageTag("en"), "en");
    assert.equal(getEffectiveLanguageTag("zh_TW"), "zh-TW");
    assert.equal(getEffectiveLanguageTag("zh_HK"), "zh-HK");
    assert.equal(getEffectiveLanguageTag("ja"), "ja");
    assert.equal(detectAutoShimLocale("zh-HK"), "zh_HK");
    assert.equal(detectAutoShimLocale("zh_HK"), "zh_HK");
    assert.equal(detectAutoShimLocale("zh-MO"), "zh_HK");
    assert.equal(detectAutoShimLocale("zh-TW"), null);
    assert.equal(detectAutoShimLocale("ja"), null);
    assert.equal(detectAutoShimLocale("en-US"), null);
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

test("badge helpers format counts, cap 999+, format titles, and update MV3/MV2 action APIs", async () => {
    const {
        HIDDEN_COUNT_BADGE_BG,
        HIDDEN_COUNT_BADGE_TEXT,
        applyTabHiddenCountBadge,
        formatHiddenCountBadge,
        formatHiddenCountTitle,
        normalizeHiddenCount,
    } = await import("../src/utils/badge.ts");

    assert.equal(normalizeHiddenCount(0), 0);
    assert.equal(normalizeHiddenCount(-5), 0);
    assert.equal(normalizeHiddenCount(Number.NaN), 0);
    assert.equal(normalizeHiddenCount("12"), 0);
    assert.equal(normalizeHiddenCount(12.9), 12);

    assert.equal(formatHiddenCountBadge(0), "");
    assert.equal(formatHiddenCountBadge(-1), "");
    assert.equal(formatHiddenCountBadge(1), "1");
    assert.equal(formatHiddenCountBadge(42), "42");
    assert.equal(formatHiddenCountBadge(999), "999");
    assert.equal(formatHiddenCountBadge(1000), "999+");
    assert.equal(formatHiddenCountBadge(15000), "999+");

    assert.equal(formatHiddenCountTitle("Bili-Cleaner", 0), "Bili-Cleaner");
    assert.equal(formatHiddenCountTitle("Bili-Cleaner", 5), "Bili-Cleaner (5)");
    assert.equal(
        formatHiddenCountTitle("Bili-Cleaner", 5, "Bili-Cleaner — 5 items hidden on this page"),
        "Bili-Cleaner — 5 items hidden on this page"
    );

    const prevChrome = globalThis.chrome;
    try {
        const calls = [];
        globalThis.chrome = {
            runtime: {
                lastError: undefined,
                getManifest: () => ({ manifest_version: 3, name: "Bili-Cleaner", action: { default_title: "Bili-Cleaner" } }),
            },
            i18n: {
                getMessage: (key, subs) =>
                    key === "bcBadgeTooltipOne"
                        ? `${subs[0]} — 1 item hidden on this page`
                        : `${subs[0]} — ${subs[1]} items hidden on this page`,
            },
            action: {
                setBadgeText: (details, cb) => {
                    calls.push(["text", details]);
                    cb?.();
                },
                setBadgeBackgroundColor: (details, cb) => {
                    calls.push(["bg", details]);
                    cb?.();
                },
                setBadgeTextColor: (details, cb) => {
                    calls.push(["fg", details]);
                    cb?.();
                },
                setTitle: (details, cb) => {
                    calls.push(["title", details]);
                    cb?.();
                },
            },
        };

        applyTabHiddenCountBadge(7, 1);
        assert.deepEqual(calls, [
            ["text", { tabId: 7, text: "1" }],
            ["bg", { tabId: 7, color: HIDDEN_COUNT_BADGE_BG }],
            ["fg", { tabId: 7, color: HIDDEN_COUNT_BADGE_TEXT }],
            ["title", { tabId: 7, title: "Bili-Cleaner — 1 item hidden on this page" }],
        ]);

        calls.length = 0;
        applyTabHiddenCountBadge(7, 1200);
        assert.deepEqual(calls[0], ["text", { tabId: 7, text: "999+" }]);
        assert.deepEqual(calls[3], ["title", { tabId: 7, title: "Bili-Cleaner — 1200 items hidden on this page" }]);

        calls.length = 0;
        applyTabHiddenCountBadge(7, 0);
        assert.deepEqual(calls, [
            ["text", { tabId: 7, text: "" }],
            ["title", { tabId: 7, title: "Bili-Cleaner" }],
        ]);

        // MV2 Firefox browserAction fallback (no chrome.action)
        const mv2Calls = [];
        globalThis.chrome = {
            runtime: {
                lastError: undefined,
                getManifest: () => ({
                    manifest_version: 2,
                    name: "Bili-Cleaner",
                    browser_action: { default_title: "Bili-Cleaner" },
                }),
            },
            i18n: { getMessage: () => "" },
            browserAction: {
                setBadgeText: (details, cb) => {
                    mv2Calls.push(["text", details]);
                    cb?.();
                },
                setBadgeBackgroundColor: (details, cb) => {
                    mv2Calls.push(["bg", details]);
                    cb?.();
                },
                setTitle: (details, cb) => {
                    mv2Calls.push(["title", details]);
                    cb?.();
                },
            },
        };

        applyTabHiddenCountBadge(9, 4);
        assert.deepEqual(mv2Calls, [
            ["text", { tabId: 9, text: "4" }],
            ["bg", { tabId: 9, color: HIDDEN_COUNT_BADGE_BG }],
            ["title", { tabId: 9, title: "Bili-Cleaner (4)" }],
        ]);
    } finally {
        if (prevChrome === undefined) {
            delete globalThis.chrome;
        } else {
            globalThis.chrome = prevChrome;
        }
    }
});

test("truncateHiddenLabel collapses whitespace and truncates long labels cleanly", () => {
    assert.equal(truncateHiddenLabel(null), "");
    assert.equal(truncateHiddenLabel("   \n\t  "), "");
    assert.equal(truncateHiddenLabel("Short   title\nwith\tspaces", 40), "Short title with spaces");
    assert.equal(truncateHiddenLabel("123456789012345", 10), "123456789\u2026");
    assert.equal(truncateHiddenLabel("abcdefghijkl", 3), "abcdefg\u2026");
});

test("isHiddenItemKind and isHiddenItemReason validate known values and reject invalid input", () => {
    assert.equal(isHiddenItemKind("ui"), true);
    assert.equal(isHiddenItemKind("video"), true);
    assert.equal(isHiddenItemKind("status"), true);
    assert.equal(isHiddenItemKind("comment"), true);
    assert.equal(isHiddenItemKind("selector"), true);
    assert.equal(isHiddenItemKind("sponsor"), true);
    assert.equal(isHiddenItemKind("unknown"), false);
    assert.equal(isHiddenItemKind(null), false);

    assert.equal(isHiddenItemReason("ui-nav-app"), true);
    assert.equal(isHiddenItemReason("ui-search-trending"), true);
    assert.equal(isHiddenItemReason("content-charging"), true);
    assert.equal(isHiddenItemReason("content-duration"), true);
    assert.equal(isHiddenItemReason("sponsor-dynamic"), true);
    assert.equal(isHiddenItemReason("sponsor-comment"), true);
    assert.equal(isHiddenItemReason("invalid-reason"), false);
    assert.equal(isHiddenItemReason(123), false);
});

test("normalizeHiddenPageItems filters malformed entries and preserves structured rule metadata", () => {
    assert.deepEqual(normalizeHiddenPageItems(null), []);
    assert.deepEqual(normalizeHiddenPageItems("not-an-array"), []);

    const normalized = normalizeHiddenPageItems([
        null,
        { kind: "invalid", reason: "ui-nav-app", label: "x" },
        { kind: "ui", reason: "bad-reason", label: "x" },
        {
            id: "  item-1  ",
            kind: "video",
            reason: "content-charging",
            label: "  Sample   Exclusive Video  ",
            detail: "  CreatorAlpha  ",
            chargingMode: "blocklist",
            creatorName: "CreatorAlpha",
            creatorId: "10001",
        },
        {
            id: "item-2",
            kind: "video",
            reason: "content-title",
            label: "Demo Clickbait Video",
            ruleSource: "common",
            matchField: "title",
            rulePattern: "Clickbait|Promo",
        },
        {
            kind: "ui",
            reason: "ui-search-trending",
            label: "   ",
            detail: "",
            ruleSource: "bad-source",
            matchField: "bad-field",
        },
    ]);

    assert.deepEqual(normalized, [
        {
            id: "item-1",
            kind: "video",
            reason: "content-charging",
            label: "Sample Exclusive Video",
            detail: "CreatorAlpha",
            chargingMode: "blocklist",
            creatorName: "CreatorAlpha",
            creatorId: "10001",
        },
        {
            id: "item-2",
            kind: "video",
            reason: "content-title",
            label: "Demo Clickbait Video",
            ruleSource: "common",
            matchField: "title",
            rulePattern: "Clickbait|Promo",
        },
        {
            id: "ui-ui-search-trending-5",
            kind: "ui",
            reason: "ui-search-trending",
            label: "",
        },
    ]);
});

test("evaluateVideoCard and evaluateStatusCard report ruleSource, matchField, chargingMode, and duration details", () => {
    const compiled = compileAllCleanerPatterns({
        cleanerCustomCommonPatterns: ["GlobalSpam"],
        cleanerCustomVideoPatterns: ["TitleOnly"],
        cleanerCustomStatusPatterns: ["StatusOnly"],
    });

    const commonTitleHit = evaluateVideoCard(
        { title: "Contains GlobalSpam here", durationStr: "05:00" },
        compiled,
        { cleanerFilterVideoTitles: true }
    );
    assert.equal(commonTitleHit.shouldRemove, true);
    assert.equal(commonTitleHit.ruleSource, "common");
    assert.equal(commonTitleHit.matchField, "title");
    assert.equal(commonTitleHit.detail, "GlobalSpam");

    const customTagHit = evaluateVideoCard(
        { title: "Clean title", tagsText: "TitleOnly badge", durationStr: "05:00" },
        compiled,
        { cleanerFilterVideoTitles: true }
    );
    assert.equal(customTagHit.shouldRemove, true);
    assert.equal(customTagHit.ruleSource, "custom");
    assert.equal(customTagHit.matchField, "tag");
    assert.equal(customTagHit.detail, "TitleOnly");

    const shortHit = evaluateVideoCard(
        { title: "Clip", durationStr: "0:12" },
        compiled,
        { cleanerFilterShortVideos: true, cleanerMinVideoDuration: 30 }
    );
    assert.equal(shortHit.shouldRemove, true);
    assert.equal(shortHit.durationSeconds, 12);
    assert.equal(shortHit.minDurationSeconds, 30);

    const statusHit = evaluateStatusCard(
        { text: "A StatusOnly dynamic post" },
        compiled,
        { cleanerFilterStatuses: true }
    );
    assert.equal(statusHit.shouldRemove, true);
    assert.equal(statusHit.ruleSource, "custom");
    assert.equal(statusHit.matchField, "status");
    assert.equal(statusHit.detail, "StatusOnly");
});

test("getHiddenItemCleanerGroup and groupHiddenPageItems split items into UI, Content, Creator, and Video Fragments Cleaner buckets", () => {
    assert.deepEqual(HIDDEN_CLEANER_GROUPS, ["ui", "content", "creator", "video"]);

    assert.equal(getHiddenItemCleanerGroup("ui-nav-app"), "ui");
    assert.equal(getHiddenItemCleanerGroup("ui-search-trending"), "ui");
    assert.equal(getHiddenItemCleanerGroup("ui-video-vip-entry"), "ui");
    assert.equal(getHiddenItemCleanerGroup("ui-dynamic-trending"), "ui");

    assert.equal(getHiddenItemCleanerGroup("content-charging"), "creator");
    assert.equal(getHiddenItemCleanerGroup("content-charging-selector"), "creator");
    assert.equal(getHiddenItemCleanerGroup("content-creator-type"), "creator");
    assert.equal(getHiddenItemCleanerGroup("content-duration"), "content");
    assert.equal(getHiddenItemCleanerGroup("content-title"), "content");
    assert.equal(getHiddenItemCleanerGroup("content-uploader"), "content");
    assert.equal(getHiddenItemCleanerGroup("content-status"), "content");
    assert.equal(getHiddenItemCleanerGroup("content-comment"), "content");
    assert.equal(getHiddenItemCleanerGroup("sponsor-dynamic"), "content");
    assert.equal(getHiddenItemCleanerGroup("sponsor-comment"), "content");

    assert.equal(getHiddenItemCleanerGroup("video-segment"), "video");

    assert.equal(isHiddenItemKind("segment"), true);
    assert.equal(isHiddenItemReason("video-segment"), true);
    assert.equal(isHiddenItemReason("content-creator-type"), true);
    assert.equal(isVideoSegmentAction("auto-skip"), true);
    assert.equal(isVideoSegmentAction("manual-skip"), true);
    assert.equal(isVideoSegmentAction("mute"), true);
    assert.equal(isVideoSegmentAction("poi-auto"), true);
    assert.equal(isVideoSegmentAction("poi-manual"), true);
    assert.equal(isVideoSegmentAction("full"), true);
    assert.equal(isVideoSegmentAction("overlay"), true);
    assert.equal(isVideoSegmentAction("invalid"), false);

    assert.equal(formatVideoSegmentTimeRange([55, 120], "auto-skip"), "0:55 \u2013 2:00");
    assert.equal(formatVideoSegmentTimeRange([3665, 3720], "mute"), "1:01:05 \u2013 1:02:00");
    assert.equal(formatVideoSegmentTimeRange([185, 185], "poi-manual"), "3:05");
    assert.equal(formatVideoSegmentTimeRange([185, 185], "poi-auto"), "3:05");
    assert.equal(formatVideoSegmentTimeRange([0, 420], "full"), "");
    assert.equal(formatVideoSegmentTimeRange([], "auto-skip"), "");

    const normalized = normalizeHiddenPageItems([
        { id: "u1", kind: "ui", reason: "ui-nav-app", label: "" },
        { id: "c1", kind: "video", reason: "content-title", label: "Demo", rulePattern: "Clickbait" },
        { id: "c2", kind: "sponsor", reason: "sponsor-dynamic", label: "Sponsored post" },
        { id: "p1", kind: "video", reason: "content-charging", label: "Exclusive video" },
        {
            id: "ct1",
            kind: "video",
            reason: "content-creator-type",
            label: "Marked farm video",
            creatorType: "marketing",
            creatorTypeVotes: 4,
        },
        {
            id: "v1",
            kind: "segment",
            reason: "video-segment",
            label: "0:55 \u2013 2:00",
            segmentCategory: "sponsor",
            segmentAction: "auto-skip",
            segmentTimeRange: "0:55 \u2013 2:00",
        },
        {
            id: "v2",
            kind: "segment",
            reason: "video-segment",
            label: "3:05",
            segmentCategory: "poi_highlight",
            segmentAction: "bad-action",
            segmentTimeRange: "3:05",
        },
    ]);

    assert.equal(normalized.length, 7);
    assert.equal(normalized[4].creatorType, "marketing");
    assert.equal(normalized[4].creatorTypeVotes, 4);
    assert.equal(normalized[5].segmentCategory, "sponsor");
    assert.equal(normalized[5].segmentAction, "auto-skip");
    assert.equal(normalized[5].segmentTimeRange, "0:55 \u2013 2:00");
    assert.equal(normalized[6].segmentAction, undefined);

    const grouped = groupHiddenPageItems(normalized);
    assert.equal(grouped.ui.length, 1);
    assert.equal(grouped.content.length, 2);
    assert.equal(grouped.creator.length, 2);
    assert.equal(grouped.video.length, 2);
    assert.equal(
        grouped.ui.length +
            grouped.content.length +
            grouped.creator.length +
            grouped.video.length,
        normalized.length
    );
    assert.deepEqual(
        grouped.content.map((item) => item.id),
        ["c1", "c2"]
    );
    assert.deepEqual(
        grouped.creator.map((item) => item.id),
        ["p1", "ct1"]
    );
    assert.deepEqual(
        grouped.video.map((item) => item.id),
        ["v1", "v2"]
    );
});

test("normalizeBilibiliVideoUrl, normalizeBilibiliOriginUrl, and normalizeBilibiliImageUrl enforce strict Bilibili allowlists", () => {
    assert.equal(
        normalizeBilibiliVideoUrl("//www.bilibili.com/video/BV1Demo123456/?spm_id_from=333.1007&vd_source=abc"),
        "https://www.bilibili.com/video/BV1Demo123456/"
    );
    assert.equal(
        normalizeBilibiliVideoUrl("https://www.bilibili.com/zh-Hans/video/BV1Demo123456/?p=3&from=search"),
        "https://www.bilibili.com/video/BV1Demo123456/?p=3"
    );
    assert.equal(
        normalizeBilibiliVideoUrl("/video/av123456/?p=1&spm_id_from=1"),
        "https://www.bilibili.com/video/av123456/"
    );
    assert.equal(
        normalizeBilibiliVideoUrl("https://www.bilibili.com/list/watchlater?bvid=BV1Demo123456&p=2"),
        "https://www.bilibili.com/video/BV1Demo123456/?p=2"
    );
    assert.equal(
        normalizeBilibiliVideoUrl("https://www.bilibili.com/bangumi/play/ep12345?from=main"),
        "https://www.bilibili.com/bangumi/play/ep12345"
    );
    assert.equal(normalizeBilibiliVideoUrl("javascript:alert(1)"), undefined);
    assert.equal(normalizeBilibiliVideoUrl("https://evil.example.com/video/BV1Demo123456/"), undefined);

    assert.equal(
        normalizeBilibiliOriginUrl("//app.bilibili.com/?spm_id_from=333.1007"),
        "https://app.bilibili.com/"
    );
    assert.equal(
        normalizeBilibiliOriginUrl("//show.bilibili.com/platform/home.html?msource=pc_web&city=1"),
        "https://show.bilibili.com/platform/home.html?city=1"
    );
    assert.equal(normalizeBilibiliOriginUrl("https://evil.example.com/app"), undefined);
    assert.equal(normalizeBilibiliOriginUrl("javascript:void(0)"), undefined);

    assert.equal(
        normalizeBilibiliImageUrl("//i0.hdslb.com/bfs/activity-plat/static/demo.png"),
        "https://i0.hdslb.com/bfs/activity-plat/static/demo.png"
    );
    assert.equal(normalizeBilibiliImageUrl("data:image/svg+xml,<svg/>"), undefined);
    assert.equal(normalizeBilibiliImageUrl("https://cdn.example.com/icon.png"), undefined);

    assert.equal(buildBilibiliSpaceUrl("123456"), "https://space.bilibili.com/123456");
    assert.equal(buildBilibiliSpaceUrl("not-a-uid"), undefined);
    assert.equal(formatBilibiliOriginHostPath("https://game.bilibili.com/platform/"), "game.bilibili.com/platform");
    assert.equal(formatBilibiliOriginHostPath("https://app.bilibili.com/"), "app.bilibili.com");

    assert.equal(isUiIconReason("ui-nav-app"), true);
    assert.equal(isUiIconReason("ui-video-copyright"), true);
    assert.equal(isUiIconReason("ui-search-trending"), true);
    assert.equal(isUiIconReason("ui-feed-ad"), false);
    assert.equal(isUiIconReason("content-title"), false);
});

test("normalizeHiddenPageItems preserves rich video & UI icon origin fields while stripping unsafe URLs", () => {
    const items = normalizeHiddenPageItems([
        {
            id: "vid-1",
            kind: "video",
            reason: "content-title",
            label: "Demo Filtered Video",
            url: "//www.bilibili.com/video/BV1Demo123456/?spm_id_from=333",
            creatorName: "DemoCreator",
            creatorId: "889900",
            durationText: "8:20",
            viewsText: "12.5K",
            publishText: "3-15",
            ruleSource: "custom",
            matchField: "title",
            rulePattern: "Demo",
        },
        {
            id: "vid-unsafe",
            kind: "video",
            reason: "content-uploader",
            label: "Unsafe Link Video",
            url: "https://app.bilibili.com/",
        },
        {
            id: "ui-icon-1",
            kind: "ui",
            reason: "ui-nav-location",
            label: "Spring Event",
            url: "//www.bilibili.com/blackboard/activity-demo.html?spm_id_from=1",
            originIconUrl: "//i0.hdslb.com/bfs/activity-plat/static/promo.png",
        },
        {
            id: "ui-trend-1",
            kind: "ui",
            reason: "ui-search-trending",
            label: "Trending Search",
            detail: "Topic A \u00b7 Topic B",
            originCount: 10,
            originIconUrl: "https://evil.example.com/bad.png",
        },
    ]);

    assert.equal(items.length, 4);
    assert.equal(items[0].url, "https://www.bilibili.com/video/BV1Demo123456/");
    assert.equal(items[0].creatorName, "DemoCreator");
    assert.equal(items[0].creatorId, "889900");
    assert.equal(items[0].durationText, "8:20");
    assert.equal(items[0].viewsText, "12.5K");
    assert.equal(items[0].publishText, "3-15");

    // Non-video Bilibili URLs must not attach to video items
    assert.equal(items[1].url, undefined);

    assert.equal(items[2].url, "https://www.bilibili.com/blackboard/activity-demo.html");
    assert.equal(items[2].originIconUrl, "https://i0.hdslb.com/bfs/activity-plat/static/promo.png");

    assert.equal(items[3].originCount, 10);
    assert.equal(items[3].originIconUrl, undefined);
});

test("buildBilibiliDynamicUrl and normalizeBilibiliStatusUrl strictly normalize status detail links", () => {
    assert.equal(buildBilibiliDynamicUrl("990011223344556677"), "https://t.bilibili.com/990011223344556677");
    assert.equal(buildBilibiliDynamicUrl("123"), undefined);
    assert.equal(buildBilibiliDynamicUrl("abc12345"), undefined);

    assert.equal(
        normalizeBilibiliStatusUrl("//www.bilibili.com/opus/991122334455667788?spm_id_from=333.1365"),
        "https://www.bilibili.com/opus/991122334455667788"
    );
    assert.equal(
        normalizeBilibiliStatusUrl("https://www.bilibili.com/zh-Hans/opus/991122334455667788/"),
        "https://www.bilibili.com/opus/991122334455667788"
    );
    assert.equal(
        normalizeBilibiliStatusUrl("https://t.bilibili.com/990011223344556677?tab=2"),
        "https://t.bilibili.com/990011223344556677"
    );
    assert.equal(
        normalizeBilibiliStatusUrl("https://m.bilibili.com/dynamic/990011223344556677?share_source=copy"),
        "https://t.bilibili.com/990011223344556677"
    );
    assert.equal(normalizeBilibiliStatusUrl("https://www.bilibili.com/video/BV1Demo123456/"), undefined);
    assert.equal(normalizeBilibiliStatusUrl("https://evil.example.com/opus/991122334455667788"), undefined);
    assert.equal(normalizeBilibiliStatusUrl("javascript:alert(1)"), undefined);
});

test("normalizeOriginSvgIcon validates SVG geometry, adapts monochrome paint, and rejects unsafe inputs", () => {
    const monochrome = normalizeOriginSvgIcon({
        viewBox: "0 0 16 16",
        shapes: [
            { tag: "path", d: "M2 2h12v12H2z", fill: "#18191C" },
            { tag: "circle", cx: "8", cy: "8", r: "3", stroke: "rgb(255, 255, 255)", strokeWidth: "1.5", fill: "none" },
            { tag: "rect", x: "1", y: "1", width: "4", height: "4" },
        ],
    });
    assert.deepEqual(monochrome, {
        viewBox: "0 0 16 16",
        shapes: [
            { tag: "path", d: "M2 2h12v12H2z", fill: "currentColor" },
            { tag: "circle", cx: "8", cy: "8", r: "3", fill: "none", stroke: "currentColor", strokeWidth: "1.5" },
            { tag: "rect", x: "1", y: "1", width: "4", height: "4", fill: "currentColor" },
        ],
    });

    const chromatic = normalizeOriginSvgIcon({
        viewBox: "0 0 24 24",
        shapes: [{ tag: "path", d: "M4 12L20 12", stroke: "#00AEEC", strokeWidth: "2", strokeLinecap: "round" }],
    });
    assert.equal(chromatic?.shapes[0].stroke, "#00aeec");
    assert.equal(chromatic?.shapes[0].strokeLinecap, "round");

    // Rejects invalid tags, unsafe path syntax, missing required geometry, and malformed viewBox
    assert.equal(
        normalizeOriginSvgIcon({
            viewBox: "0 0 16 16",
            shapes: [
                { tag: "script", d: "alert(1)" },
                { tag: "path", d: "M0 0; javascript:alert(1)" },
                { tag: "circle", cx: "8", cy: "8" },
                { tag: "rect", x: "0", y: "0", width: "4" },
            ],
        }),
        undefined
    );
    assert.equal(
        normalizeOriginSvgIcon({
            viewBox: "0 0 16 calc(100%)",
            shapes: [{ tag: "path", d: "M0 0h10" }],
        }),
        undefined
    );
});

test("isCompactUiIconReason distinguishes compact icon tiles from wide panels and content cards", () => {
    assert.equal(isCompactUiIconReason("ui-nav-app"), true);
    assert.equal(isCompactUiIconReason("ui-nav-game"), true);
    assert.equal(isCompactUiIconReason("ui-nav-location"), true);
    assert.equal(isCompactUiIconReason("ui-video-copyright"), true);
    assert.equal(isCompactUiIconReason("ui-video-vip-entry"), true);

    assert.equal(isCompactUiIconReason("ui-search-placeholder"), false);
    assert.equal(isCompactUiIconReason("ui-search-trending"), false);
    assert.equal(isCompactUiIconReason("ui-video-resource-list"), false);
    assert.equal(isCompactUiIconReason("ui-dynamic-trending"), false);
    assert.equal(isCompactUiIconReason("ui-feed-ad"), false);
    assert.equal(isCompactUiIconReason("content-status"), false);
    assert.equal(isCompactUiIconReason("video-segment"), false);
});

test("normalizeHiddenPageItems preserves status detail URLs, originSvg, and originBadge cleanly", () => {
    const items = normalizeHiddenPageItems([
        {
            id: "st-opus",
            kind: "status",
            reason: "content-charging",
            label: "Exclusive Q&A",
            url: "//www.bilibili.com/opus/991122334455667788?spm_id_from=333",
            creatorName: "CreatorAlpha",
            creatorId: "10001",
        },
        {
            id: "st-dyn",
            kind: "sponsor",
            reason: "sponsor-dynamic",
            label: "Promo post",
            url: "https://t.bilibili.com/990011223344556677",
        },
        {
            id: "st-bad-url",
            kind: "status",
            reason: "content-status",
            label: "Non-status URL stripped",
            url: "https://app.bilibili.com/",
        },
        {
            id: "ui-svg",
            kind: "ui",
            reason: "ui-nav-app",
            label: "Download App",
            url: "//app.bilibili.com/",
            originBadge: "NEW",
            originSvg: {
                viewBox: "0 0 16 16",
                shapes: [{ tag: "path", d: "M3 2h10v12H3z", fill: "#18191C" }],
            },
        },
    ]);

    assert.equal(items.length, 4);
    assert.equal(items[0].url, "https://www.bilibili.com/opus/991122334455667788");
    assert.equal(items[1].url, "https://t.bilibili.com/990011223344556677");
    assert.equal(items[2].url, undefined);
    assert.equal(items[3].originBadge, "NEW");
    assert.deepEqual(items[3].originSvg, {
        viewBox: "0 0 16 16",
        shapes: [{ tag: "path", d: "M3 2h10v12H3z", fill: "currentColor" }],
    });
});

test("movePatternBetweenGroups moves rules across types, deduplicates targets, and guards invalid moves", () => {
    const commentRules = ["clickbait", "spam|promo", "noise"];
    const commonRules = ["shared"];

    const moved = movePatternBetweenGroups("comment", "common", commentRules, commonRules, "spam|promo");
    assert.equal(moved.moved, true);
    assert.equal(moved.alreadyInTarget, false);
    assert.deepEqual(moved.sourceList, ["clickbait", "noise"]);
    assert.deepEqual(moved.targetList, ["shared", "spam|promo"]);
    // Input arrays must remain unmutated
    assert.deepEqual(commentRules, ["clickbait", "spam|promo", "noise"]);
    assert.deepEqual(commonRules, ["shared"]);

    // Moving a rule that already exists in target deduplicates without duplicating target entry
    const deduped = movePatternBetweenGroups("video", "common", ["shared", "titleOnly"], ["shared"], "shared");
    assert.equal(deduped.moved, true);
    assert.equal(deduped.alreadyInTarget, true);
    assert.deepEqual(deduped.sourceList, ["titleOnly"]);
    assert.deepEqual(deduped.targetList, ["shared"]);

    // Legacy whitespace-padded source rule is trimmed when inserted into target and matched against trimmed target
    const trimmedMove = movePatternBetweenGroups("status", "up", ["  CreatorX  ", "keep"], ["CreatorY"], "  CreatorX  ");
    assert.equal(trimmedMove.moved, true);
    assert.equal(trimmedMove.alreadyInTarget, false);
    assert.deepEqual(trimmedMove.sourceList, ["keep"]);
    assert.deepEqual(trimmedMove.targetList, ["CreatorY", "CreatorX"]);

    const trimmedDup = movePatternBetweenGroups("status", "up", ["  CreatorX  "], ["CreatorX"], "  CreatorX  ");
    assert.equal(trimmedDup.moved, true);
    assert.equal(trimmedDup.alreadyInTarget, true);
    assert.deepEqual(trimmedDup.sourceList, []);
    assert.deepEqual(trimmedDup.targetList, ["CreatorX"]);

    // Same-group, missing-pattern, and empty/whitespace patterns are strict no-ops
    const sameGroup = movePatternBetweenGroups("comment", "comment", ["clickbait"], ["clickbait"], "clickbait");
    assert.equal(sameGroup.moved, false);
    assert.deepEqual(sameGroup.sourceList, ["clickbait"]);

    const missing = movePatternBetweenGroups("comment", "video", ["clickbait"], [], "absent");
    assert.equal(missing.moved, false);
    assert.deepEqual(missing.sourceList, ["clickbait"]);
    assert.deepEqual(missing.targetList, []);

    const emptyPat = movePatternBetweenGroups("comment", "video", ["   ", "keep"], [], "   ");
    assert.equal(emptyPat.moved, false);
    assert.deepEqual(emptyPat.sourceList, ["   ", "keep"]);

    // Moving a rule from video to up updates compiled matching scope as expected
    const afterMove = movePatternBetweenGroups("video", "up", ["ChannelBad"], [], "ChannelBad");
    const compiled = compileAllCleanerPatterns({
        cleanerCustomVideoPatterns: afterMove.sourceList,
        cleanerCustomUpPatterns: afterMove.targetList,
    });
    assert.equal(findMatchingPattern("ChannelBad review", compiled.video), null);
    assert.notEqual(findMatchingPattern("ChannelBad", compiled.up), null);
});

test("paid UP override supersedes both blocklist and allowlist until expiresAt and respects disable toggle", () => {
    const compiled = compileAllCleanerPatterns({});
    const nowMs = Date.UTC(2026, 11, 22, 12, 0, 0);
    const activeExpiry = nowMs + 7 * 24 * 60 * 60 * 1000;
    const expiredExpiry = nowMs - 1000;

    const paidList = normalizePaidChargingUpList([
        { id: "10001", name: "PaidBlockedUP", expiresAt: activeExpiry, tierName: "Tier 1", autoRenew: true },
        { id: "20002", name: "PaidUnlistedUP", expiresAt: activeExpiry },
        { id: "30003", name: "ExpiredPaidUP", expiresAt: expiredExpiry },
        // Duplicate with earlier timestamp should not overwrite newer expiry
        { id: "10001", name: "PaidBlockedUP", expiresAt: nowMs + 1000 },
    ]);

    assert.equal(paidList.length, 3);
    assert.equal(findActivePaidChargingEntry({ id: "10001", name: "PaidBlockedUP" }, paidList, nowMs)?.expiresAt, activeExpiry);
    assert.equal(findActivePaidChargingEntry({ id: "30003", name: "ExpiredPaidUP" }, paidList, nowMs), null);
    // Exact boundary (expiresAt === nowMs) must be treated as expired
    assert.equal(findActivePaidChargingEntry({ id: "10001", name: "PaidBlockedUP" }, paidList, activeExpiry), null);
    assert.equal(getNextPaidChargingExpiryMs(paidList, nowMs), activeExpiry);
    assert.equal(getNextPaidChargingExpiryMs(paidList, activeExpiry), null);

    // Blocklist mode: UP 10001 and 30003 are manually blocked
    const blockCfg = {
        cleanerHideChargingVideos: true,
        cleanerChargingListMode: "blocklist",
        cleanerChargingUpList: [
            { id: "10001", name: "PaidBlockedUP" },
            { id: "30003", name: "ExpiredPaidUP" },
        ],
        cleanerChargingPaidAutoAllow: true,
        cleanerChargingPaidUpList: paidList,
    };

    // Active paid UP OVERWRITES Blocklist (not hidden)
    assert.equal(shouldHideChargingForUploader({ id: "10001", name: "PaidBlockedUP" }, blockCfg, nowMs), false);
    assert.equal(
        evaluateVideoCard(
            { durationStr: "12:00", title: "Paid Exclusive", upId: "10001", upName: "PaidBlockedUP", isCharging: true },
            compiled,
            blockCfg,
            nowMs
        ).shouldRemove,
        false
    );
    assert.equal(
        evaluateStatusCard(
            { text: "Exclusive post", upId: "10001", upName: "PaidBlockedUP", isCharging: true },
            compiled,
            blockCfg,
            nowMs
        ).shouldRemove,
        false
    );

    // Once expiresAt is reached, UP 10001 falls back to Blocklist and IS hidden
    assert.equal(shouldHideChargingForUploader({ id: "10001", name: "PaidBlockedUP" }, blockCfg, activeExpiry), true);
    assert.equal(shouldHideChargingForUploader({ id: "30003", name: "ExpiredPaidUP" }, blockCfg, nowMs), true);

    // Disabling paid list restores strict Blocklist even before expiresAt
    const blockPaidDisabled = { ...blockCfg, cleanerChargingPaidAutoAllow: false };
    assert.equal(shouldHideChargingForUploader({ id: "10001", name: "PaidBlockedUP" }, blockPaidDisabled, nowMs), true);

    // Allowlist mode: empty manual allowlist (all UPs hidden by default)
    const allowCfg = {
        cleanerHideChargingVideos: true,
        cleanerChargingListMode: "allowlist",
        cleanerChargingUpList: [],
        cleanerChargingPaidAutoAllow: true,
        cleanerChargingPaidUpList: paidList,
    };

    // Active paid UP OVERWRITES Allowlist (allowed even when not in manual allowlist)
    assert.equal(shouldHideChargingForUploader({ id: "20002", name: "PaidUnlistedUP" }, allowCfg, nowMs), false);
    assert.equal(
        evaluateVideoCard(
            { durationStr: "08:00", title: "Member Video", upId: "20002", upName: "PaidUnlistedUP", isCharging: true },
            compiled,
            allowCfg,
            nowMs
        ).shouldRemove,
        false
    );
    // Expired or unpaid UPs are hidden in Allowlist mode
    assert.equal(shouldHideChargingForUploader({ id: "30003", name: "ExpiredPaidUP" }, allowCfg, nowMs), true);
    assert.equal(shouldHideChargingForUploader({ id: "20002", name: "PaidUnlistedUP" }, allowCfg, activeExpiry), true);
    assert.equal(shouldHideChargingForUploader({ id: "99999", name: "OtherUP" }, allowCfg, nowMs), true);

    // Disabling paid list in Allowlist mode hides active paid UP immediately
    const allowPaidDisabled = { ...allowCfg, cleanerChargingPaidAutoAllow: false };
    assert.equal(shouldHideChargingForUploader({ id: "20002", name: "PaidUnlistedUP" }, allowPaidDisabled, nowMs), true);

    // Repost of an active paid creator's charge-only status is kept even if reposter is blocked in Blocklist mode
    const repostPaidOrig = evaluateStatusCard(
        {
            text: "Check out this post",
            upId: "30003",
            upName: "ExpiredPaidUP",
            origUpId: "10001",
            origUpName: "PaidBlockedUP",
            isRepost: true,
            isCharging: true,
        },
        compiled,
        blockCfg,
        nowMs
    );
    assert.equal(repostPaidOrig.shouldRemove, false);
});

test("paidChargingCore parses Bilibili getChargeRecord API responses, merges pages, and schedules auto-sync", () => {
    const nowMs = Date.UTC(2026, 11, 22, 12, 0, 0);
    const futureSec1 = Math.floor((nowMs + 10 * 24 * 60 * 60 * 1000) / 1000);
    const futureSec2 = Math.floor((nowMs + 30 * 24 * 60 * 60 * 1000) / 1000);
    const soonSec = Math.floor((nowMs + 3 * 60 * 60 * 1000) / 1000);

    assert.equal(normalizeEpochMs(futureSec1), futureSec1 * 1000);
    assert.equal(normalizeEpochMs(futureSec1 * 1000), futureSec1 * 1000);
    assert.equal(normalizeEpochMs(0), null);
    assert.equal(normalizeEpochMs(-5), null);
    assert.equal(
        buildChargeRecordUrl(2),
        "https://api.live.bilibili.com/xlive/revenue/v1/guard/getChargeRecord?page=2&type=1"
    );

    const page1 = parseBilibiliChargeRecordPage(
        {
            code: 0,
            message: "0",
            ttl: 1,
            data: {
                list: [
                    {
                        up_uid: 2233,
                        user_name: "Creator2233",
                        item: [
                            {
                                privilege_type: 10,
                                name: "TierBasic",
                                expire_time: futureSec1,
                                renew: null,
                            },
                            {
                                privilege_type: 20,
                                name: "TierPlus",
                                expire_time: futureSec2,
                                renew: { status: 1, next_execute_time: futureSec2 - 3600 },
                            },
                        ],
                    },
                    {
                        up_uid: 8899,
                        user_name: "CreatorSoon",
                        item: [
                            {
                                privilege_type: 10,
                                name: "Monthly",
                                expire_time: soonSec,
                                renew: null,
                            },
                        ],
                    },
                ],
                page: 1,
                page_size: 10,
                total_page: 2,
                total_num: 12,
                is_more: 1,
            },
        },
        1,
        nowMs
    );

    assert.equal(page1.ok, true);
    if (page1.ok) {
        assert.equal(page1.hasMore, true);
        assert.equal(page1.nextPage, 2);
        assert.equal(page1.entries.length, 2);
        // Sorted soonest expiring active creator first
        assert.equal(page1.entries[0].id, "8899");
        assert.equal(page1.entries[0].expiresAt, soonSec * 1000);
        assert.equal(page1.entries[0].autoRenew, undefined);
        // Multi-tier UP picks latest expire_time & autoRenew
        assert.equal(page1.entries[1].id, "2233");
        assert.equal(page1.entries[1].expiresAt, futureSec2 * 1000);
        assert.equal(page1.entries[1].tierName, "TierPlus");
        assert.equal(page1.entries[1].autoRenew, true);
    }

    const page2 = parseBilibiliChargeRecordPage(
        {
            code: 0,
            message: "0",
            data: {
                list: null,
                page: 2,
                total_page: 2,
                total_num: 2,
                is_more: 0,
            },
        },
        2,
        nowMs
    );
    assert.equal(page2.ok, true);
    if (page2.ok) {
        assert.equal(page2.entries.length, 0);
        assert.equal(page2.hasMore, false);
    }

    const loggedOut = parseBilibiliChargeRecordPage({ code: -101, message: "not logged in" }, 1, nowMs);
    assert.equal(loggedOut.ok, false);
    if (loggedOut.ok === false) {
        assert.equal(loggedOut.reason, "not-logged-in");
    }

    const apiErr = parseBilibiliChargeRecordPage({ code: -400, message: "bad request" }, 1, nowMs);
    assert.equal(apiErr.ok, false);
    if (apiErr.ok === false) {
        assert.equal(apiErr.reason, "api-error");
    }

    assert.equal(parseBilibiliChargeRecordPage(null, 1, nowMs).ok, false);

    // Pagination merge deduplicates keeping latest expiry
    const merged = mergePaidChargingPages(
        [
            [{ id: "2233", name: "Creator2233", expiresAt: futureSec1 * 1000 }],
            [{ id: "2233", name: "Creator2233", expiresAt: futureSec2 * 1000, autoRenew: true }],
        ],
        nowMs
    );
    assert.equal(merged.length, 1);
    assert.equal(merged[0].expiresAt, futureSec2 * 1000);
    assert.equal(merged[0].autoRenew, true);

    // Partition & expiry formatting helpers
    const normalized = normalizePaidChargingList(
        [
            { id: "1", name: "ActiveUP", expiresAt: futureSec1 * 1000 },
            { id: "2", name: "ExpiredUP", expiresAt: nowMs - 60_000 },
        ],
        nowMs
    );
    const split = partitionPaidChargingEntries(normalized, nowMs);
    assert.equal(split.active.length, 1);
    assert.equal(split.expired.length, 1);
    assert.match(formatExpiryDateIso(futureSec1 * 1000), /^\d{4}-\d{2}-\d{2}$/);
    const remDays = getRemainingExpiryParts(nowMs + 5 * 24 * 60 * 60 * 1000, nowMs);
    assert.equal(remDays.expired, false);
    assert.equal(remDays.days, 5);
    assert.equal(getRemainingExpiryParts(nowMs, nowMs).expired, true);

    // Auto-sync policy triggers when never synced, after cooldown, or right after an entry expires
    assert.equal(shouldAutoSyncPaidCharging(null, [], nowMs), true);
    const recentState = { status: "ok", lastSyncedAt: nowMs - 60_000, error: null, totalCount: 1 };
    assert.equal(shouldAutoSyncPaidCharging(recentState, split.active, nowMs), false);
    assert.equal(shouldAutoSyncPaidCharging(recentState, split.active, nowMs + 20 * 60 * 1000), true);
    const justExpiredEntry = [{ id: "1", name: "JustExpired", expiresAt: nowMs - 5_000 }];
    assert.equal(shouldAutoSyncPaidCharging(recentState, justExpiredEntry, nowMs), true);
});

test("videoTargetCore rejects stale SSR __INITIAL_STATE__ and prior player manifests during right-sidebar SPA navigation", () => {
    assert.equal(normalizeTextRulesViewMode("cards"), "cards");
    assert.equal(normalizeTextRulesViewMode("list"), "list");
    assert.equal(normalizeTextRulesViewMode("invalid"), "list");
    assert.equal(normalizeTextRulesViewMode(undefined), "list");

    // Pure av -> BV conversion matches Bilibili's canonical av170001 -> BV17x411w7KC mapping
    assert.equal(avToBvPure(170001), "BV17x411w7KC");
    assert.equal(avToBvPure("av170001"), "BV17x411w7KC");
    assert.equal(avToBvPure(0), null);
    assert.equal(avToBvPure(-42), null);
    assert.equal(avToBvPure("invalid"), null);

    // Watch URL target extraction ignores tracking query params while distinguishing BVID, multi-part p, and episodes
    const initialWatch = extractVideoTargetFromUrl(
        "https://www.bilibili.com/video/BV1ab411c7DE/?spm_id_from=333.1387.homepage.video_card.click"
    );
    assert.equal(initialWatch.isPlaybackUrl, true);
    assert.equal(initialWatch.expectedBvid, "BV1ab411c7DE");
    assert.equal(initialWatch.expectedPage, 1);
    assert.equal(initialWatch.routeKey, "video:BV1ab411c7DE:p=1");

    const sameVideoTrackingCleanup = extractVideoTargetFromUrl(
        "https://www.bilibili.com/en/video/BV1ab411c7DE?vd_source=abcdef"
    );
    assert.equal(sameVideoTrackingCleanup.routeKey, initialWatch.routeKey);

    const sidebarClickedVideo = extractVideoTargetFromUrl(
        "https://www.bilibili.com/en/video/BV1xy411z7FG/?spm_id_from=333.788.recommend_more_video.0"
    );
    assert.equal(sidebarClickedVideo.isPlaybackUrl, true);
    assert.equal(sidebarClickedVideo.expectedBvid, "BV1xy411z7FG");
    assert.equal(sidebarClickedVideo.expectedPage, 1);
    assert.notEqual(sidebarClickedVideo.routeKey, initialWatch.routeKey);

    const multiPartPage2 = extractVideoTargetFromUrl("https://www.bilibili.com/video/BV1ab411c7DE/?p=2");
    assert.equal(multiPartPage2.expectedBvid, "BV1ab411c7DE");
    assert.equal(multiPartPage2.expectedPage, 2);
    assert.notEqual(multiPartPage2.routeKey, initialWatch.routeKey);

    const avWatch = extractVideoTargetFromUrl("https://www.bilibili.com/video/av170001?p=3");
    assert.equal(avWatch.expectedBvid, "BV17x411w7KC");
    assert.equal(avWatch.expectedPage, 3);

    const bangumiEp1 = extractVideoTargetFromUrl("https://www.bilibili.com/bangumi/play/ep1001");
    const bangumiEp2 = extractVideoTargetFromUrl("https://www.bilibili.com/bangumi/play/ep1002");
    assert.equal(bangumiEp1.isPlaybackUrl, true);
    assert.equal(bangumiEp2.isPlaybackUrl, true);
    assert.notEqual(bangumiEp1.routeKey, bangumiEp2.routeKey);

    const spaceHome = extractVideoTargetFromUrl("https://space.bilibili.com/100001");
    assert.equal(spaceHome.isPlaybackUrl, false);

    // Stale SSR window.__INITIAL_STATE__ from initial video MUST be rejected after clicking right-sidebar video
    const ssrStateVideoA = {
        bvid: "BV1ab411c7DE",
        cid: "111111",
        p: 1,
        upData: { mid: "100001" },
        videoData: {
            bvid: "BV1ab411c7DE",
            cid: "111111",
            desc: "Initial video description",
            pages: [
                { page: 1, cid: "111111" },
                { page: 2, cid: "222222" },
            ],
        },
    };

    // Matches on initial load
    assert.equal(
        resolveInitialStateVideoId(ssrStateVideoA, { expectedBvid: "BV1ab411c7DE", expectedPage: 1 }),
        "BV1ab411c7DE+111111"
    );
    // Multi-part ?p=2 resolves page 2's CID from videoData.pages instead of stale top-level cid
    assert.equal(
        resolveInitialStateVideoId(ssrStateVideoA, { expectedBvid: "BV1ab411c7DE", expectedPage: 2 }),
        "BV1ab411c7DE+222222"
    );
    // Rejects stale __INITIAL_STATE__ when URL navigated to right-sidebar video BV1xy411z7FG
    assert.equal(
        resolveInitialStateVideoId(ssrStateVideoA, { expectedBvid: "BV1xy411z7FG", expectedPage: 1 }),
        null
    );
    assert.equal(resolveInitialStateChannelId(ssrStateVideoA, "BV1ab411c7DE"), "100001");
    assert.equal(resolveInitialStateChannelId(ssrStateVideoA, "BV1xy411z7FG"), null);
    assert.equal(resolveInitialStateDescription(ssrStateVideoA, "BV1ab411c7DE"), "Initial video description");
    assert.equal(resolveInitialStateDescription(ssrStateVideoA, "BV1xy411z7FG"), null);

    // Player manifest validation rejects old video's manifest until player switches to new video
    const manifestVideoA = { bvid: "BV1ab411c7DE", aid: 999, cid: "111111", p: 1 };
    const manifestVideoB = { bvid: "BV1xy411z7FG", aid: 1000, cid: "333333", p: 1 };
    assert.equal(
        resolveManifestVideoId(manifestVideoA, { expectedBvid: "BV1xy411z7FG", expectedPage: 1 }),
        null
    );
    assert.equal(
        resolveManifestVideoId(manifestVideoB, { expectedBvid: "BV1xy411z7FG", expectedPage: 1 }),
        "BV1xy411z7FG+333333"
    );
    assert.equal(
        resolveManifestVideoId(manifestVideoA, { expectedBvid: "BV1ab411c7DE", expectedPage: 2 }),
        null
    );
    assert.equal(
        resolveManifestVideoId(manifestVideoA, { excludeCid: "111111" }),
        null
    );
    assert.deepEqual(
        parseVideoResolutionCriteria({ expectedBvid: "BV1xy411z7FG", expectedPage: 2, excludeCid: 111111 }),
        { expectedBvid: "BV1xy411z7FG", expectedPage: 2, excludeCid: "111111" }
    );
});

test("extractCanonicalCoverKey and normalizeComparableTitle match ending-related cards across CDN shards", async () => {
    const endingBg =
        'background-image: url("//i1.hdslb.com/bfs/archive/0123456789abcdef0123456789abcdef01234567.jpg@336w_190h_!web-video-rcmd-cover.avif")';
    const sidebarImg =
        "https://i2.hdslb.com/bfs/archive/0123456789abcdef0123456789abcdef01234567.jpg@672w_378h_1c.webp";
    const srcsetVal =
        "//i0.hdslb.com/bfs/archive/0123456789abcdef0123456789abcdef01234567.jpg@336w_190h.avif 1x, //i0.hdslb.com/bfs/archive/0123456789abcdef0123456789abcdef01234567.jpg@672w_378h.avif 2x";

    const expectedKey = "/bfs/archive/0123456789abcdef0123456789abcdef01234567.jpg";
    assert.equal(extractCanonicalCoverKey(endingBg), expectedKey);
    assert.equal(extractCanonicalCoverKey(sidebarImg), expectedKey);
    assert.equal(extractCanonicalCoverKey(srcsetVal), expectedKey);
    assert.equal(extractCanonicalCoverKey("none"), null);
    assert.equal(extractCanonicalCoverKey("data:image/gif;base64,R0lGODlhAQABAAAAACw="), null);
    assert.equal(extractCanonicalCoverKey(""), null);

    assert.equal(normalizeComparableTitle("  Demo   Video\tTitle  "), "demo video title");
    assert.equal(normalizeComparableTitle(null), "");

    const fs = await import("node:fs");
    const path = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const uiCleanerSrc = fs.readFileSync(path.join(repoRoot, "src/content/uiCleaner.ts"), "utf8");
    const contentCss = fs.readFileSync(path.join(repoRoot, "public/content.css"), "utf8");

    assert.ok(uiCleanerSrc.includes("a.bpx-player-ending-related-item"));
    assert.ok(uiCleanerSrc.includes(".bpx-player-ending-related-item-title"));
    assert.ok(uiCleanerSrc.includes("buildEndingRelatedFallbackIndex"));
    assert.ok(uiCleanerSrc.includes(".bpx-player-ending-related-item-countdown"));
    assert.ok(contentCss.includes('.bpx-player-ending-related-item[data-bc-filtered="on"]'));
});
