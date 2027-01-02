import * as React from "react";
import Config from "../../config";
import type { StorageChangesObject } from "../../config/config";
import {
    buildBilibiliSpaceUrl,
    normalizeChargingUpList,
    parseManualChargingEntry,
    toggleUploaderInChargingList,
} from "../../content/cleanerCore";
import {
    CREATOR_TYPE_CATALOG,
    CREATOR_TYPE_IDS,
    CreatorAllowEntry,
    CreatorLocalMarkEntry,
    CreatorTypeAction,
    CreatorTypeActionsMap,
    CreatorTypeId,
    CreatorTypeMark,
    getCreatorTypeMeta,
    isCreatorExemptFromTypeHiding,
    MAX_CREATOR_TYPE_VOTES,
    MIN_CREATOR_TYPE_VOTES,
    normalizeCreatorLocalMarks,
    normalizeCreatorTypeActions,
    normalizeCreatorTypeMinVotes,
    parseCreatorLookupInput,
    removeCreatorLocalMark,
    upsertCreatorLocalMark,
} from "../../content/creatorTypesCore";
import { fetchCreatorTypesByIds, submitCreatorTypes, voteOnCreatorType } from "../../requests/creatorTypes";
import { setUsername } from "../../requests/user";
import { translate as t } from "../../utils/i18n";

interface CreatorTypesControlProps {
    onToast: (message: string) => void;
}

const MIN_VOTE_PRESETS: readonly number[] = [1, 2, 3, 5, 10];
const ACTION_OPTIONS: readonly CreatorTypeAction[] = ["off", "badge", "hide"];

interface LookupFeedback {
    tone: "ok" | "warn" | "error";
    text: string;
}

function getActionLabel(action: CreatorTypeAction): string {
    if (action === "off") {
        return t("bcCreatorTypeActionOff", "Off");
    }
    if (action === "badge") {
        return t("bcCreatorTypeActionBadge", "Show Badge");
    }
    return t("bcCreatorTypeActionHide", "Hide Content");
}

export function CreatorTypesControl({ onToast }: CreatorTypesControlProps): JSX.Element {
    const [masterEnabled, setMasterEnabled] = React.useState<boolean>(
        () => Config.config?.enableCreatorCleaner !== false
    );
    const [subEnabled, setSubEnabled] = React.useState<boolean>(
        () => Config.config?.cleanerEnableCreatorTypes !== false
    );
    const [actions, setActions] = React.useState<CreatorTypeActionsMap>(() =>
        normalizeCreatorTypeActions(Config.config?.cleanerCreatorTypeActions)
    );
    const [minVotes, setMinVotes] = React.useState<number>(() =>
        normalizeCreatorTypeMinVotes(Config.config?.cleanerCreatorTypeMinVotes)
    );
    const [localMarks, setLocalMarks] = React.useState<CreatorLocalMarkEntry[]>(() =>
        normalizeCreatorLocalMarks(Config.config?.cleanerCreatorTypeLocalMarks)
    );
    const [allowList, setAllowList] = React.useState<CreatorAllowEntry[]>(() =>
        normalizeChargingUpList(Config.config?.cleanerCreatorTypeAllowList)
    );

    const [lookupInput, setLookupInput] = React.useState<string>("");
    const [lookupNameInput, setLookupNameInput] = React.useState<string>("");
    const [lookupCreator, setLookupCreator] = React.useState<{ id: string; name: string } | null>(null);
    const [serverMarks, setServerMarks] = React.useState<CreatorTypeMark[]>([]);
    const [lookupLoading, setLookupLoading] = React.useState<boolean>(false);
    const [busyKey, setBusyKey] = React.useState<string | null>(null);
    const [lookupFeedback, setLookupFeedback] = React.useState<LookupFeedback | null>(null);
    const [needsUsernameForType, setNeedsUsernameForType] = React.useState<CreatorTypeId | null>(null);
    const [usernameDraft, setUsernameDraft] = React.useState<string>("");
    const [savingUsername, setSavingUsername] = React.useState<boolean>(false);
    const [exemptDraft, setExemptDraft] = React.useState<string>("");

    const enabled = masterEnabled && subEnabled;

    React.useEffect(() => {
        const syncFromConfig = (changes?: StorageChangesObject) => {
            if (
                changes &&
                !("enableCreatorCleaner" in changes) &&
                !("cleanerEnableCreatorTypes" in changes) &&
                !("cleanerCreatorTypeActions" in changes) &&
                !("cleanerCreatorTypeMinVotes" in changes) &&
                !("cleanerCreatorTypeLocalMarks" in changes) &&
                !("cleanerCreatorTypeAllowList" in changes)
            ) {
                return;
            }
            if (!Config.config) {
                return;
            }
            setMasterEnabled(Config.config.enableCreatorCleaner !== false);
            setSubEnabled(Config.config.cleanerEnableCreatorTypes !== false);
            setActions(normalizeCreatorTypeActions(Config.config.cleanerCreatorTypeActions));
            setMinVotes(normalizeCreatorTypeMinVotes(Config.config.cleanerCreatorTypeMinVotes));
            setLocalMarks(normalizeCreatorLocalMarks(Config.config.cleanerCreatorTypeLocalMarks));
            setAllowList(normalizeChargingUpList(Config.config.cleanerCreatorTypeAllowList));
        };

        Config.configSyncListeners.push(syncFromConfig);
        return () => {
            const idx = Config.configSyncListeners.indexOf(syncFromConfig);
            if (idx >= 0) {
                Config.configSyncListeners.splice(idx, 1);
            }
        };
    }, []);

    const persistActions = React.useCallback(
        (next: CreatorTypeActionsMap) => {
            setActions(next);
            if (Config.config) {
                Config.config.cleanerCreatorTypeActions = next;
            }
            onToast(t("bcToastSaved", "Settings saved"));
        },
        [onToast]
    );

    const handleChangeAction = React.useCallback(
        (typeId: CreatorTypeId, action: CreatorTypeAction) => {
            const next: CreatorTypeActionsMap = { ...actions, [typeId]: action };
            persistActions(next);
        },
        [actions, persistActions]
    );

    const handleSetAllActions = React.useCallback(
        (action: CreatorTypeAction) => {
            const next: CreatorTypeActionsMap = { ...actions };
            for (let i = 0; i < CREATOR_TYPE_IDS.length; i++) {
                next[CREATOR_TYPE_IDS[i]] = action;
            }
            persistActions(next);
        },
        [actions, persistActions]
    );

    const handleSetMinVotes = React.useCallback(
        (raw: number) => {
            const next = normalizeCreatorTypeMinVotes(raw);
            setMinVotes(next);
            if (Config.config) {
                Config.config.cleanerCreatorTypeMinVotes = next;
            }
            onToast(t("bcToastSaved", "Settings saved"));
        },
        [onToast]
    );

    const persistLocalMarks = React.useCallback((next: CreatorLocalMarkEntry[]) => {
        setLocalMarks(next);
        if (Config.config) {
            Config.config.cleanerCreatorTypeLocalMarks = next;
        }
    }, []);

    const persistAllowList = React.useCallback((next: CreatorAllowEntry[]) => {
        setAllowList(next);
        if (Config.config) {
            Config.config.cleanerCreatorTypeAllowList = next;
        }
    }, []);

    const refreshLookupCreator = React.useCallback(async (creatorId: string, preferredName: string) => {
        setLookupLoading(true);
        const fetched = await fetchCreatorTypesByIds([creatorId], true);
        const marks = Array.isArray(fetched[creatorId]) ? fetched[creatorId] : [];
        const serverName = marks.find((m) => m.creatorName)?.creatorName || "";
        setServerMarks(marks);
        setLookupCreator({
            id: creatorId,
            name: preferredName.trim() || serverName || `UID ${creatorId}`,
        });
        setLookupLoading(false);
    }, []);

    const handleLookupSubmit = React.useCallback(
        async (event: React.FormEvent) => {
            event.preventDefault();
            setLookupFeedback(null);
            setNeedsUsernameForType(null);
            const parsed = parseCreatorLookupInput(lookupInput);
            if (!parsed) {
                setLookupFeedback({
                    tone: "error",
                    text: t(
                        "bcCreatorTypeLookupInvalid",
                        "Enter a valid numeric Bilibili UID or space.bilibili.com URL."
                    ),
                });
                return;
            }
            await refreshLookupCreator(parsed.id, lookupNameInput);
        },
        [lookupInput, lookupNameInput, refreshLookupCreator]
    );

    const lookupLocalVoteByType = React.useMemo(() => {
        const map = new Map<CreatorTypeId, 1 | -1>();
        if (!lookupCreator) {
            return map;
        }
        for (let i = 0; i < localMarks.length; i++) {
            const entry = localMarks[i];
            if (entry.creatorId === lookupCreator.id) {
                map.set(entry.creatorType, entry.vote);
            }
        }
        return map;
    }, [localMarks, lookupCreator]);

    const lookupServerMarkByType = React.useMemo(() => {
        const map = new Map<CreatorTypeId, CreatorTypeMark>();
        for (let i = 0; i < serverMarks.length; i++) {
            map.set(serverMarks[i].creatorType, serverMarks[i]);
        }
        return map;
    }, [serverMarks]);

    const lookupMarkRows = React.useMemo(() => {
        if (!lookupCreator) {
            return [];
        }
        const rows: Array<{
            typeId: CreatorTypeId;
            markId?: string;
            votes: number;
            localVote: 1 | -1 | 0;
        }> = [];
        const seen = new Set<CreatorTypeId>();
        for (let i = 0; i < serverMarks.length; i++) {
            const mark = serverMarks[i];
            seen.add(mark.creatorType);
            rows.push({
                typeId: mark.creatorType,
                markId: mark.UUID || mark.id,
                votes: mark.votes,
                localVote: lookupLocalVoteByType.get(mark.creatorType) ?? 0,
            });
        }
        for (const [typeId, vote] of lookupLocalVoteByType.entries()) {
            if (seen.has(typeId)) {
                continue;
            }
            rows.push({
                typeId,
                votes: vote > 0 ? 1 : 0,
                localVote: vote,
            });
        }
        return rows;
    }, [lookupCreator, lookupLocalVoteByType, serverMarks]);

    const submitTypeForLookup = React.useCallback(
        async (creator: { id: string; name: string }, typeId: CreatorTypeId) => {
            setBusyKey(`mark:${typeId}`);
            setLookupFeedback(null);
            const resp = await submitCreatorTypes({
                creatorId: creator.id,
                creatorName: creator.name,
                types: [typeId],
            });
            setBusyKey(null);
            if (resp.ok) {
                setNeedsUsernameForType(null);
                setLookupFeedback({
                    tone: "ok",
                    text: t("bcCreatorTypeSharedOk", "Saved and shared with the community."),
                });
                onToast(t("bcCreatorTypeSharedOk", "Saved and shared with the community."));
                await refreshLookupCreator(creator.id, creator.name);
                return;
            }
            if (resp.code === "USERNAME_REQUIRED") {
                setNeedsUsernameForType(typeId);
                setLookupFeedback({
                    tone: "warn",
                    text: t(
                        "bcCreatorTypeUsernameRequired",
                        "Saved locally. Set a community nickname to share with other users."
                    ),
                });
                return;
            }
            setLookupFeedback({
                tone: "warn",
                text:
                    resp.error ||
                    t("bcCreatorTypeLocalFallback", "Saved locally. Could not sync with the server right now."),
            });
        },
        [onToast, refreshLookupCreator]
    );

    const handleToggleLookupChip = React.useCallback(
        async (typeId: CreatorTypeId) => {
            if (!lookupCreator || busyKey) {
                return;
            }
            const currentVote = lookupLocalVoteByType.get(typeId) ?? 0;
            const existingServer = lookupServerMarkByType.get(typeId);

            if (currentVote === 1) {
                persistLocalMarks(removeCreatorLocalMark(localMarks, lookupCreator.id, typeId));
                if (existingServer) {
                    setBusyKey(`vote:${typeId}`);
                    await voteOnCreatorType({
                        markId: existingServer.UUID || existingServer.id,
                        creatorId: lookupCreator.id,
                        creatorType: typeId,
                        voteType: 20,
                    });
                    setBusyKey(null);
                    await refreshLookupCreator(lookupCreator.id, lookupCreator.name);
                }
                setLookupFeedback({
                    tone: "ok",
                    text: t("bcCreatorTypeVoteUndone", "Removed your mark."),
                });
                return;
            }

            persistLocalMarks(
                upsertCreatorLocalMark(localMarks, {
                    creatorId: lookupCreator.id,
                    creatorName: lookupCreator.name,
                    creatorType: typeId,
                    vote: 1,
                    updatedAt: Date.now(),
                })
            );
            await submitTypeForLookup(lookupCreator, typeId);
        },
        [
            busyKey,
            localMarks,
            lookupCreator,
            lookupLocalVoteByType,
            lookupServerMarkByType,
            persistLocalMarks,
            refreshLookupCreator,
            submitTypeForLookup,
        ]
    );

    const handleVoteLookupRow = React.useCallback(
        async (typeId: CreatorTypeId, desired: 1 | -1) => {
            if (!lookupCreator || busyKey) {
                return;
            }
            const currentVote = lookupLocalVoteByType.get(typeId) ?? 0;
            const existingServer = lookupServerMarkByType.get(typeId);
            if (currentVote === desired) {
                persistLocalMarks(removeCreatorLocalMark(localMarks, lookupCreator.id, typeId));
                if (existingServer) {
                    setBusyKey(`vote:${typeId}`);
                    await voteOnCreatorType({
                        markId: existingServer.UUID || existingServer.id,
                        creatorId: lookupCreator.id,
                        creatorType: typeId,
                        voteType: 20,
                    });
                    setBusyKey(null);
                    await refreshLookupCreator(lookupCreator.id, lookupCreator.name);
                }
                setLookupFeedback({
                    tone: "ok",
                    text: t("bcCreatorTypeVoteUndone", "Vote removed."),
                });
                return;
            }

            persistLocalMarks(
                upsertCreatorLocalMark(localMarks, {
                    creatorId: lookupCreator.id,
                    creatorName: lookupCreator.name,
                    creatorType: typeId,
                    vote: desired,
                    updatedAt: Date.now(),
                })
            );
            if (existingServer) {
                setBusyKey(`vote:${typeId}`);
                const resp = await voteOnCreatorType({
                    markId: existingServer.UUID || existingServer.id,
                    creatorId: lookupCreator.id,
                    creatorType: typeId,
                    voteType: desired === 1 ? 1 : 0,
                });
                setBusyKey(null);
                if (resp.ok) {
                    setLookupFeedback({
                        tone: "ok",
                        text:
                            desired === 1
                                ? t("bcCreatorTypeUpvoted", "Upvoted mark.")
                                : t("bcCreatorTypeDownvoted", "Downvoted and suppressed locally."),
                    });
                    await refreshLookupCreator(lookupCreator.id, lookupCreator.name);
                } else {
                    setLookupFeedback({
                        tone: "warn",
                        text:
                            resp.error ||
                            t("bcCreatorTypeLocalFallback", "Saved locally. Could not sync with the server right now."),
                    });
                }
            } else if (desired === 1) {
                await submitTypeForLookup(lookupCreator, typeId);
            }
        },
        [
            busyKey,
            localMarks,
            lookupCreator,
            lookupLocalVoteByType,
            lookupServerMarkByType,
            persistLocalMarks,
            refreshLookupCreator,
            submitTypeForLookup,
        ]
    );

    const handleSaveUsername = React.useCallback(
        async (event: React.FormEvent) => {
            event.preventDefault();
            const clean = usernameDraft.trim();
            if (!clean || savingUsername) {
                return;
            }
            setSavingUsername(true);
            const resp = await setUsername(clean);
            setSavingUsername(false);
            if (!resp.ok) {
                setLookupFeedback({
                    tone: "error",
                    text: t("bcCreatorTypeUsernameFailed", "Could not save nickname. Please try another name."),
                });
                return;
            }
            setUsernameDraft("");
            const pendingType = needsUsernameForType;
            setNeedsUsernameForType(null);
            if (pendingType && lookupCreator) {
                await submitTypeForLookup(lookupCreator, pendingType);
            } else {
                onToast(t("bcCreatorTypeUsernameSaved", "Nickname saved."));
            }
        },
        [lookupCreator, needsUsernameForType, onToast, savingUsername, submitTypeForLookup, usernameDraft]
    );

    const handleRemoveSavedLocalMark = React.useCallback(
        async (entry: CreatorLocalMarkEntry) => {
            persistLocalMarks(removeCreatorLocalMark(localMarks, entry.creatorId, entry.creatorType));
            void voteOnCreatorType({
                creatorId: entry.creatorId,
                creatorType: entry.creatorType,
                voteType: 20,
            });
            onToast(t("bcCreatorTypeVoteUndone", "Removed your mark."));
            if (lookupCreator && lookupCreator.id === entry.creatorId) {
                await refreshLookupCreator(lookupCreator.id, lookupCreator.name);
            }
        },
        [localMarks, lookupCreator, onToast, persistLocalMarks, refreshLookupCreator]
    );

    const handleAddExempt = React.useCallback(
        (event: React.FormEvent) => {
            event.preventDefault();
            const parsed = parseManualChargingEntry(exemptDraft);
            if (!parsed || !parsed.id) {
                return;
            }
            if (!isCreatorExemptFromTypeHiding(parsed.id, allowList)) {
                persistAllowList(toggleUploaderInChargingList(allowList, parsed).list);
                onToast(t("bcToastSaved", "Settings saved"));
            }
            setExemptDraft("");
        },
        [allowList, exemptDraft, onToast, persistAllowList]
    );

    const handleRemoveExempt = React.useCallback(
        (entry: CreatorAllowEntry) => {
            persistAllowList(toggleUploaderInChargingList(allowList, entry).list);
            onToast(t("bcToastSaved", "Settings saved"));
        },
        [allowList, onToast, persistAllowList]
    );

    const hideCount = CREATOR_TYPE_IDS.filter((id) => actions[id] === "hide").length;
    const badgeCount = CREATOR_TYPE_IDS.filter((id) => actions[id] === "badge").length;

    const handleToggleSubEnabled = React.useCallback(
        (checked: boolean) => {
            setSubEnabled(checked);
            if (Config.config) {
                Config.config.cleanerEnableCreatorTypes = checked;
            }
            onToast(t("bcToastSaved", "Settings saved"));
        },
        [onToast]
    );

    return (
        <div className={`bc-card-list bc-ct-stack ${!enabled ? "bc-ct-disabled" : ""}`}>
            <div className="bc-card bc-ct-card" data-cleaner-key="cleanerCreatorTypeActions">
                <div className="bc-card-row">
                    <div className="bc-card-copy">
                        <div className="bc-card-title-row">
                            <span className="bc-card-title">
                                {t("bcCreatorTypesActionsTitle", "Community Creator Type Actions")}
                            </span>
                            <span className="bc-badge">
                                {t(
                                    "bcCreatorTypesActionsSummary",
                                    `${hideCount} hide · ${badgeCount} badge`,
                                    [String(hideCount), String(badgeCount)]
                                )}
                            </span>
                        </div>
                        <div className="bc-card-desc">
                            {t(
                                "bcCreatorTypesActionsDesc",
                                "Choose whether each community-marked creator type is hidden, labeled with an inline badge, or ignored across feeds, search, and dynamics."
                            )}
                        </div>
                    </div>
                    <div className="bc-ct-quick-actions">
                        <button
                            type="button"
                            className="bc-ghost-btn"
                            disabled={!enabled}
                            onClick={() => handleSetAllActions("badge")}
                        >
                            {t("bcCreatorTypesAllBadge", "All Badge")}
                        </button>
                        <button
                            type="button"
                            className="bc-ghost-btn"
                            disabled={!enabled}
                            onClick={() => handleSetAllActions("off")}
                        >
                            {t("bcCreatorTypesAllOff", "All Off")}
                        </button>
                        <label className="switch bc-switch">
                            <input
                                type="checkbox"
                                aria-label={t("bcToggleCreatorTypesFeature", "Enable Creator Types")}
                                checked={subEnabled}
                                disabled={!masterEnabled}
                                onChange={(e) => handleToggleSubEnabled(e.target.checked)}
                            />
                            <span className="slider round" />
                        </label>
                    </div>
                </div>

                <div className="bc-ct-matrix">
                    {CREATOR_TYPE_CATALOG.map((meta) => {
                        const currentAction = actions[meta.id];
                        return (
                            <div key={meta.id} className="bc-ct-row" data-creator-type-setting={meta.id}>
                                <div className="bc-ct-row-info">
                                    <div className="bc-ct-row-title">
                                        <span
                                            className="bc-ct-dot"
                                            style={{ backgroundColor: meta.color }}
                                            aria-hidden="true"
                                        />
                                        <span>{t(meta.labelKey, meta.defaultLabel)}</span>
                                    </div>
                                    <div className="bc-ct-row-desc">{t(meta.descKey, meta.defaultDesc)}</div>
                                </div>
                                <div
                                    className="bc-segmented bc-ct-segmented"
                                    role="radiogroup"
                                    aria-label={t(meta.labelKey, meta.defaultLabel)}
                                >
                                    {ACTION_OPTIONS.map((opt) => {
                                        const active = currentAction === opt;
                                        return (
                                            <button
                                                key={opt}
                                                type="button"
                                                role="radio"
                                                aria-checked={active}
                                                data-action-option={opt}
                                                className={`bc-seg-btn ${active ? "bc-seg-btn-active" : ""} ${
                                                    active && opt === "hide" ? "bc-ct-seg-hide" : ""
                                                } ${active && opt === "off" ? "bc-ct-seg-off" : ""}`}
                                                onClick={() => handleChangeAction(meta.id, opt)}
                                            >
                                                {getActionLabel(opt)}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            <div className="bc-card bc-ct-card" data-cleaner-key="cleanerCreatorTypeMinVotes">
                <div className="bc-card-row">
                    <div className="bc-card-copy">
                        <div className="bc-card-title-row">
                            <span className="bc-card-title">
                                {t("bcCreatorTypeMinVotesTitle", "Minimum Community Votes")}
                            </span>
                            <span className="bc-badge">{`+${minVotes}`}</span>
                        </div>
                        <div className="bc-card-desc">
                            {t(
                                "bcCreatorTypeMinVotesDesc",
                                "Require at least this many net community votes before acting on another user's mark. Your own marks apply immediately and explicit downvotes suppress marks locally."
                            )}
                        </div>
                    </div>
                </div>
                <div className="bc-ct-threshold-bar">
                    <div className="bc-chip-row">
                        {MIN_VOTE_PRESETS.map((preset) => (
                            <button
                                key={preset}
                                type="button"
                                className={`bc-chip-btn ${minVotes === preset ? "bc-chip-btn-active" : ""}`}
                                onClick={() => handleSetMinVotes(preset)}
                            >
                                {`+${preset}`}
                            </button>
                        ))}
                    </div>
                    <label className="bc-ct-number-wrap">
                        <span className="bc-ct-number-label">
                            {t("bcCreatorTypeMinVotesCustom", "Custom")}
                        </span>
                        <input
                            type="number"
                            className="bc-number-input bc-ct-number-input"
                            min={MIN_CREATOR_TYPE_VOTES}
                            max={MAX_CREATOR_TYPE_VOTES}
                            value={minVotes}
                            onChange={(e) => {
                                const parsed = Number(e.target.value);
                                if (Number.isFinite(parsed) && parsed >= MIN_CREATOR_TYPE_VOTES) {
                                    handleSetMinVotes(parsed);
                                }
                            }}
                        />
                    </label>
                </div>
            </div>

            <div className="bc-card bc-ct-card">
                <div className="bc-card-row">
                    <div className="bc-card-copy">
                        <div className="bc-card-title-row">
                            <span className="bc-card-title">
                                {t("bcCreatorTypeLookupTitle", "Look Up & Mark a Creator")}
                            </span>
                            <span className="bc-badge">{t("bcCreatorTypeSharedBadge", "Community Shared")}</span>
                        </div>
                        <div className="bc-card-desc">
                            {t(
                                "bcCreatorTypeLookupDesc",
                                "Paste a Bilibili Space URL or UID to inspect community marks, vote on accuracy, or share new creator type tags."
                            )}
                        </div>
                    </div>
                </div>

                <div className="bc-ct-lookup-body">
                    <form
                        className="bc-charging-form"
                        onSubmit={(event) => {
                            void handleLookupSubmit(event);
                        }}
                    >
                        <input
                            type="text"
                            className="bc-text-input"
                            value={lookupInput}
                            onChange={(e) => setLookupInput(e.target.value)}
                            placeholder={t(
                                "bcCreatorTypeLookupPlaceholder",
                                "UID or space.bilibili.com/123456"
                            )}
                        />
                        <input
                            type="text"
                            className="bc-text-input bc-ct-name-input"
                            value={lookupNameInput}
                            onChange={(e) => setLookupNameInput(e.target.value)}
                            placeholder={t("bcCreatorTypeNameOptional", "Creator name (optional)")}
                            maxLength={80}
                        />
                        <button type="submit" className="bc-add-btn" disabled={!lookupInput.trim() || lookupLoading}>
                            {lookupLoading
                                ? t("bcCreatorTypeSearching", "Checking...")
                                : t("bcCreatorTypeLookupBtn", "Look Up")}
                        </button>
                    </form>

                    {lookupCreator && (
                        <div className="bc-ct-lookup-result" data-lookup-creator-id={lookupCreator.id}>
                            <div className="bc-ct-lookup-header">
                                <div className="bc-ct-lookup-identity">
                                    <a
                                        className="bc-ct-creator-link"
                                        href={buildBilibiliSpaceUrl(lookupCreator.id) ?? "#"}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        {lookupCreator.name}
                                    </a>
                                    <span className="bc-ct-uid">UID {lookupCreator.id}</span>
                                </div>
                                <button
                                    type="button"
                                    className="bc-ghost-btn"
                                    onClick={() => {
                                        persistAllowList(toggleUploaderInChargingList(allowList, lookupCreator).list);
                                        onToast(t("bcToastSaved", "Settings saved"));
                                    }}
                                >
                                    {isCreatorExemptFromTypeHiding(lookupCreator.id, allowList)
                                        ? t("bcCreatorTypeExemptRemoveBtn", "Remove Exempt")
                                        : t("bcCreatorTypeExemptAddBtn", "Add to Exempt List")}
                                </button>
                            </div>

                            {lookupMarkRows.length > 0 ? (
                                <div className="bc-ct-votes-list">
                                    {lookupMarkRows.map((row) => {
                                        const meta = getCreatorTypeMeta(row.typeId);
                                        const upActive = row.localVote === 1;
                                        const downActive = row.localVote === -1;
                                        const upTip = upActive
                                            ? t("bcCreatorTypeUndoVoteTip", "Remove your vote")
                                            : t("bcCreatorTypeUpvoteTip", "Agree (+1)");
                                        const downTip = downActive
                                            ? t("bcCreatorTypeUndoVoteTip", "Remove your vote")
                                            : t("bcCreatorTypeDownvoteTip", "Disagree (-1)");
                                        const isBusy =
                                            busyKey === `vote:${row.typeId}` || busyKey === `mark:${row.typeId}`;
                                        return (
                                            <div
                                                key={row.typeId}
                                                className={`bc-ct-vote-row ${downActive ? "is-suppressed" : ""}`}
                                            >
                                                <div className="bc-ct-vote-main">
                                                    <span
                                                        className="bc-ct-dot"
                                                        style={{ backgroundColor: meta.color }}
                                                        aria-hidden="true"
                                                    />
                                                    <span className="bc-ct-vote-label">
                                                        {t(meta.labelKey, meta.defaultLabel)}
                                                    </span>
                                                    <span className="bc-ct-score">
                                                        {row.votes >= 0 ? `+${row.votes}` : String(row.votes)}
                                                    </span>
                                                </div>
                                                <div className="bc-ct-vote-btns">
                                                    <button
                                                        type="button"
                                                        className={`bc-rule-icon-btn bc-ct-vote-btn ${
                                                            upActive ? "is-up" : ""
                                                        }`}
                                                        data-bc-tip={upTip}
                                                        aria-label={upTip}
                                                        aria-pressed={upActive}
                                                        disabled={isBusy}
                                                        onClick={() => {
                                                            void handleVoteLookupRow(row.typeId, 1);
                                                        }}
                                                    >
                                                        <svg
                                                            viewBox="0 0 16 16"
                                                            width="13"
                                                            height="13"
                                                            fill="none"
                                                            aria-hidden="true"
                                                        >
                                                            <path
                                                                d="M8 3.2L12.6 8.4H9.6V13H6.4V8.4H3.4L8 3.2Z"
                                                                stroke="currentColor"
                                                                strokeWidth="1.4"
                                                                strokeLinejoin="round"
                                                            />
                                                        </svg>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={`bc-rule-icon-btn bc-ct-vote-btn ${
                                                            downActive ? "is-down" : ""
                                                        }`}
                                                        data-bc-tip={downTip}
                                                        data-bc-tip-align="right"
                                                        aria-label={downTip}
                                                        aria-pressed={downActive}
                                                        disabled={isBusy}
                                                        onClick={() => {
                                                            void handleVoteLookupRow(row.typeId, -1);
                                                        }}
                                                    >
                                                        <svg
                                                            viewBox="0 0 16 16"
                                                            width="13"
                                                            height="13"
                                                            fill="none"
                                                            aria-hidden="true"
                                                        >
                                                            <path
                                                                d="M8 12.8L3.4 7.6H6.4V3H9.6V7.6H12.6L8 12.8Z"
                                                                stroke="currentColor"
                                                                strokeWidth="1.4"
                                                                strokeLinejoin="round"
                                                            />
                                                        </svg>
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="bc-ct-empty-note">
                                    {t(
                                        "bcCreatorTypeLookupNoMarks",
                                        "No community marks for this creator yet. Click any type below to share a mark."
                                    )}
                                </div>
                            )}

                            <div className="bc-ct-chip-picker">
                                {CREATOR_TYPE_CATALOG.map((meta) => {
                                    const marked = lookupLocalVoteByType.get(meta.id) === 1;
                                    const hasServer = lookupServerMarkByType.has(meta.id);
                                    const isBusy =
                                        busyKey === `mark:${meta.id}` || busyKey === `vote:${meta.id}`;
                                    return (
                                        <button
                                            key={meta.id}
                                            type="button"
                                            className={`bc-ct-chip ${marked ? "is-marked" : ""} ${
                                                !marked && hasServer ? "has-community" : ""
                                            }`}
                                            data-lookup-type-chip={meta.id}
                                            aria-pressed={marked}
                                            disabled={isBusy}
                                            onClick={() => {
                                                void handleToggleLookupChip(meta.id);
                                            }}
                                            title={t(meta.descKey, meta.defaultDesc)}
                                        >
                                            <span
                                                className="bc-ct-dot"
                                                style={{ backgroundColor: meta.color }}
                                                aria-hidden="true"
                                            />
                                            <span>{t(meta.labelKey, meta.defaultLabel)}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {needsUsernameForType && (
                        <form
                            className="bc-charging-form bc-ct-username-form"
                            onSubmit={(event) => {
                                void handleSaveUsername(event);
                            }}
                        >
                            <input
                                type="text"
                                className="bc-text-input"
                                value={usernameDraft}
                                onChange={(e) => setUsernameDraft(e.target.value)}
                                placeholder={t("bcCreatorTypeUsernamePlaceholder", "Enter a community nickname...")}
                                maxLength={40}
                            />
                            <button
                                type="submit"
                                className="bc-add-btn"
                                disabled={!usernameDraft.trim() || savingUsername}
                            >
                                {t("bcCreatorTypeUsernameSaveShare", "Save & Share")}
                            </button>
                        </form>
                    )}

                    {lookupFeedback && (
                        <div className={`bc-ct-feedback is-${lookupFeedback.tone}`} role="status">
                            {lookupFeedback.text}
                        </div>
                    )}
                </div>
            </div>

            <div className="bc-card bc-ct-card" data-cleaner-key="cleanerCreatorTypeLocalMarks">
                <div className="bc-card-row">
                    <div className="bc-card-copy">
                        <div className="bc-card-title-row">
                            <span className="bc-card-title">
                                {t("bcCreatorTypeYourMarksTitle", "Your Marked & Voted Creators")}
                            </span>
                            <span className="bc-badge">{String(localMarks.length)}</span>
                        </div>
                        <div className="bc-card-desc">
                            {t(
                                "bcCreatorTypeYourMarksDesc",
                                "Marks you upvoted apply immediately locally; marks you downvoted are suppressed locally even if other users voted for them."
                            )}
                        </div>
                    </div>
                </div>
                <div className="bc-ct-list-body">
                    {localMarks.length === 0 ? (
                        <div className="bc-ct-empty-note">
                            {t("bcCreatorTypeYourMarksEmpty", "You have not marked or voted on any creators yet.")}
                        </div>
                    ) : (
                        <div className="bc-ct-saved-list">
                            {localMarks.map((entry) => {
                                const meta = getCreatorTypeMeta(entry.creatorType);
                                const spaceUrl = buildBilibiliSpaceUrl(entry.creatorId);
                                const removeTip = t("bcCreatorTypeUndoVoteTip", "Remove your vote");
                                return (
                                    <div
                                        key={`${entry.creatorId}|${entry.creatorType}`}
                                        className="bc-ct-saved-item"
                                    >
                                        <div className="bc-ct-saved-main">
                                            {spaceUrl ? (
                                                <a
                                                    className="bc-ct-creator-link"
                                                    href={spaceUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    {entry.creatorName}
                                                </a>
                                            ) : (
                                                <span className="bc-ct-creator-link">{entry.creatorName}</span>
                                            )}
                                            <span className="bc-ct-uid">UID {entry.creatorId}</span>
                                            <span className="bc-ct-tag-pill">
                                                <span
                                                    className="bc-ct-dot"
                                                    style={{ backgroundColor: meta.color }}
                                                    aria-hidden="true"
                                                />
                                                <span>{t(meta.labelKey, meta.defaultLabel)}</span>
                                            </span>
                                            <span
                                                className={`bc-ct-vote-pill ${
                                                    entry.vote === 1 ? "is-up" : "is-down"
                                                }`}
                                            >
                                                {entry.vote === 1
                                                    ? t("bcCreatorTypeLocalUp", "Marked (+1)")
                                                    : t("bcCreatorTypeLocalDown", "Suppressed (-1)")}
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            className="bc-rule-icon-btn bc-rule-icon-btn-danger"
                                            data-bc-tip={removeTip}
                                            data-bc-tip-align="right"
                                            aria-label={removeTip}
                                            onClick={() => {
                                                void handleRemoveSavedLocalMark(entry);
                                            }}
                                        >
                                            <svg
                                                viewBox="0 0 16 16"
                                                width="13"
                                                height="13"
                                                fill="none"
                                                aria-hidden="true"
                                            >
                                                <path
                                                    d="M4 4l8 8M12 4l-8 8"
                                                    stroke="currentColor"
                                                    strokeWidth="1.6"
                                                    strokeLinecap="round"
                                                />
                                            </svg>
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            <div className="bc-card bc-ct-card" data-cleaner-key="cleanerCreatorTypeAllowList">
                <div className="bc-card-row">
                    <div className="bc-card-copy">
                        <div className="bc-card-title-row">
                            <span className="bc-card-title">
                                {t("bcCreatorTypeExemptListTitle", "Personal Exempt Creators")}
                            </span>
                            <span className="bc-badge">{String(allowList.length)}</span>
                        </div>
                        <div className="bc-card-desc">
                            {t(
                                "bcCreatorTypeExemptListDesc",
                                "Creators in this list will never have their videos or dynamic posts hidden by Creator Types (inline badges can still show)."
                            )}
                        </div>
                    </div>
                </div>
                <div className="bc-ct-list-body">
                    <form className="bc-charging-form" onSubmit={handleAddExempt}>
                        <input
                            type="text"
                            className="bc-text-input"
                            value={exemptDraft}
                            onChange={(e) => setExemptDraft(e.target.value)}
                            placeholder={t(
                                "bcCreatorTypeExemptPlaceholder",
                                "Add UID or space.bilibili.com/123456 to exempt..."
                            )}
                        />
                        <button type="submit" className="bc-add-btn" disabled={!exemptDraft.trim()}>
                            {t("bcAdd", "Add")}
                        </button>
                    </form>
                    {allowList.length === 0 ? (
                        <div className="bc-ct-empty-note">
                            {t("bcCreatorTypeExemptEmpty", "No exempt creators added.")}
                        </div>
                    ) : (
                        <div className="bc-charging-chips">
                            {allowList.map((entry) => {
                                const spaceUrl = buildBilibiliSpaceUrl(entry.id);
                                const removeLabel = t("bcCreatorTypeExemptRemoveTip", "Remove from exempt list");
                                return (
                                    <span key={entry.id || entry.name} className="bc-charging-chip">
                                        {spaceUrl ? (
                                            <a
                                                className="bc-charging-chip-link"
                                                href={spaceUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {entry.name}
                                            </a>
                                        ) : (
                                            <span>{entry.name}</span>
                                        )}
                                        {entry.id && entry.name !== `UID ${entry.id}` && (
                                            <span className="bc-charging-chip-uid">UID {entry.id}</span>
                                        )}
                                        <button
                                            type="button"
                                            className="bc-charging-chip-remove"
                                            data-bc-tip={removeLabel}
                                            aria-label={removeLabel}
                                            onClick={() => handleRemoveExempt(entry)}
                                        >
                                            ×
                                        </button>
                                    </span>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
