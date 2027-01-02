import * as React from "react";
import Config from "../config";
import type { StorageChangesObject } from "../config/config";
import { HiddenPageItem, normalizeChargingUpList, toggleUploaderInChargingList } from "../content/cleanerCore";
import {
    CREATOR_TYPE_CATALOG,
    CreatorAllowEntry,
    CreatorLocalMarkEntry,
    CreatorTypeId,
    CreatorTypeMark,
    getCreatorTypeMeta,
    isCreatorExemptFromTypeHiding,
    normalizeCreatorLocalMarks,
    normalizeCreatorUid,
    removeCreatorLocalMark,
    upsertCreatorLocalMark,
} from "../content/creatorTypesCore";
import type { Message } from "../messageTypes";
import { fetchCreatorTypesByIds, submitCreatorTypes, voteOnCreatorType } from "../requests/creatorTypes";
import { setUsername } from "../requests/user";
import { translate as t } from "../utils/i18n";
import { CleanerCardHeader, getCleanerGroupOptionsHash, HiddenItemsDrawerContent } from "./HiddenItemsBox";

interface CreatorTypesBoxProps {
    sendTabMessage: (data: Message, callback?: (response: unknown) => void) => void;
    openOptionsAt: (section: string) => void;
    hiddenSupported?: boolean;
    hiddenItems?: readonly HiddenPageItem[];
}

export interface CreatorTypesBoxHandle {
    refreshUploader: () => void;
}

const HIDDEN_DRAWER_ID = "sb-hidden-drawer-creator-types";

interface FeedbackState {
    tone: "ok" | "warn" | "error";
    text: string;
}

export const CreatorTypesBox = React.forwardRef<CreatorTypesBoxHandle, CreatorTypesBoxProps>(
    function CreatorTypesBox({ sendTabMessage, openOptionsAt, hiddenSupported = false, hiddenItems = [] }, ref) {
        const [featureEnabled, setFeatureEnabled] = React.useState<boolean>(
            () => Config.config?.cleanerEnableCreatorTypes !== false
        );
        const [localMarks, setLocalMarks] = React.useState<CreatorLocalMarkEntry[]>(() =>
            normalizeCreatorLocalMarks(Config.config?.cleanerCreatorTypeLocalMarks)
        );
        const [allowList, setAllowList] = React.useState<CreatorAllowEntry[]>(() =>
            normalizeChargingUpList(Config.config?.cleanerCreatorTypeAllowList)
        );
        const [pageUploader, setPageUploader] = React.useState<{ id: string; name: string } | null>(null);
        const [serverMarks, setServerMarks] = React.useState<CreatorTypeMark[]>([]);
        const [loadingMarks, setLoadingMarks] = React.useState<boolean>(false);
        const [busyKey, setBusyKey] = React.useState<string | null>(null);
        const [hiddenExpanded, setHiddenExpanded] = React.useState<boolean>(false);
        const [refreshNonce, setRefreshNonce] = React.useState<number>(0);
        const [feedback, setFeedback] = React.useState<FeedbackState | null>(null);
        const [needsUsernameForType, setNeedsUsernameForType] = React.useState<CreatorTypeId | null>(null);
        const [usernameDraft, setUsernameDraft] = React.useState<string>("");
        const [savingUsername, setSavingUsername] = React.useState<boolean>(false);

        React.useImperativeHandle(
            ref,
            () => ({
                refreshUploader: () => setRefreshNonce((n) => n + 1),
            }),
            []
        );

        React.useEffect(() => {
            const syncFromConfig = (changes?: StorageChangesObject) => {
                if (
                    changes &&
                    !("cleanerEnableCreatorTypes" in changes) &&
                    !("cleanerCreatorTypeLocalMarks" in changes) &&
                    !("cleanerCreatorTypeAllowList" in changes)
                ) {
                    return;
                }
                if (!Config.config) {
                    return;
                }
                setFeatureEnabled(Config.config.cleanerEnableCreatorTypes !== false);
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

        const sendTabMessageRef = React.useRef(sendTabMessage);
        sendTabMessageRef.current = sendTabMessage;

        React.useEffect(() => {
            let mounted = true;
            sendTabMessageRef.current({ message: "getPageUploaderInfo" }, (raw) => {
                void chrome.runtime.lastError;
                if (!mounted) {
                    return;
                }
                if (!raw || typeof raw !== "object") {
                    setPageUploader(null);
                    return;
                }
                const rawId = "channelID" in raw && typeof raw.channelID === "string" ? raw.channelID : "";
                const id = normalizeCreatorUid(rawId);
                const name = "channelName" in raw && typeof raw.channelName === "string" ? raw.channelName.trim() : "";
                if (id) {
                    setPageUploader({ id, name: name || `UID ${id}` });
                } else {
                    setPageUploader(null);
                }
            });
            return () => {
                mounted = false;
            };
        }, [refreshNonce]);

        const loadServerMarks = React.useCallback((creatorId: string, ignoreCache = false) => {
            let cancelled = false;
            setLoadingMarks(true);
            void fetchCreatorTypesByIds([creatorId], ignoreCache).then((map) => {
                if (cancelled) {
                    return;
                }
                setServerMarks(Array.isArray(map[creatorId]) ? map[creatorId] : []);
                setLoadingMarks(false);
            });
            return () => {
                cancelled = true;
            };
        }, []);

        React.useEffect(() => {
            setFeedback(null);
            setNeedsUsernameForType(null);
            if (!pageUploader?.id) {
                setServerMarks([]);
                setLoadingMarks(false);
                return undefined;
            }
            return loadServerMarks(pageUploader.id, false);
        }, [pageUploader?.id, loadServerMarks]);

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

        const handleToggleFeature = React.useCallback(() => {
            const next = !featureEnabled;
            setFeatureEnabled(next);
            if (Config.config) {
                Config.config.cleanerEnableCreatorTypes = next;
            }
        }, [featureEnabled]);

        const handleToggleExempt = React.useCallback(() => {
            if (!pageUploader) {
                return;
            }
            const next = toggleUploaderInChargingList(allowList, pageUploader).list;
            persistAllowList(next);
        }, [allowList, pageUploader, persistAllowList]);

        const localVoteByType = React.useMemo(() => {
            const map = new Map<CreatorTypeId, 1 | -1>();
            if (!pageUploader) {
                return map;
            }
            for (let i = 0; i < localMarks.length; i++) {
                const entry = localMarks[i];
                if (entry.creatorId === pageUploader.id) {
                    map.set(entry.creatorType, entry.vote);
                }
            }
            return map;
        }, [localMarks, pageUploader]);

        const serverMarkByType = React.useMemo(() => {
            const map = new Map<CreatorTypeId, CreatorTypeMark>();
            for (let i = 0; i < serverMarks.length; i++) {
                map.set(serverMarks[i].creatorType, serverMarks[i]);
            }
            return map;
        }, [serverMarks]);

        const activeMarkRows = React.useMemo(() => {
            if (!pageUploader) {
                return [];
            }
            const rows: Array<{
                typeId: CreatorTypeId;
                markId?: string;
                votes: number;
                localVote: 1 | -1 | 0;
                fromServer: boolean;
            }> = [];
            const seen = new Set<CreatorTypeId>();
            for (let i = 0; i < serverMarks.length; i++) {
                const mark = serverMarks[i];
                seen.add(mark.creatorType);
                rows.push({
                    typeId: mark.creatorType,
                    markId: mark.UUID || mark.id,
                    votes: mark.votes,
                    localVote: localVoteByType.get(mark.creatorType) ?? 0,
                    fromServer: true,
                });
            }
            for (const [typeId, vote] of localVoteByType.entries()) {
                if (seen.has(typeId)) {
                    continue;
                }
                rows.push({
                    typeId,
                    votes: vote > 0 ? 1 : 0,
                    localVote: vote,
                    fromServer: false,
                });
            }
            return rows;
        }, [pageUploader, serverMarks, localVoteByType]);

        const submitTypeToServer = React.useCallback(
            async (creator: { id: string; name: string }, typeId: CreatorTypeId) => {
                setBusyKey(`mark:${typeId}`);
                setFeedback(null);
                const resp = await submitCreatorTypes({
                    creatorId: creator.id,
                    creatorName: creator.name,
                    types: [typeId],
                });
                setBusyKey(null);

                if (resp.ok) {
                    setNeedsUsernameForType(null);
                    setFeedback({
                        tone: "ok",
                        text: t("bcCreatorTypeSharedOk", "Saved and shared with the community."),
                    });
                    loadServerMarks(creator.id, true);
                    return;
                }

                if (resp.code === "USERNAME_REQUIRED") {
                    setNeedsUsernameForType(typeId);
                    setFeedback({
                        tone: "warn",
                        text: t(
                            "bcCreatorTypeUsernameRequired",
                            "Saved locally. Set a community nickname to share with other users."
                        ),
                    });
                    return;
                }

                setFeedback({
                    tone: "warn",
                    text:
                        resp.error ||
                        t("bcCreatorTypeLocalFallback", "Saved locally. Could not sync with the server right now."),
                });
            },
            [loadServerMarks]
        );

        const handleToggleTypeChip = React.useCallback(
            async (typeId: CreatorTypeId) => {
                if (!pageUploader || busyKey) {
                    return;
                }
                const currentVote = localVoteByType.get(typeId) ?? 0;
                const existingServerMark = serverMarkByType.get(typeId);

                if (currentVote === 1) {
                    const nextLocal = removeCreatorLocalMark(localMarks, pageUploader.id, typeId);
                    persistLocalMarks(nextLocal);
                    if (existingServerMark) {
                        setBusyKey(`vote:${typeId}`);
                        const voteResp = await voteOnCreatorType({
                            markId: existingServerMark.UUID || existingServerMark.id,
                            creatorId: pageUploader.id,
                            creatorType: typeId,
                            voteType: 20,
                        });
                        setBusyKey(null);
                        if (voteResp.ok) {
                            setFeedback({
                                tone: "ok",
                                text: t("bcCreatorTypeVoteUndone", "Removed your mark."),
                            });
                            loadServerMarks(pageUploader.id, true);
                        }
                    } else {
                        setFeedback({
                            tone: "ok",
                            text: t("bcCreatorTypeVoteUndone", "Removed your mark."),
                        });
                    }
                    return;
                }

                const nextLocal = upsertCreatorLocalMark(localMarks, {
                    creatorId: pageUploader.id,
                    creatorName: pageUploader.name,
                    creatorType: typeId,
                    vote: 1,
                    updatedAt: Date.now(),
                });
                persistLocalMarks(nextLocal);
                await submitTypeToServer(pageUploader, typeId);
            },
            [
                busyKey,
                loadServerMarks,
                localMarks,
                localVoteByType,
                pageUploader,
                persistLocalMarks,
                serverMarkByType,
                submitTypeToServer,
            ]
        );

        const handleVoteRow = React.useCallback(
            async (typeId: CreatorTypeId, desired: 1 | -1) => {
                if (!pageUploader || busyKey) {
                    return;
                }
                const currentVote = localVoteByType.get(typeId) ?? 0;
                const existingServerMark = serverMarkByType.get(typeId);
                const isUndo = currentVote === desired;

                if (isUndo) {
                    persistLocalMarks(removeCreatorLocalMark(localMarks, pageUploader.id, typeId));
                    if (existingServerMark) {
                        setBusyKey(`vote:${typeId}`);
                        const resp = await voteOnCreatorType({
                            markId: existingServerMark.UUID || existingServerMark.id,
                            creatorId: pageUploader.id,
                            creatorType: typeId,
                            voteType: 20,
                        });
                        setBusyKey(null);
                        if (resp.ok) {
                            setFeedback({
                                tone: "ok",
                                text: t("bcCreatorTypeVoteUndone", "Vote removed."),
                            });
                            loadServerMarks(pageUploader.id, true);
                        }
                    }
                    return;
                }

                persistLocalMarks(
                    upsertCreatorLocalMark(localMarks, {
                        creatorId: pageUploader.id,
                        creatorName: pageUploader.name,
                        creatorType: typeId,
                        vote: desired,
                        updatedAt: Date.now(),
                    })
                );

                if (existingServerMark) {
                    setBusyKey(`vote:${typeId}`);
                    const resp = await voteOnCreatorType({
                        markId: existingServerMark.UUID || existingServerMark.id,
                        creatorId: pageUploader.id,
                        creatorType: typeId,
                        voteType: desired === 1 ? 1 : 0,
                    });
                    setBusyKey(null);
                    if (resp.ok) {
                        setFeedback({
                            tone: "ok",
                            text:
                                desired === 1
                                    ? t("bcCreatorTypeUpvoted", "Upvoted mark.")
                                    : t("bcCreatorTypeDownvoted", "Downvoted and suppressed locally."),
                        });
                        loadServerMarks(pageUploader.id, true);
                    } else {
                        setFeedback({
                            tone: "warn",
                            text:
                                resp.error ||
                                t("bcCreatorTypeLocalFallback", "Saved locally. Could not sync with the server right now."),
                        });
                    }
                    return;
                }

                if (desired === 1) {
                    await submitTypeToServer(pageUploader, typeId);
                }
            },
            [
                busyKey,
                loadServerMarks,
                localMarks,
                localVoteByType,
                pageUploader,
                persistLocalMarks,
                serverMarkByType,
                submitTypeToServer,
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
                    setFeedback({
                        tone: "error",
                        text: t("bcCreatorTypeUsernameFailed", "Could not save nickname. Please try another name."),
                    });
                    return;
                }
                setUsernameDraft("");
                const pendingType = needsUsernameForType;
                setNeedsUsernameForType(null);
                if (pendingType && pageUploader) {
                    await submitTypeToServer(pageUploader, pendingType);
                } else {
                    setFeedback({
                        tone: "ok",
                        text: t("bcCreatorTypeUsernameSaved", "Nickname saved."),
                    });
                }
            },
            [needsUsernameForType, pageUploader, savingUsername, submitTypeToServer, usernameDraft]
        );

        const titleLabel = t("optionsGroupCreatorTypesCleaner", "Creator Types Cleaner");
        const isExempt = Boolean(pageUploader && isCreatorExemptFromTypeHiding(pageUploader.id, allowList));

        return (
            <section
                className={"sbCard sbHiddenBox sbCreatorTypesBox" + (!featureEnabled ? " is-module-off" : "")}
                data-cleaner-group="creator-types"
                aria-label={titleLabel}
            >
                <CleanerCardHeader
                    group="creator-types"
                    titleLabel={titleLabel}
                    enabled={featureEnabled}
                    supported={hiddenSupported}
                    count={hiddenItems.length}
                    expanded={hiddenSupported && hiddenExpanded}
                    drawerId={HIDDEN_DRAWER_ID}
                    onToggleEnabled={handleToggleFeature}
                    onToggleExpanded={() => setHiddenExpanded((v) => !v)}
                    onOpenSettings={() => openOptionsAt(getCleanerGroupOptionsHash("creator-types"))}
                />

                {hiddenSupported && hiddenExpanded && (
                    <HiddenItemsDrawerContent
                        drawerId={HIDDEN_DRAWER_ID}
                        items={hiddenItems}
                        enabled={featureEnabled}
                        titleLabel={titleLabel}
                        emptyText={t(
                            "bcPopupHiddenCreatorTypesEmpty",
                            "No creator-type items hidden on this page."
                        )}
                    />
                )}

                {pageUploader && (
                    <div className="sbCreatorTypesCurrent">
                        <div className="sbCreatorTypesCurrent-head">
                            <div className="sbChargingCurrent-info">
                                <span className="sbChargingCurrent-name" title={pageUploader.name}>
                                    {pageUploader.name}
                                </span>
                                <span className="sbChargingCurrent-uid">UID {pageUploader.id}</span>
                            </div>
                            <button
                                type="button"
                                className={"sbChargingCurrent-btn" + (isExempt ? " active" : "")}
                                onClick={handleToggleExempt}
                            >
                                {isExempt
                                    ? t("bcCreatorTypeExemptActive", "Exempted")
                                    : t("bcCreatorTypeExemptBtn", "Exempt")}
                            </button>
                        </div>

                        {loadingMarks && activeMarkRows.length === 0 && (
                            <div className="sbCreatorTypesHint">
                                {t("bcCreatorTypeLoadingMarks", "Checking community marks...")}
                            </div>
                        )}

                        {activeMarkRows.length > 0 && (
                            <ul className="sbCreatorTypesVotesList">
                                {activeMarkRows.map((row) => {
                                    const meta = getCreatorTypeMeta(row.typeId);
                                    const typeLabel = t(meta.labelKey, meta.defaultLabel);
                                    const upActive = row.localVote === 1;
                                    const downActive = row.localVote === -1;
                                    const upTip = upActive
                                        ? t("bcCreatorTypeUndoVoteTip", "Remove your vote")
                                        : t("bcCreatorTypeUpvoteTip", "Agree (+1)");
                                    const downTip = downActive
                                        ? t("bcCreatorTypeUndoVoteTip", "Remove your vote")
                                        : t("bcCreatorTypeDownvoteTip", "Disagree (-1)");
                                    const isBusy = busyKey === `vote:${row.typeId}` || busyKey === `mark:${row.typeId}`;

                                    return (
                                        <li
                                            key={row.typeId}
                                            className={
                                                "sbCreatorTypesVoteRow" + (downActive ? " is-suppressed" : "")
                                            }
                                            data-creator-type-row={row.typeId}
                                        >
                                            <span className="sbCreatorTypesVoteRow-main">
                                                <span
                                                    className="sbCreatorTypesDot"
                                                    style={{ backgroundColor: meta.color }}
                                                    aria-hidden="true"
                                                />
                                                <span className="sbCreatorTypesVoteRow-label">{typeLabel}</span>
                                                <span className="sbCreatorTypesScore">
                                                    {row.votes >= 0 ? `+${row.votes}` : String(row.votes)}
                                                </span>
                                            </span>
                                            <span className="sbCreatorTypesVoteActions">
                                                <button
                                                    type="button"
                                                    className={"sbCreatorTypesVoteBtn" + (upActive ? " is-up" : "")}
                                                    data-bc-tip={upTip}
                                                    aria-label={upTip}
                                                    aria-pressed={upActive}
                                                    disabled={isBusy}
                                                    onClick={() => {
                                                        void handleVoteRow(row.typeId, 1);
                                                    }}
                                                >
                                                    <svg
                                                        viewBox="0 0 16 16"
                                                        width="12"
                                                        height="12"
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
                                                    className={"sbCreatorTypesVoteBtn" + (downActive ? " is-down" : "")}
                                                    data-bc-tip={downTip}
                                                    data-bc-tip-align="right"
                                                    aria-label={downTip}
                                                    aria-pressed={downActive}
                                                    disabled={isBusy}
                                                    onClick={() => {
                                                        void handleVoteRow(row.typeId, -1);
                                                    }}
                                                >
                                                    <svg
                                                        viewBox="0 0 16 16"
                                                        width="12"
                                                        height="12"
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
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}

                        <div className="sbCreatorTypesPicker">
                            <span className="sbCreatorTypesPicker-title">
                                {t("bcCreatorTypeMarkHeading", "Mark creator type (shared)")}
                            </span>
                            <div className="sbCreatorTypesChips">
                                {CREATOR_TYPE_CATALOG.map((meta) => {
                                    const label = t(meta.labelKey, meta.defaultLabel);
                                    const marked = localVoteByType.get(meta.id) === 1;
                                    const serverHit = serverMarkByType.get(meta.id);
                                    const isBusy = busyKey === `mark:${meta.id}` || busyKey === `vote:${meta.id}`;
                                    return (
                                        <button
                                            key={meta.id}
                                            type="button"
                                            className={
                                                "sbCreatorTypesChip" +
                                                (marked ? " is-marked" : "") +
                                                (!marked && serverHit ? " has-community" : "")
                                            }
                                            data-creator-type-chip={meta.id}
                                            aria-pressed={marked}
                                            disabled={isBusy}
                                            onClick={() => {
                                                void handleToggleTypeChip(meta.id);
                                            }}
                                            title={t(meta.descKey, meta.defaultDesc)}
                                        >
                                            <span
                                                className="sbCreatorTypesDot"
                                                style={{ backgroundColor: meta.color }}
                                                aria-hidden="true"
                                            />
                                            <span>{label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {needsUsernameForType && (
                            <form
                                className="sbCreatorTypesUsernameForm"
                                onSubmit={(event) => {
                                    void handleSaveUsername(event);
                                }}
                            >
                                <input
                                    type="text"
                                    className="sbChargingAddInput"
                                    value={usernameDraft}
                                    onChange={(e) => setUsernameDraft(e.target.value)}
                                    placeholder={t("bcCreatorTypeUsernamePlaceholder", "Enter a community nickname...")}
                                    maxLength={40}
                                />
                                <button
                                    type="submit"
                                    className="sbChargingAddBtn"
                                    disabled={!usernameDraft.trim() || savingUsername}
                                >
                                    {t("bcCreatorTypeUsernameSaveShare", "Save & Share")}
                                </button>
                            </form>
                        )}

                        {feedback && (
                            <div className={`sbCreatorTypesFeedback is-${feedback.tone}`} role="status">
                                {feedback.text}
                            </div>
                        )}
                    </div>
                )}
            </section>
        );
    }
);

export default CreatorTypesBox;
