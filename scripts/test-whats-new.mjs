import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
    GITHUB_RELEASES_BASE_URL,
    WHATS_NEW_MIN_VERSION,
    WHATS_NEW_RELEASES,
    compareSemver,
    computeNextLastSeenVersion,
    getHighlightKindLabelKey,
    getReleasePageUrl,
    getWhatsNewReleaseEntry,
    getWhatsNewReleaseHistory,
    isFeatureOrMajorUpgrade,
    maxSemver,
    parseSemver,
    resolvePendingWhatsNewVersion,
    shouldTriggerWhatsNew,
} from "../src/utils/whatsNewCore.ts";
import { computeNextVersion, isFeatureBumpVersion } from "./bump-version.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("parseSemver, compareSemver, and maxSemver handle valid and malformed inputs cleanly", () => {
    assert.deepEqual(parseSemver("1.3.0"), { major: 1, minor: 3, patch: 0, normalized: "1.3.0" });
    assert.deepEqual(parseSemver("v2.0.1"), { major: 2, minor: 0, patch: 1, normalized: "2.0.1" });
    assert.deepEqual(parseSemver("1.2.3.4"), { major: 1, minor: 2, patch: 3, normalized: "1.2.3" });
    assert.equal(parseSemver(""), null);
    assert.equal(parseSemver("dev"), null);
    assert.equal(parseSemver(null), null);

    assert.equal(compareSemver("1.3.0", "1.2.0"), 1);
    assert.equal(compareSemver("1.2.0", "1.3.0"), -1);
    assert.equal(compareSemver("1.3.0", "v1.3.0"), 0);
    assert.equal(compareSemver("2.0.0", "1.99.99"), 1);

    assert.equal(maxSemver("1.2.0", "1.3.0"), "1.3.0");
    assert.equal(maxSemver("1.4.0", null), "1.4.0");
    assert.equal(maxSemver(null, "1.2.0"), "1.2.0");
    assert.equal(maxSemver("bad", null), null);
});

test("isFeatureOrMajorUpgrade activates strictly from next feature version (v1.3.0) onward and skips patch-only updates", () => {
    assert.equal(WHATS_NEW_MIN_VERSION, "1.3.0");

    // Pre-1.3.0 upgrades never trigger the new automatic notice
    assert.equal(isFeatureOrMajorUpgrade("1.1.0", "1.2.0"), false);
    assert.equal(isFeatureOrMajorUpgrade("1.2.0", "1.2.1"), false);

    // Feature and major upgrades starting from 1.3.0 trigger cleanly
    assert.equal(isFeatureOrMajorUpgrade("1.2.0", "1.3.0"), true);
    assert.equal(isFeatureOrMajorUpgrade("1.2.5", "1.3.0"), true);
    assert.equal(isFeatureOrMajorUpgrade("1.3.0", "1.4.0"), true);
    assert.equal(isFeatureOrMajorUpgrade("1.3.2", "2.0.0"), true);

    // Patch-only updates, same version reloads, and downgrades stay silent
    assert.equal(isFeatureOrMajorUpgrade("1.3.0", "1.3.1"), false);
    assert.equal(isFeatureOrMajorUpgrade("1.3.0", "1.3.0"), false);
    assert.equal(isFeatureOrMajorUpgrade("1.4.0", "1.3.0"), false);
    assert.equal(isFeatureOrMajorUpgrade(undefined, "1.3.0"), false);
});

test("shouldTriggerWhatsNew skips fresh installs, already-seen versions, and patch updates", () => {
    assert.equal(shouldTriggerWhatsNew({ reason: "install" }, "1.3.0", null), null);
    assert.equal(shouldTriggerWhatsNew({ reason: "chrome_update", previousVersion: "1.2.0" }, "1.3.0", null), null);
    assert.equal(shouldTriggerWhatsNew({ reason: "update", previousVersion: "1.2.0" }, "1.2.1", null), null);
    assert.equal(shouldTriggerWhatsNew({ reason: "update", previousVersion: "1.3.0" }, "1.3.1", "1.3.0"), null);

    // First upgrade from 1.2.0 -> 1.3.0 triggers even if user previously viewed 1.2.0 tips manually
    assert.equal(shouldTriggerWhatsNew({ reason: "update", previousVersion: "1.2.0" }, "1.3.0", "1.2.0"), "1.3.0");
    assert.equal(shouldTriggerWhatsNew({ reason: "update", previousVersion: "1.2.0" }, "1.3.0", null), "1.3.0");

    // Once acknowledged at 1.3.0, re-firing does not re-notify; 1.4.0 notifies again
    assert.equal(shouldTriggerWhatsNew({ reason: "update", previousVersion: "1.2.0" }, "1.3.0", "1.3.0"), null);
    assert.equal(shouldTriggerWhatsNew({ reason: "update", previousVersion: "1.3.0" }, "1.4.0", "1.3.0"), "1.4.0");
});

test("resolvePendingWhatsNewVersion and computeNextLastSeenVersion preserve acknowledgment invariants", () => {
    assert.equal(resolvePendingWhatsNewVersion(null, null), null);
    assert.equal(resolvePendingWhatsNewVersion("1.2.0", null), null, "versions below 1.3.0 must never surface as unread");
    assert.equal(resolvePendingWhatsNewVersion("1.3.0", null), "1.3.0");
    assert.equal(resolvePendingWhatsNewVersion("1.3.0", "1.2.0"), "1.3.0");
    assert.equal(resolvePendingWhatsNewVersion("1.3.0", "1.3.0"), null);
    assert.equal(resolvePendingWhatsNewVersion("1.3.0", "1.4.0"), null);

    // Viewing 1.2.0 manually records 1.2.0, keeping future 1.3.0 eligible
    const seenAt120 = computeNextLastSeenVersion("1.2.0", null, null);
    assert.equal(seenAt120, "1.2.0");
    assert.equal(resolvePendingWhatsNewVersion("1.3.0", seenAt120), "1.3.0");

    // Acknowledging a pending 1.3.0 update marks 1.3.0 seen
    const seenAt130 = computeNextLastSeenVersion("1.2.0", "1.3.0", seenAt120);
    assert.equal(seenAt130, "1.3.0");
    assert.equal(resolvePendingWhatsNewVersion("1.3.0", seenAt130), null);
});

test("release catalog lookup, fallback history, and GitHub Release URLs are valid", () => {
    assert.equal(getReleasePageUrl("1.4.2"), `${GITHUB_RELEASES_BASE_URL}/tag/v1.4.2`);
    assert.equal(getReleasePageUrl("1.4.1"), `${GITHUB_RELEASES_BASE_URL}/tag/v1.4.1`);
    assert.equal(getReleasePageUrl("1.4.0"), `${GITHUB_RELEASES_BASE_URL}/tag/v1.4.0`);
    assert.equal(getReleasePageUrl("invalid"), GITHUB_RELEASES_BASE_URL);

    const v142 = getWhatsNewReleaseEntry("1.4.2");
    assert.ok(v142 && v142.version === "1.4.2");
    const v141 = getWhatsNewReleaseEntry("1.4.1");
    assert.ok(v141 && v141.version === "1.4.1");
    const v140 = getWhatsNewReleaseEntry("1.4.0");
    assert.ok(v140 && v140.version === "1.4.0");
    assert.equal(getWhatsNewReleaseEntry("1.4.3")?.version, "1.4.0", "unauthored patch release falls back to minor release entry");

    const v130 = getWhatsNewReleaseEntry("1.3.0");
    assert.ok(v130 && v130.version === "1.3.0");
    assert.equal(getWhatsNewReleaseEntry("1.3.2")?.version, "1.3.0", "patch release falls back to minor release entry");

    const v120 = getWhatsNewReleaseEntry("1.2.0");
    assert.ok(v120 && v120.version === "1.2.0");
    assert.equal(getWhatsNewReleaseEntry("1.2.3")?.version, "1.2.0", "patch release falls back to minor release entry");

    // Unauthored future version 1.5.0 returns null featured (renders localized fallback card) and lists prior releases
    const futureHistory = getWhatsNewReleaseHistory("1.5.0");
    assert.equal(futureHistory.featured, null);
    assert.ok(futureHistory.previous.some((r) => r.version === "1.4.2"));
    assert.ok(futureHistory.previous.some((r) => r.version === "1.4.1"));
    assert.ok(futureHistory.previous.some((r) => r.version === "1.4.0"));
    assert.ok(futureHistory.previous.some((r) => r.version === "1.3.0"));
    assert.ok(futureHistory.previous.some((r) => r.version === "1.2.0"));

    const currentHistory = getWhatsNewReleaseHistory("1.4.2");
    assert.equal(currentHistory.featured?.version, "1.4.2");
    assert.equal(currentHistory.previous.some((r) => r.version === "1.4.2"), false);
    assert.ok(currentHistory.previous.some((r) => r.version === "1.4.1"));
    assert.ok(currentHistory.previous.some((r) => r.version === "1.4.0"));
    assert.ok(currentHistory.previous.some((r) => r.version === "1.3.0"));
    assert.ok(currentHistory.previous.some((r) => r.version === "1.2.0"));
    assert.ok(currentHistory.previous.some((r) => r.version === "1.1.0"));
});

test("all What's New catalog keys exist in en, zh_TW, zh_HK, and ja locale catalogs", () => {
    const en = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/en/messages.json"), "utf8"));
    const zhTw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/zh_TW/messages.json"), "utf8"));
    const zhHk = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/zh_HK/messages.json"), "utf8"));
    const ja = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/ja/messages.json"), "utf8"));

    const requiredKeys = new Set([
        "whatsNewPageTitle",
        "whatsNewHeading",
        "whatsNewSubtitle",
        "whatsNewUnreadChip",
        "whatsNewOpenTooltip",
        "whatsNewOpenSettings",
        "whatsNewViewRelease",
        "whatsNewReleasedOn",
        "whatsNewPolicyAriaLabel",
        "whatsNewPolicyNote",
        "whatsNewPreviousHeading",
        "whatsNewAllReleases",
        "whatsNewFallbackTitle",
        "whatsNewFallbackDesc",
        "whatsNewBannerTitle",
        "whatsNewBannerFallbackDesc",
        "whatsNewBannerOpenTips",
        "whatsNewDismiss",
        getHighlightKindLabelKey("added"),
        getHighlightKindLabelKey("improved"),
        getHighlightKindLabelKey("fixed"),
    ]);

    for (const release of WHATS_NEW_RELEASES) {
        requiredKeys.add(release.summaryKey);
        for (const h of release.highlights) {
            requiredKeys.add(h.titleKey);
            requiredKeys.add(h.descKey);
            if (h.actionLabelKey) {
                requiredKeys.add(h.actionLabelKey);
            }
        }
    }

    for (const key of requiredKeys) {
        assert.ok(en[key]?.message, `Missing en locale message for key "${key}"`);
        assert.ok(zhTw[key]?.message, `Missing zh_TW locale message for key "${key}"`);
        assert.ok(zhHk[key]?.message, `Missing zh_HK locale message for key "${key}"`);
        assert.ok(ja[key]?.message, `Missing ja locale message for key "${key}"`);
    }
});

test("bump-version.mjs detects feature/major bumps cleanly", () => {
    assert.equal(computeNextVersion("1.2.0", "minor"), "1.3.0");
    assert.equal(isFeatureBumpVersion("1.2.0", "1.3.0"), true);
    assert.equal(isFeatureBumpVersion("1.2.0", "2.0.0"), true);
    assert.equal(isFeatureBumpVersion("1.2.0", "1.2.1"), false);
});
