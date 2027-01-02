import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
    buildMergedSettingsPatch,
    buildSettingsBackupEnvelope,
    CHROME_SYNC_ITEM_QUOTA_BYTES,
    chunkCloudBackupEnvelope,
    CLOUD_BACKUP_META_KEY,
    computeThreeWayMerge,
    createInitialMergeChoices,
    extractPortableSettings,
    getCloudChunkKey,
    isCloudBackupStorageKey,
    parseSettingsBackupJson,
    reassembleCloudBackup,
    utf8ByteLength,
} from "../src/utils/settingsBackupCore.ts";
import {
    createInitialLiveSyncStatus,
    formatSyncClock,
    resolveDisplaySyncStatus,
    transitionLiveSyncStatus,
} from "../src/utils/syncStatusCore.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("extractPortableSettings and buildSettingsBackupEnvelope exclude userID by default and strip internal keys", () => {
    const rawConfig = {
        userID: "secret-user-id-1234567890",
        minutesSaved: 999,
        skipCount: 42,
        enableUiCleaner: true,
        cleanerHideNavApp: false,
        cleanerCustomCommonPatterns: ["  Promo  ", "", "Promo", "Clickbait"],
        cleanerChargingUpList: [
            { id: "10001", name: "Alpha" },
            { id: "10001", name: "AlphaDup" },
            { id: "", name: "Beta" },
        ],
        [CLOUD_BACKUP_META_KEY]: { chunkCount: 1 },
    };

    const portableDefault = extractPortableSettings((key) => rawConfig[key]);
    assert.equal("userID" in portableDefault, false);
    assert.equal("minutesSaved" in portableDefault, false);
    assert.equal(CLOUD_BACKUP_META_KEY in portableDefault, false);
    assert.equal(portableDefault.enableUiCleaner, true);
    assert.equal(portableDefault.cleanerHideNavApp, false);
    assert.deepEqual(portableDefault.cleanerCustomCommonPatterns, ["Promo", "Clickbait"]);
    assert.deepEqual(portableDefault.cleanerChargingUpList, [
        { id: "10001", name: "Alpha" },
        { id: "", name: "Beta" },
    ]);

    const envWithUser = buildSettingsBackupEnvelope({
        settings: rawConfig,
        extensionVersion: "1.2.0",
        source: "json-export",
        includesUserId: true,
        exportedAt: "2026-12-22T05:00:00.000Z",
    });
    assert.equal(envWithUser.includesUserId, true);
    assert.equal(envWithUser.settings.userID, "secret-user-id-1234567890");
    assert.equal(envWithUser.extensionVersion, "1.2.0");
    assert.equal(isCloudBackupStorageKey(CLOUD_BACKUP_META_KEY), true);
    assert.equal(isCloudBackupStorageKey(getCloudChunkKey(2)), true);
    assert.equal(isCloudBackupStorageKey("cleanerHideNavApp"), false);
});

test("parseSettingsBackupJson accepts envelope format, raw chrome.storage.sync dumps, and rejects malformed inputs", () => {
    const envelope = buildSettingsBackupEnvelope({
        settings: {
            cleanerHideNavApp: false,
            cleanerMinVideoDuration: 90,
            cleanerCustomVideoPatterns: ["Spoiler"],
        },
        extensionVersion: "1.2.0",
        source: "json-export",
        includesUserId: false,
    });
    const parsedEnvelope = parseSettingsBackupJson(JSON.stringify(envelope));
    assert.equal(parsedEnvelope.ok, true);
    if (parsedEnvelope.ok) {
        assert.equal(parsedEnvelope.acceptedKeyCount, 3);
        assert.equal(parsedEnvelope.envelope.settings.cleanerMinVideoDuration, 90);
        assert.deepEqual(parsedEnvelope.envelope.settings.cleanerCustomVideoPatterns, ["Spoiler"]);
    }

    // Raw chrome.storage.sync.get(null) dump compatibility
    const parsedRaw = parseSettingsBackupJson(
        JSON.stringify({
            cleanerHideSearchTrending: false,
            cleanerCustomUpPatterns: ["SpamUP"],
            unknownExtraKey: "ignored",
            minutesSaved: 123,
        })
    );
    assert.equal(parsedRaw.ok, true);
    if (parsedRaw.ok) {
        assert.equal(parsedRaw.acceptedKeyCount, 2);
        assert.equal(parsedRaw.ignoredKeyCount, 2);
        assert.equal(parsedRaw.envelope.settings.cleanerHideSearchTrending, false);
        assert.deepEqual(parsedRaw.envelope.settings.cleanerCustomUpPatterns, ["SpamUP"]);
    }

    assert.equal(parseSettingsBackupJson("").ok, false);
    assert.equal(parseSettingsBackupJson("{bad json").ok, false);
    assert.equal(parseSettingsBackupJson("[]").ok, false);
    assert.equal(parseSettingsBackupJson(JSON.stringify({ app: "other-ext", settings: { cleanerHideNavApp: true } })).ok, false);
    assert.equal(parseSettingsBackupJson(JSON.stringify({ app: "bili-cleaner", schemaVersion: 99, settings: { cleanerHideNavApp: true } })).ok, false);
    assert.equal(parseSettingsBackupJson(JSON.stringify({ unrelated: 1 })).ok, false);
});

test("chunkCloudBackupEnvelope and reassembleCloudBackup split UTF-8/emoji safely under 8KB per item and verify checksums", () => {
    const bigPatterns = [];
    for (let i = 0; i < 180; i++) {
        bigPatterns.push(`Rule_${i}_\u{1F680}_pattern_segment_${"x".repeat(48)}`);
    }
    const envelope = buildSettingsBackupEnvelope({
        settings: {
            cleanerCustomCommentPatterns: bigPatterns,
            cleanerMinVideoDuration: 45,
        },
        extensionVersion: "1.2.0",
        source: "chrome-cloud",
        includesUserId: false,
        exportedAt: "2026-12-22T05:10:00.000Z",
    });

    const chunked = chunkCloudBackupEnvelope(envelope);
    assert.equal(chunked.ok, true);
    if (!chunked.ok) {
        return;
    }

    assert.ok(chunked.meta.chunkCount >= 2, `Expected multiple chunks, got ${chunked.meta.chunkCount}`);
    for (const [key, value] of Object.entries(chunked.storageEntries)) {
        const itemBytes = utf8ByteLength(key) + utf8ByteLength(JSON.stringify(value));
        assert.ok(
            itemBytes < CHROME_SYNC_ITEM_QUOTA_BYTES,
            `Chunk ${key} exceeded 8KB Chrome Sync limit (${itemBytes} bytes)`
        );
    }

    const roundTrip = reassembleCloudBackup(chunked.storageEntries);
    assert.equal(roundTrip.ok, true);
    if (roundTrip.ok) {
        assert.deepEqual(roundTrip.envelope.settings.cleanerCustomCommentPatterns, bigPatterns);
        assert.equal(roundTrip.envelope.settings.cleanerMinVideoDuration, 45);
    }

    // Corrupted chunk triggers checksum mismatch
    const tampered = { ...chunked.storageEntries, [getCloudChunkKey(0)]: `${String(chunked.storageEntries[getCloudChunkKey(0)])}X` };
    const tamperedResult = reassembleCloudBackup(tampered);
    assert.equal(tamperedResult.ok, false);
    if (!tamperedResult.ok) {
        assert.equal(tamperedResult.empty, false);
        assert.match(tamperedResult.error, /checksum/i);
    }

    // Missing chunk is rejected cleanly
    const incomplete = { ...chunked.storageEntries };
    delete incomplete[getCloudChunkKey(chunked.meta.chunkCount - 1)];
    const incompleteResult = reassembleCloudBackup(incomplete);
    assert.equal(incompleteResult.ok, false);

    // Empty sync storage reports empty: true
    const emptyResult = reassembleCloudBackup({});
    assert.equal(emptyResult.ok, false);
    if (!emptyResult.ok) {
        assert.equal(emptyResult.empty, true);
    }
});

test("computeThreeWayMerge resolves incoming-only, local-only, scalar conflicts, 3-way list merges, and keyed conflicts", () => {
    const defaults = {
        cleanerHideNavApp: true,
        cleanerHideNavGame: true,
        cleanerMinVideoDuration: 30,
        language: "auto",
        userID: "local-secret-uid",
        cleanerCustomCommentPatterns: [],
        cleanerChargingUpList: [],
        categorySelections: [
            { name: "sponsor", option: 2 },
            { name: "intro", option: 1 },
        ],
    };

    const base = {
        cleanerHideNavApp: true,
        cleanerHideNavGame: true,
        cleanerMinVideoDuration: 30,
        language: "auto",
        cleanerCustomCommentPatterns: ["oldRule", "keepRule"],
        cleanerChargingUpList: [{ id: "100", name: "BaseUP" }],
        categorySelections: [
            { name: "sponsor", option: 2 },
            { name: "intro", option: 1 },
        ],
    };

    const local = {
        cleanerHideNavApp: false, // local-only change
        cleanerHideNavGame: true, // unchanged from base
        cleanerMinVideoDuration: 60, // conflict (base 30, local 60, incoming 120)
        language: "auto", // unchanged everywhere
        userID: "local-secret-uid", // absent in incoming -> must stay untouched
        cleanerCustomCommentPatterns: ["keepRule", "localNew"], // deleted oldRule, added localNew
        cleanerChargingUpList: [
            { id: "100", name: "BaseUP" },
            { id: "200", name: "LocalUP" },
        ],
        categorySelections: [
            { name: "sponsor", option: 1 }, // conflict: local set 1, incoming set 0
            { name: "intro", option: 1 },
        ],
    };

    const incoming = {
        cleanerHideNavApp: true, // matches base -> local-only wins
        cleanerHideNavGame: false, // incoming-only change
        cleanerMinVideoDuration: 120, // conflict
        language: "auto", // identical to local -> unchanged
        cleanerCustomCommentPatterns: ["oldRule", "keepRule", "cloudNew"], // kept oldRule, added cloudNew
        cleanerChargingUpList: [
            { id: "100", name: "BaseUP" },
            { id: "300", name: "CloudUP" },
        ],
        categorySelections: [
            { name: "sponsor", option: 0 }, // conflict with local option 1
            { name: "intro", option: 1 },
        ],
    };

    const plan = computeThreeWayMerge({ base, local, incoming, defaults });
    assert.equal(plan.unchangedCount, 1); // language
    assert.equal(plan.localOnlyCount, 1); // cleanerHideNavApp
    assert.equal(plan.incomingOnlyCount, 1); // cleanerHideNavGame
    assert.equal(plan.autoMergedCount, 2); // cleanerCustomCommentPatterns + cleanerChargingUpList
    assert.equal(plan.conflictCount, 2); // cleanerMinVideoDuration + categorySelections

    const byKey = new Map(plan.entries.map((entry) => [entry.key, entry]));

    // Local-only change keeps local by default
    assert.equal(byKey.get("cleanerHideNavApp")?.status, "local-only");
    assert.equal(byKey.get("cleanerHideNavApp")?.defaultChoice, "local");

    // Incoming-only change takes incoming by default
    assert.equal(byKey.get("cleanerHideNavGame")?.status, "incoming-only");
    assert.equal(byKey.get("cleanerHideNavGame")?.defaultChoice, "incoming");

    // 3-way string list merge respects clean local deletion of oldRule and unions localNew + cloudNew
    const commentEntry = byKey.get("cleanerCustomCommentPatterns");
    assert.equal(commentEntry?.status, "auto-merged");
    assert.equal(commentEntry?.defaultChoice, "merged");
    assert.equal(commentEntry?.canMerge, true);
    assert.deepEqual(commentEntry?.mergedValue, ["keepRule", "localNew", "cloudNew"]);

    // 3-way charging UP list merge unions BaseUP + LocalUP + CloudUP
    const chargingEntry = byKey.get("cleanerChargingUpList");
    assert.equal(chargingEntry?.status, "auto-merged");
    assert.deepEqual(chargingEntry?.mergedValue, [
        { id: "100", name: "BaseUP" },
        { id: "200", name: "LocalUP" },
        { id: "300", name: "CloudUP" },
    ]);

    // Conflicts require explicit resolution before buildMergedSettingsPatch succeeds
    const choices = createInitialMergeChoices(plan);
    const blocked = buildMergedSettingsPatch(plan, choices, local);
    assert.equal(blocked.ok, false);
    if (!blocked.ok) {
        assert.deepEqual(blocked.unresolvedKeys.sort(), ["categorySelections", "cleanerMinVideoDuration"]);
    }

    // Resolve conflicts: take incoming 120 for duration, keep local for categorySelections
    choices.cleanerMinVideoDuration = "incoming";
    choices.categorySelections = "local";
    const resolved = buildMergedSettingsPatch(plan, choices, local);
    assert.equal(resolved.ok, true);
    if (!resolved.ok) {
        return;
    }

    // Patch must ONLY contain keys that actually changed from local (no language, no cleanerHideNavApp, no categorySelections, no userID)
    assert.equal("language" in resolved.patch, false);
    assert.equal("userID" in resolved.patch, false);
    assert.equal("cleanerHideNavApp" in resolved.patch, false);
    assert.equal("categorySelections" in resolved.patch, false);
    assert.equal(resolved.patch.cleanerHideNavGame, false);
    assert.equal(resolved.patch.cleanerMinVideoDuration, 120);
    assert.deepEqual(resolved.patch.cleanerCustomCommentPatterns, ["keepRule", "localNew", "cloudNew"]);
    assert.deepEqual(resolved.patch.cleanerChargingUpList, [
        { id: "100", name: "BaseUP" },
        { id: "200", name: "LocalUP" },
        { id: "300", name: "CloudUP" },
    ]);
    assert.equal(resolved.appliedChangeCount, 4);
    assert.equal(resolved.resultingSettings.userID, "local-secret-uid");
});

test("all i18n keys referenced by settings sync, live status & 3-way merge exist in en, zh_TW, zh_HK, and ja catalogs", () => {
    const en = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/en/messages.json"), "utf8"));
    const zhTw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/zh_TW/messages.json"), "utf8"));
    const zhHk = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/zh_HK/messages.json"), "utf8"));
    const ja = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/_locales/ja/messages.json"), "utf8"));
    const files = [
        "src/utils/settingsBackupCore.ts",
        "src/options/cleaner/SettingsMergeModal.tsx",
        "src/options/cleaner/SettingsSyncSection.tsx",
        "src/options/cleaner/SyncStatusIndicator.tsx",
    ];
    const referenced = new Set();
    for (let i = 0; i < files.length; i++) {
        const text = fs.readFileSync(path.join(REPO_ROOT, files[i]), "utf8");
        for (const m of text.matchAll(/\bt\(\s*"([^"]+)"/g)) {
            referenced.add(m[1]);
        }
        for (const m of text.matchAll(/labelKey:\s*"([^"]+)"/g)) {
            referenced.add(m[1]);
        }
    }

    const missingEn = [...referenced].filter((key) => !(key in en));
    const missingZh = [...referenced].filter((key) => !(key in zhTw));
    const missingHk = [...referenced].filter((key) => !(key in zhHk));
    const missingJa = [...referenced].filter((key) => !(key in ja));
    assert.deepEqual(missingEn, [], `Missing en locale keys: ${missingEn.join(", ")}`);
    assert.deepEqual(missingZh, [], `Missing zh_TW locale keys: ${missingZh.join(", ")}`);
    assert.deepEqual(missingHk, [], `Missing zh_HK locale keys: ${missingHk.join(", ")}`);
    assert.deepEqual(missingJa, [], `Missing ja locale keys: ${missingJa.join(", ")}`);
});

test("syncStatusCore transitions pending writes, remote updates, offline state, errors, and display priorities accurately", () => {
    let state = createInitialLiveSyncStatus(true);
    assert.equal(state.phase, "idle");
    assert.equal(resolveDisplaySyncStatus(state, "none", null).state, "idle");

    // Overlapping local + cloud writes stay syncing until both complete
    state = transitionLiveSyncStatus(state, { type: "write-start", count: 1 });
    state = transitionLiveSyncStatus(state, { type: "write-start", count: 1 });
    assert.equal(state.phase, "syncing");
    assert.equal(state.pendingWrites, 2);
    assert.equal(resolveDisplaySyncStatus(state, "diverged", null).state, "syncing");

    state = transitionLiveSyncStatus(state, {
        type: "write-success",
        count: 1,
        timestamp: "2026-12-22T06:10:00.000Z",
        source: "local",
    });
    assert.equal(state.phase, "syncing");
    assert.equal(state.pendingWrites, 1);

    state = transitionLiveSyncStatus(state, {
        type: "write-success",
        count: 1,
        timestamp: "2026-12-22T06:10:05.000Z",
        source: "cloud-upload",
    });
    assert.equal(state.phase, "synced");
    assert.equal(state.pendingWrites, 0);
    assert.equal(state.lastSource, "cloud-upload");
    assert.equal(resolveDisplaySyncStatus(state, "synced", null).state, "synced");

    // Diverged / cloud-ahead snapshot surfaces attention states when idle/synced
    const divergedSummary = resolveDisplaySyncStatus(state, "diverged", null);
    assert.equal(divergedSummary.state, "diverged");
    assert.equal(divergedSummary.needsAttention, true);
    assert.equal(resolveDisplaySyncStatus(state, "cloud-ahead", null).state, "cloud-update");

    // Remote change highlights remote-synced when cloud is not diverged
    state = transitionLiveSyncStatus(state, {
        type: "remote-change",
        timestamp: "2026-12-22T06:11:00.000Z",
    });
    assert.equal(resolveDisplaySyncStatus(state, "synced", null).state, "remote-synced");

    // Offline and reconnect transitions
    state = transitionLiveSyncStatus(state, { type: "connectivity", online: false });
    assert.equal(resolveDisplaySyncStatus(state, "diverged", null).state, "offline");
    state = transitionLiveSyncStatus(state, { type: "connectivity", online: true });
    assert.equal(state.phase, "synced");

    // Write errors surface error tone and message
    state = transitionLiveSyncStatus(state, { type: "write-start", count: 1 });
    state = transitionLiveSyncStatus(state, {
        type: "write-error",
        count: 1,
        error: "QUOTA_BYTES quota exceeded",
    });
    const errSummary = resolveDisplaySyncStatus(state, "synced", null);
    assert.equal(errSummary.state, "error");
    assert.equal(errSummary.tone, "err");
    assert.equal(errSummary.errorMessage, "QUOTA_BYTES quota exceeded");

    assert.equal(formatSyncClock(null), "");
    assert.equal(formatSyncClock("not-a-date"), "");
    assert.match(formatSyncClock("2026-12-22T06:11:09.000Z", true), /^\d{2}:\d{2}:\d{2}$/);
});
