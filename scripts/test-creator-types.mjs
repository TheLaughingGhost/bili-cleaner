import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
    CREATOR_TYPE_CATALOG,
    CREATOR_TYPE_IDS,
    createDefaultCreatorTypeActions,
    evaluateCreatorTypesForUploader,
    getEffectiveCreatorMarks,
    hasAnyCreatorTypeActionEnabled,
    normalizeCreatorLocalMarks,
    normalizeCreatorTypeActions,
    normalizeCreatorTypeMarks,
    normalizeCreatorTypeMinVotes,
    normalizeCreatorUid,
    parseCreatorLookupInput,
    removeCreatorLocalMark,
    upsertCreatorLocalMark,
} from "../src/content/creatorTypesCore.ts";
import {
    getHiddenItemCleanerGroup,
    groupHiddenPageItems,
    HIDDEN_CLEANER_GROUPS,
    normalizeHiddenPageItems,
} from "../src/content/cleanerCore.ts";
import {
    computeThreeWayMerge,
    extractPortableSettings,
} from "../src/utils/settingsBackupCore.ts";
import { isRetryableReadRequest } from "../src/config/serverConfig.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("creator type taxonomy, defaults, UID parsing, and normalization", () => {
    assert.equal(CREATOR_TYPE_IDS.length, 7);
    assert.equal(CREATOR_TYPE_CATALOG.length, 7);

    const defaults = createDefaultCreatorTypeActions();
    for (const id of CREATOR_TYPE_IDS) {
        assert.equal(defaults[id], "badge");
    }

    const normalizedActions = normalizeCreatorTypeActions({
        marketing: "hide",
        ai_slop: "off",
        clickbait: "invalid-action",
        extra: "hide",
    });
    assert.equal(normalizedActions.marketing, "hide");
    assert.equal(normalizedActions.ai_slop, "off");
    assert.equal(normalizedActions.clickbait, "badge");
    assert.equal("extra" in normalizedActions, false);

    assert.equal(normalizeCreatorTypeMinVotes(undefined), 1);
    assert.equal(normalizeCreatorTypeMinVotes(0), 1);
    assert.equal(normalizeCreatorTypeMinVotes(-5), 1);
    assert.equal(normalizeCreatorTypeMinVotes(3.6), 4);
    assert.equal(normalizeCreatorTypeMinVotes(999), 100);

    assert.equal(normalizeCreatorUid(" 100001 "), "100001");
    assert.equal(normalizeCreatorUid(100002), "100002");
    assert.equal(normalizeCreatorUid("not-a-uid"), "");

    assert.deepEqual(parseCreatorLookupInput("https://space.bilibili.com/100001/video"), {
        id: "100001",
        name: "UID 100001",
    });
    assert.deepEqual(parseCreatorLookupInput("uid: 100002"), { id: "100002", name: "UID 100002" });
    assert.deepEqual(parseCreatorLookupInput("#100003"), { id: "100003", name: "UID 100003" });
    assert.deepEqual(parseCreatorLookupInput("100004"), { id: "100004", name: "UID 100004" });
    assert.equal(parseCreatorLookupInput("random text"), null);
});

test("local marks upsert/remove and effective mark consensus with minVotes and downvote suppression", () => {
    let local = upsertCreatorLocalMark([], {
        creatorId: "100001",
        creatorName: "Demo Farm",
        creatorType: "marketing",
        vote: 1,
        updatedAt: 1000,
    });
    local = upsertCreatorLocalMark(local, {
        creatorId: "100001",
        creatorName: "Demo Farm",
        creatorType: "clickbait",
        vote: -1,
        updatedAt: 2000,
    });
    assert.equal(local.length, 2);

    const serverMarks = normalizeCreatorTypeMarks([
        {
            UUID: "m-1",
            creatorId: "100001",
            creatorName: "Demo Farm",
            creatorType: "marketing",
            votes: 2,
            locked: 0,
            note: "",
            source: "cf-node",
            updatedAt: 1500,
        },
        {
            UUID: "m-2",
            creatorId: "100001",
            creatorName: "Demo Farm",
            creatorType: "clickbait",
            votes: 8,
            locked: 0,
            note: "",
            source: "cf-node",
            updatedAt: 1500,
        },
        {
            UUID: "m-3",
            creatorId: "100001",
            creatorName: "Demo Farm",
            creatorType: "ai_slop",
            votes: 2,
            locked: 0,
            note: "",
            source: "cf-node",
            updatedAt: 1500,
        },
        {
            UUID: "m-4",
            creatorId: "100001",
            creatorName: "Demo Farm",
            creatorType: "heavy_ad",
            votes: 5,
            locked: 0,
            note: "",
            source: "cf-node",
            updatedAt: 1500,
        },
    ]);

    // minVotes = 3:
    // - marketing: votes=2 < 3, BUT user marked (+1) -> included immediately!
    // - clickbait: votes=8 >= 3, BUT user downvoted (-1) -> suppressed locally!
    // - ai_slop: votes=2 < 3, no local vote -> filtered out!
    // - heavy_ad: votes=5 >= 3 -> included!
    const effective = getEffectiveCreatorMarks("100001", serverMarks, local, 3);
    assert.deepEqual(
        effective.map((m) => m.creatorType),
        ["heavy_ad", "marketing"]
    );
    assert.equal(effective[0].votes, 5);
    assert.equal(effective[1].localVote, 1);

    const afterRemove = removeCreatorLocalMark(local, "100001", "marketing");
    assert.equal(afterRemove.length, 1);
    assert.equal(normalizeCreatorLocalMarks(afterRemove)[0].creatorType, "clickbait");
});

test("evaluateCreatorTypesForUploader handles hide/badge/off modes, exempt allowlist, and master toggle", () => {
    const serverMarks = normalizeCreatorTypeMarks([
        {
            UUID: "m-1",
            creatorId: "200001",
            creatorName: "Slop Channel",
            creatorType: "ai_slop",
            votes: 4,
            locked: 0,
            note: "",
            source: "cf-node",
            updatedAt: 1000,
        },
        {
            UUID: "m-2",
            creatorId: "200001",
            creatorName: "Slop Channel",
            creatorType: "drama",
            votes: 3,
            locked: 0,
            note: "",
            source: "cf-node",
            updatedAt: 1000,
        },
    ]);

    const actions = {
        ...createDefaultCreatorTypeActions(),
        ai_slop: "hide",
        drama: "badge",
    };

    const hiddenEval = evaluateCreatorTypesForUploader("200001", serverMarks, {
        cleanerEnableCreatorTypes: true,
        cleanerCreatorTypeActions: actions,
        cleanerCreatorTypeMinVotes: 2,
    });
    assert.equal(hiddenEval.shouldHide, true);
    assert.equal(hiddenEval.isExempt, false);
    assert.equal(hiddenEval.hideMark?.creatorType, "ai_slop");
    assert.equal(hiddenEval.badgeMarks.length, 1);
    assert.equal(hiddenEval.badgeMarks[0].creatorType, "drama");

    // Personal exempt list prevents hiding while keeping badges visible
    const exemptEval = evaluateCreatorTypesForUploader("200001", serverMarks, {
        cleanerEnableCreatorTypes: true,
        cleanerCreatorTypeActions: actions,
        cleanerCreatorTypeMinVotes: 2,
        cleanerCreatorTypeAllowList: [{ id: "200001", name: "Slop Channel" }],
    });
    assert.equal(exemptEval.shouldHide, false);
    assert.equal(exemptEval.isExempt, true);
    assert.equal(exemptEval.hideMark, null);
    assert.deepEqual(
        exemptEval.badgeMarks.map((m) => m.creatorType),
        ["ai_slop", "drama"]
    );

    // Sub-feature switch off disables everything
    const offEval = evaluateCreatorTypesForUploader("200001", serverMarks, {
        enableCreatorCleaner: true,
        cleanerEnableCreatorTypes: false,
        cleanerCreatorTypeActions: actions,
    });
    assert.equal(offEval.shouldHide, false);
    assert.equal(offEval.badgeMarks.length, 0);

    // Unified Creator Cleaner master switch off also disables Creator Types
    const masterOffEval = evaluateCreatorTypesForUploader("200001", serverMarks, {
        enableCreatorCleaner: false,
        cleanerEnableCreatorTypes: true,
        cleanerCreatorTypeActions: actions,
    });
    assert.equal(masterOffEval.shouldHide, false);
    assert.equal(masterOffEval.badgeMarks.length, 0);

    // hasAnyCreatorTypeActionEnabled
    assert.equal(hasAnyCreatorTypeActionEnabled({ enableCreatorCleaner: true, cleanerEnableCreatorTypes: true }), true);
    assert.equal(hasAnyCreatorTypeActionEnabled({ enableCreatorCleaner: false, cleanerEnableCreatorTypes: true }), false);
    assert.equal(hasAnyCreatorTypeActionEnabled({ enableCreatorCleaner: true, cleanerEnableCreatorTypes: false }), false);
    assert.equal(
        hasAnyCreatorTypeActionEnabled({
            enableCreatorCleaner: true,
            cleanerEnableCreatorTypes: true,
            cleanerCreatorTypeActions: {
                marketing: "off",
                ai_slop: "off",
                clickbait: "off",
                reuploader: "off",
                heavy_ad: "off",
                drama: "off",
                nsfw_bait: "off",
            },
        }),
        false
    );
});

test("hidden items pipeline and 3-way settings merge support creator-types cleanly", () => {
    assert.ok(HIDDEN_CLEANER_GROUPS.includes("creator"));
    assert.equal(getHiddenItemCleanerGroup("content-creator-type"), "creator");

    const normalized = normalizeHiddenPageItems([
        {
            id: "ct-1",
            kind: "video",
            reason: "content-creator-type",
            label: "Synthetic clickbait video",
            creatorId: "300001",
            creatorName: "Demo Farm",
            creatorType: "ai_slop",
            creatorTypeVotes: 5,
        },
    ]);
    assert.equal(normalized.length, 1);
    assert.equal(normalized[0].creatorType, "ai_slop");
    assert.equal(normalized[0].creatorTypeVotes, 5);

    const grouped = groupHiddenPageItems(normalized);
    assert.equal(grouped.creator.length, 1);
    assert.equal(grouped.creator[0].id, "ct-1");

    // 3-way settings backup + item-level merge on cleanerCreatorTypeLocalMarks
    const base = extractPortableSettings((key) => {
        const map = {
            enableCreatorCleaner: true,
            cleanerEnableCreatorTypes: true,
            cleanerCreatorTypeMinVotes: 1,
            cleanerCreatorTypeActions: createDefaultCreatorTypeActions(),
            cleanerCreatorTypeLocalMarks: [
                { creatorId: "100001", creatorName: "Alpha", creatorType: "marketing", vote: 1, updatedAt: 100 },
            ],
            cleanerCreatorTypeAllowList: [],
        };
        return map[key];
    });
    const local = {
        ...base,
        cleanerCreatorTypeLocalMarks: [
            ...base.cleanerCreatorTypeLocalMarks,
            { creatorId: "100002", creatorName: "Beta", creatorType: "ai_slop", vote: 1, updatedAt: 200 },
        ],
    };
    const incoming = {
        ...base,
        cleanerCreatorTypeLocalMarks: [
            ...base.cleanerCreatorTypeLocalMarks,
            { creatorId: "100003", creatorName: "Gamma", creatorType: "clickbait", vote: -1, updatedAt: 300 },
        ],
    };
    const plan = computeThreeWayMerge({ base, local, incoming, defaults: base });
    const marksEntry = plan.entries.find((e) => e.key === "cleanerCreatorTypeLocalMarks");
    assert.ok(marksEntry, "cleanerCreatorTypeLocalMarks must appear in 3-way merge plan");
    assert.equal(marksEntry.status, "auto-merged");
    assert.equal(Array.isArray(marksEntry.mergedValue), true);
    assert.equal(marksEntry.mergedValue.length, 3);
});

test("Options, Popup, and Content script wire merged Creator Cleaner safely", () => {
    const optionsHtml = fs.readFileSync(path.join(REPO_ROOT, "public/options/options.html"), "utf8");
    const uiCleanerTs = fs.readFileSync(path.join(REPO_ROOT, "src/content/uiCleaner.ts"), "utf8");
    const popupBoxTsx = fs.readFileSync(path.join(REPO_ROOT, "src/popup/CreatorCleanerBox.tsx"), "utf8");
    const optionsCtrlTsx = fs.readFileSync(
        path.join(REPO_ROOT, "src/options/cleaner/CreatorTypesControl.tsx"),
        "utf8"
    );

    assert.ok(optionsHtml.includes('data-nav-group="creator-cleaner"'));
    assert.ok(optionsHtml.includes('data-module-toggle="creator-cleaner"'));
    assert.ok(optionsHtml.includes('data-tab-id="creator-types"'));
    assert.ok(optionsHtml.includes('data-tab-id="charging-rules"'));

    assert.ok(uiCleanerTs.includes("isCreatorBadgeMutationRecord"));
    assert.ok(uiCleanerTs.includes('pill.setAttribute("data-bc-ct-text"'));
    assert.ok(uiCleanerTs.includes("setupCreatorTypesMessageListener"));

    // Verify icon-only vote/remove buttons carry both data-bc-tip and aria-label
    assert.ok(popupBoxTsx.includes("data-bc-tip={upTip}"));
    assert.ok(popupBoxTsx.includes("data-bc-tip={downTip}"));
    assert.ok(optionsCtrlTsx.includes("data-bc-tip={upTip}"));
    assert.ok(optionsCtrlTsx.includes("data-bc-tip={downTip}"));
    assert.ok(optionsCtrlTsx.includes("data-bc-tip={removeTip}"));
});

test("serverConfig marks GET /api/creatorTypes as retryable read request", () => {
    assert.equal(isRetryableReadRequest("GET", "/api/creatorTypes"), true);
    assert.equal(isRetryableReadRequest("GET", "/api/creatorTypes?prefixes=abcd,1234"), true);
    assert.equal(isRetryableReadRequest("GET", "/api/creatorTypes?creatorId=100001"), true);
    assert.equal(isRetryableReadRequest("GET", "/api/creatorTypes/abcd"), true);
    assert.equal(isRetryableReadRequest("POST", "/api/creatorTypes"), false);
    assert.equal(isRetryableReadRequest("POST", "/api/voteOnCreatorType"), false);
});

