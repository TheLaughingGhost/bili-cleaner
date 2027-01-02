import * as React from "react";
import Config from "../config";
import type { StorageChangesObject } from "../config/config";
import {
    assertNever,
    ChargingListMode,
    ChargingUpEntry,
    findActivePaidChargingEntry,
    getChargingEntryKey,
    HiddenPageItem,
    isUploaderInChargingList,
    normalizeChargingListMode,
    normalizeChargingUpList,
    parseManualChargingEntry,
    toggleUploaderInChargingList,
} from "../content/cleanerCore";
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
import {
    formatExpiryDateIso,
    normalizePaidChargingList,
    normalizePaidChargingSyncState,
    PaidChargingSyncState,
    PaidChargingUpEntry,
    partitionPaidChargingEntries,
} from "../utils/paidChargingCore";
import { requestPaidChargingSync } from "../utils/paidChargingSync";
import { CleanerCardHeader, getCleanerGroupOptionsHash, HiddenItemsDrawerContent } from "./HiddenItemsBox";

interface CreatorCleanerBoxProps {
    sendTabMessage: (data: Message, callback?: (response: unknown) => void) => void;
    openOptionsAt: (section: string) => void;
    hiddenSupported?: boolean;
    hiddenItems?: readonly HiddenPageItem[];
}

export interface CreatorCleanerBoxHandle {
    refreshUploader: () => void;
}

interface PageUploaderInfo {
    id: string;
    name: string;
}

interface PopupFeedback {
    tone: "ok" | "warn" | "error";
    text: string;
}

const HIDDEN_DRAWER_ID = "sb-hidden-drawer-creator";
const PAID_DRAWER_ID = "sb-charging-paid-drawer";
const LIST_DRAWER_ID = "sb-charging-drawer";

function getPopupModeCopy(
    mode: ChargingListMode,
    currentInList: boolean,
    listLength: number
): { currentActionLabel: string; listCountLabel: string; emptyListLabel: string } {
    switch (mode) {
        case "allowlist":
            return {
                currentActionLabel: currentInList
                    ? t("bcPopupChargingRemoveAllow", "Remove from allowlist")
                    : t("bcPopupChargingAddAllow", "Allow charge-only"),
                listCountLabel: t("bcChargingAllowlistCount", `Allowlist (${listLength})`, [String(listLength)]),
                emptyListLabel: t(
                    "bcChargingAllowlistEmpty",
                    "All UPs' charge-only videos and dynamic posts are hidden."
                ),
            };
        case "blocklist":
            return {
                currentActionLabel: currentInList
                    ? t("bcPopupChargingRemoveBlock", "Remove from blocklist")
                    : t("bcPopupChargingAddBlock", "Hide charge-only"),
                listCountLabel: t("bcChargingBlocklistCount", `Blocklist (${listLength})`, [String(listLength)]),
                emptyListLabel: t("bcChargingBlocklistEmpty", "No UPs added yet."),
            };
        default:
            return assertNever(mode);
    }
}

export const CreatorCleanerBox = React.forwardRef<CreatorCleanerBoxHandle, CreatorCleanerBoxProps>(
    function CreatorCleanerBox({ sendTabMessage, openOptionsAt, hiddenSupported = false, hiddenItems = [] }, ref) {
        const [masterEnabled, setMasterEnabled] = React.useState<boolean>(
            () => Config.config?.enableCreatorCleaner !== false
        );
        const [chargingEnabled, setChargingEnabled] = React.useState<boolean>(
            () => Config.config?.cleanerHideChargingVideos !== false
        );
        const [typesEnabled, setTypesEnabled] = React.useState<boolean>(
            () => Config.config?.cleanerEnableCreatorTypes !== false
        );
        const [mode, setMode] = React.useState<ChargingListMode>(() =>
            normalizeChargingListMode(Config.config?.cleanerChargingListMode)
        );
        const [chargingList, setChargingList] = React.useState<ChargingUpEntry[]>(() =>
            normalizeChargingUpList(Config.config?.cleanerChargingUpList)
        );
        const [paidAutoAllow, setPaidAutoAllow] = React.useState<boolean>(
            () => Config.config?.cleanerChargingPaidAutoAllow !== false
        );
        const [paidList, setPaidList] = React.useState<PaidChargingUpEntry[]>(() =>
            normalizePaidChargingList(Config.local?.cleanerChargingPaidUpList)
        );
        const [paidSyncState, setPaidSyncState] = React.useState<PaidChargingSyncState>(() =>
            normalizePaidChargingSyncState(Config.local?.cleanerChargingPaidSyncState)
        );
        const [paidSyncing, setPaidSyncing] = React.useState<boolean>(false);

        const [localMarks, setLocalMarks] = React.useState<CreatorLocalMarkEntry[]>(() =>
            normalizeCreatorLocalMarks(Config.config?.cleanerCreatorTypeLocalMarks)
        );
        const [exemptList, setExemptList] = React.useState<CreatorAllowEntry[]>(() =>
            normalizeChargingUpList(Config.config?.cleanerCreatorTypeAllowList)
        );
        const [pageUploader, setPageUploader] = React.useState<PageUploaderInfo | null>(null);
        const [serverMarks, setServerMarks] = React.useState<CreatorTypeMark[]>([]);
        const [loadingMarks, setLoadingMarks] = React.useState<boolean>(false);
        const [busyKey, setBusyKey] = React.useState<string | null>(null);
        const [feedback, setFeedback] = React.useState<PopupFeedback | null>(null);
        const [needsUsernameForType, setNeedsUsernameForType] = React.useState<CreatorTypeId | null>(null);
        const [usernameDraft, setUsernameDraft] = React.useState<string>("");
        const [savingUsername, setSavingUsername] = React.useState<boolean>(false);

        const [hiddenExpanded, setHiddenExpanded] = React.useState<boolean>(false);
        const [paidExpanded, setPaidExpanded] = React.useState<boolean>(false);
        const [listExpanded, setListExpanded] = React.useState<boolean>(false);
        const [draft, setDraft] = React.useState<string>("");
        const [refreshNonce, setRefreshNonce] = React.useState<number>(0);

        React.useImperativeHandle(
            ref,
            () => ({
                refreshUploader: () => setRefreshNonce((n) => n + 1),
            }),
            []
        );

        const active = masterEnabled;
        const chargingActive = masterEnabled && chargingEnabled;
        const typesActive = masterEnabled && typesEnabled;

        React.useEffect(() => {
            const syncFromConfig = (changes?: StorageChangesObject) => {
                if (
                    changes &&
                    !("enableCreatorCleaner" in changes) &&
                    !("cleanerHideChargingVideos" in changes) &&
                    !("cleanerEnableCreatorTypes" in changes) &&
                    !("cleanerChargingListMode" in changes) &&
                    !("cleanerChargingUpList" in changes) &&
                    !("cleanerChargingPaidAutoAllow" in changes) &&
                    !("cleanerCreatorTypeLocalMarks" in changes) &&
                    !("cleanerCreatorTypeAllowList" in changes)
                ) {
                    return;
                }
                if (!Config.config) {
                    return;
                }
                setMasterEnabled(Config.config.enableCreatorCleaner !== false);
                setChargingEnabled(Config.config.cleanerHideChargingVideos !== false);
                setTypesEnabled(Config.config.cleanerEnableCreatorTypes !== false);
                setMode(normalizeChargingListMode(Config.config.cleanerChargingListMode));
                setChargingList(normalizeChargingUpList(Config.config.cleanerChargingUpList));
                setPaidAutoAllow(Config.config.cleanerChargingPaidAutoAllow !== false);
                setLocalMarks(normalizeCreatorLocalMarks(Config.config.cleanerCreatorTypeLocalMarks));
                setExemptList(normalizeChargingUpList(Config.config.cleanerCreatorTypeAllowList));
            };

            const syncFromLocal = (changes?: StorageChangesObject) => {
                if (
                    changes &&
                    !("cleanerChargingPaidUpList" in changes) &&
                    !("cleanerChargingPaidSyncState" in changes)
                ) {
                    return;
                }
                if (!Config.local) {
                    return;
                }
                setPaidList(normalizePaidChargingList(Config.local.cleanerChargingPaidUpList));
                setPaidSyncState(normalizePaidChargingSyncState(Config.local.cleanerChargingPaidSyncState));
            };

            Config.configSyncListeners.push(syncFromConfig);
            Config.configLocalListeners.push(syncFromLocal);
            return () => {
                const syncIdx = Config.configSyncListeners.indexOf(syncFromConfig);
                if (syncIdx >= 0) {
                    Config.configSyncListeners.splice(syncIdx, 1);
                }
                const localIdx = Config.configLocalListeners.indexOf(syncFromLocal);
                if (localIdx >= 0) {
                    Config.configLocalListeners.splice(localIdx, 1);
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
                    setServerMarks([]);
                    return;
                }
                const rawId = "channelID" in raw && typeof raw.channelID === "string" ? raw.channelID.trim() : "";
                const cleanId = normalizeCreatorUid(rawId) ?? rawId;
                const name = "channelName" in raw && typeof raw.channelName === "string" ? raw.channelName.trim() : "";
                if (cleanId || name) {
                    setPageUploader({ id: cleanId, name: name || `UID ${cleanId}` });
                } else {
                    setPageUploader(null);
                    setServerMarks([]);
                }
            });
            return () => {
                mounted = false;
            };
        }, [refreshNonce]);

        const uploaderNumericId = React.useMemo(
            () => (pageUploader ? normalizeCreatorUid(pageUploader.id) : null),
            [pageUploader]
        );

        const refreshServerMarks = React.useCallback(async (creatorId: string, ignoreCache = false) => {
            setLoadingMarks(true);
            const result = await fetchCreatorTypesByIds([creatorId], ignoreCache);
            setServerMarks(Array.isArray(result[creatorId]) ? result[creatorId] : []);
            setLoadingMarks(false);
        }, []);

        React.useEffect(() => {
            if (!uploaderNumericId) {
                setServerMarks([]);
                setNeedsUsernameForType(null);
                setFeedback(null);
                return undefined;
            }
            let cancelled = false;
            setLoadingMarks(true);
            void fetchCreatorTypesByIds([uploaderNumericId], false).then((result) => {
                if (cancelled) {
                    return;
                }
                setServerMarks(Array.isArray(result[uploaderNumericId]) ? result[uploaderNumericId] : []);
                setLoadingMarks(false);
            });
            return () => {
                cancelled = true;
            };
        }, [uploaderNumericId]);

        const ensureMasterAndSubActive = (sub: "charging" | "types") => {
            if (!Config.config) {
                return;
            }
            if (!masterEnabled) {
                setMasterEnabled(true);
                Config.config.enableCreatorCleaner = true;
            }
            if (sub === "charging" && !chargingEnabled) {
                setChargingEnabled(true);
                Config.config.cleanerHideChargingVideos = true;
            }
            if (sub === "types" && !typesEnabled) {
                setTypesEnabled(true);
                Config.config.cleanerEnableCreatorTypes = true;
            }
        };

        const handleToggleMaster = () => {
            if (!Config.config) {
                return;
            }
            const next = !masterEnabled;
            setMasterEnabled(next);
            Config.config.enableCreatorCleaner = next;
            if (next && !chargingEnabled && !typesEnabled) {
                setChargingEnabled(true);
                setTypesEnabled(true);
                Config.config.cleanerHideChargingVideos = true;
                Config.config.cleanerEnableCreatorTypes = true;
            }
        };

        const handleTogglePaidAutoAllow = () => {
            if (!Config.config) {
                return;
            }
            const next = !paidAutoAllow;
            setPaidAutoAllow(next);
            Config.config.cleanerChargingPaidAutoAllow = next;
            if (next) {
                void requestPaidChargingSync(false);
            }
        };

        const handleSyncPaidNow = async () => {
            if (paidSyncing) {
                return;
            }
            setPaidSyncing(true);
            try {
                const response = await requestPaidChargingSync(true);
                setPaidList(normalizePaidChargingList(response.entries));
                setPaidSyncState(normalizePaidChargingSyncState(response.syncState));
            } finally {
                setPaidSyncing(false);
            }
        };

        const commitChargingList = (nextList: ChargingUpEntry[], activateIfPaused = false) => {
            const normalized = normalizeChargingUpList(nextList);
            setChargingList(normalized);
            if (Config.config) {
                Config.config.cleanerChargingUpList = normalized;
                if (activateIfPaused) {
                    ensureMasterAndSubActive("charging");
                }
            }
        };

        const handleToggleCurrentCharging = () => {
            if (!pageUploader) {
                return;
            }
            const { list: nextList } = toggleUploaderInChargingList(chargingList, pageUploader);
            commitChargingList(nextList, true);
        };

        const handleAddManualCharging = (e: React.FormEvent) => {
            e.preventDefault();
            const entry = parseManualChargingEntry(draft);
            if (!entry) {
                return;
            }
            if (isUploaderInChargingList(entry, chargingList)) {
                setDraft("");
                return;
            }
            commitChargingList([...chargingList, entry], true);
            setDraft("");
        };

        const handleRemoveChargingEntry = (entry: ChargingUpEntry) => {
            const { list: nextList } = toggleUploaderInChargingList(chargingList, entry);
            commitChargingList(nextList, false);
        };

        const persistLocalMarks = React.useCallback((next: CreatorLocalMarkEntry[]) => {
            setLocalMarks(next);
            if (Config.config) {
                Config.config.cleanerCreatorTypeLocalMarks = next;
            }
        }, []);

        const persistExemptList = React.useCallback((next: CreatorAllowEntry[]) => {
            setExemptList(next);
            if (Config.config) {
                Config.config.cleanerCreatorTypeAllowList = next;
            }
        }, []);

        const localVoteByType = React.useMemo(() => {
            const map = new Map<CreatorTypeId, 1 | -1>();
            if (!uploaderNumericId) {
                return map;
            }
            for (let i = 0; i < localMarks.length; i++) {
                const entry = localMarks[i];
                if (entry.creatorId === uploaderNumericId) {
                    map.set(entry.creatorType, entry.vote);
                }
            }
            return map;
        }, [localMarks, uploaderNumericId]);

        const serverMarkByType = React.useMemo(() => {
            const map = new Map<CreatorTypeId, CreatorTypeMark>();
            for (let i = 0; i < serverMarks.length; i++) {
                map.set(serverMarks[i].creatorType, serverMarks[i]);
            }
            return map;
        }, [serverMarks]);

        const activeMarkRows = React.useMemo(() => {
            if (!uploaderNumericId) {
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
                    localVote: localVoteByType.get(mark.creatorType) ?? 0,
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
                });
            }
            return rows;
        }, [localVoteByType, serverMarks, uploaderNumericId]);

        const submitSingleType = React.useCallback(
            async (creatorId: string, creatorName: string, typeId: CreatorTypeId) => {
                setBusyKey(`mark:${typeId}`);
                setFeedback(null);
                const resp = await submitCreatorTypes({
                    creatorId,
                    creatorName,
                    types: [typeId],
                });
                setBusyKey(null);
                if (resp.ok) {
                    setNeedsUsernameForType(null);
                    setFeedback({
                        tone: "ok",
                        text: t("bcCreatorTypeSharedOk", "Saved and shared with the community."),
                    });
                    await refreshServerMarks(creatorId, true);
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
            [refreshServerMarks]
        );

        const handleToggleTypeChip = async (typeId: CreatorTypeId) => {
            if (!uploaderNumericId || !pageUploader || busyKey) {
                return;
            }
            const currentVote = localVoteByType.get(typeId) ?? 0;
            const existingServer = serverMarkByType.get(typeId);

            if (currentVote === 1) {
                persistLocalMarks(removeCreatorLocalMark(localMarks, uploaderNumericId, typeId));
                if (existingServer) {
                    setBusyKey(`vote:${typeId}`);
                    await voteOnCreatorType({
                        markId: existingServer.UUID || existingServer.id,
                        creatorId: uploaderNumericId,
                        creatorType: typeId,
                        voteType: 20,
                    });
                    setBusyKey(null);
                    await refreshServerMarks(uploaderNumericId, true);
                }
                setFeedback({
                    tone: "ok",
                    text: t("bcCreatorTypeVoteUndone", "Removed your mark."),
                });
                return;
            }

            ensureMasterAndSubActive("types");
            persistLocalMarks(
                upsertCreatorLocalMark(localMarks, {
                    creatorId: uploaderNumericId,
                    creatorName: pageUploader.name,
                    creatorType: typeId,
                    vote: 1,
                    updatedAt: Date.now(),
                })
            );
            await submitSingleType(uploaderNumericId, pageUploader.name, typeId);
        };

        const handleVoteRow = async (typeId: CreatorTypeId, desired: 1 | -1) => {
            if (!uploaderNumericId || !pageUploader || busyKey) {
                return;
            }
            const currentVote = localVoteByType.get(typeId) ?? 0;
            const existingServer = serverMarkByType.get(typeId);
            if (currentVote === desired) {
                persistLocalMarks(removeCreatorLocalMark(localMarks, uploaderNumericId, typeId));
                if (existingServer) {
                    setBusyKey(`vote:${typeId}`);
                    await voteOnCreatorType({
                        markId: existingServer.UUID || existingServer.id,
                        creatorId: uploaderNumericId,
                        creatorType: typeId,
                        voteType: 20,
                    });
                    setBusyKey(null);
                    await refreshServerMarks(uploaderNumericId, true);
                }
                setFeedback({
                    tone: "ok",
                    text: t("bcCreatorTypeVoteUndone", "Vote removed."),
                });
                return;
            }

            ensureMasterAndSubActive("types");
            persistLocalMarks(
                upsertCreatorLocalMark(localMarks, {
                    creatorId: uploaderNumericId,
                    creatorName: pageUploader.name,
                    creatorType: typeId,
                    vote: desired,
                    updatedAt: Date.now(),
                })
            );

            if (existingServer) {
                setBusyKey(`vote:${typeId}`);
                const resp = await voteOnCreatorType({
                    markId: existingServer.UUID || existingServer.id,
                    creatorId: uploaderNumericId,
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
                    await refreshServerMarks(uploaderNumericId, true);
                } else {
                    setFeedback({
                        tone: "warn",
                        text:
                            resp.error ||
                            t("bcCreatorTypeLocalFallback", "Saved locally. Could not sync with the server right now."),
                    });
                }
            } else if (desired === 1) {
                await submitSingleType(uploaderNumericId, pageUploader.name, typeId);
            }
        };

        const handleSaveUsername = async (event: React.FormEvent) => {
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
            if (pendingType && uploaderNumericId && pageUploader) {
                await submitSingleType(uploaderNumericId, pageUploader.name, pendingType);
            } else {
                setFeedback({
                    tone: "ok",
                    text: t("bcCreatorTypeUsernameSaved", "Nickname saved."),
                });
            }
        };

        const handleToggleExempt = () => {
            if (!uploaderNumericId || !pageUploader) {
                return;
            }
            persistExemptList(
                toggleUploaderInChargingList(exemptList, { id: uploaderNumericId, name: pageUploader.name }).list
            );
        };

        const nowMs = Date.now();
        const { active: activePaidEntries, expired: expiredPaidEntries } = partitionPaidChargingEntries(paidList, nowMs);
        const currentInChargingList = pageUploader ? isUploaderInChargingList(pageUploader, chargingList) : false;
        const currentPaidEntry =
            pageUploader && paidAutoAllow ? findActivePaidChargingEntry(pageUploader, activePaidEntries, nowMs) : null;
        const currentExempt = uploaderNumericId ? isCreatorExemptFromTypeHiding(uploaderNumericId, exemptList) : false;

        const { currentActionLabel, listCountLabel, emptyListLabel } = getPopupModeCopy(
            mode,
            currentInChargingList,
            chargingList.length
        );
        const groupTitle = t("optionsGroupCreatorCleaner", "Creator Cleaner");
        const paidToggleAriaLabel = t("bcToggleChargingPaid", "Toggle Paid Creators Auto-Allow");
        const hiddenCount = hiddenItems.length;
        const showHiddenDrawer = hiddenSupported && hiddenExpanded;

        return (
            <section
                className={"sbCard sbHiddenBox sbChargingBox sbCreatorCleanerBox" + (!active ? " is-module-off" : "")}
                data-cleaner-group="creator"
                aria-label={groupTitle}
            >
                <CleanerCardHeader
                    group="creator"
                    titleLabel={groupTitle}
                    enabled={active}
                    supported={hiddenSupported}
                    expanded={showHiddenDrawer}
                    count={hiddenCount}
                    drawerId={HIDDEN_DRAWER_ID}
                    onToggleEnabled={handleToggleMaster}
                    onToggleExpanded={() => setHiddenExpanded((prev) => !prev)}
                    onOpenSettings={() => openOptionsAt(getCleanerGroupOptionsHash("creator"))}
                />

                {showHiddenDrawer && (
                    <HiddenItemsDrawerContent
                        drawerId={HIDDEN_DRAWER_ID}
                        items={hiddenItems}
                        enabled={active}
                        titleLabel={groupTitle}
                        emptyText={t("bcPopupHiddenCreatorEmpty", "No creator-filtered items hidden on this page.")}
                    />
                )}

                {pageUploader && (
                    <div className="sbCreatorTypesCurrent">
                        <div className="sbCreatorCleanerCurrent-head">
                            <div className="sbChargingCurrent-info" title={pageUploader.name}>
                                <span className="sbChargingCurrent-name">{pageUploader.name}</span>
                                {pageUploader.id && pageUploader.name !== `UID ${pageUploader.id}` && (
                                    <span className="sbChargingCurrent-uid">UID {pageUploader.id}</span>
                                )}
                                {chargingActive && currentPaidEntry && (
                                    <span className="sbChargingCurrent-paid" data-popup-paid-override="true">
                                        {t(
                                            "bcPopupChargingPaidUntil",
                                            `Paid · Allowed until ${formatExpiryDateIso(currentPaidEntry.expiresAt)}`,
                                            [formatExpiryDateIso(currentPaidEntry.expiresAt)]
                                        )}
                                    </span>
                                )}
                            </div>
                            <div className="sbCreatorCleanerCurrent-actions">
                                <button
                                    type="button"
                                    className={
                                        "sbChargingCurrent-btn" + (chargingActive && currentInChargingList ? " active" : "")
                                    }
                                    onClick={handleToggleCurrentCharging}
                                >
                                    {currentActionLabel}
                                </button>
                                {uploaderNumericId && (
                                    <button
                                        type="button"
                                        className={"sbChargingCurrent-btn" + (typesActive && currentExempt ? " active" : "")}
                                        onClick={handleToggleExempt}
                                    >
                                        {currentExempt
                                            ? t("bcCreatorTypeExemptActive", "Exempted")
                                            : t("bcCreatorTypeExemptBtn", "Exempt")}
                                    </button>
                                )}
                            </div>
                        </div>

                        {uploaderNumericId && (
                            <>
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
                                            const isBusy =
                                                busyKey === `vote:${row.typeId}` || busyKey === `mark:${row.typeId}`;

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
                                                            className={
                                                                "sbCreatorTypesVoteBtn" + (downActive ? " is-down" : "")
                                                            }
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
                                            const serverHit = serverMarkByType.has(meta.id);
                                            const isBusy =
                                                busyKey === `mark:${meta.id}` || busyKey === `vote:${meta.id}`;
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
                                            placeholder={t(
                                                "bcCreatorTypeUsernamePlaceholder",
                                                "Enter a community nickname..."
                                            )}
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
                            </>
                        )}
                    </div>
                )}

                <div className="sbChargingSection">
                    <div className="sbChargingPaidHeader">
                        <button
                            type="button"
                            role="switch"
                            aria-checked={paidAutoAllow}
                            aria-label={paidToggleAriaLabel}
                            title={paidToggleAriaLabel}
                            className={"sbModuleSwitch sbModuleSwitch-sm" + (paidAutoAllow ? " on" : "")}
                            data-cleaner-switch="charging-paid"
                            onClick={handleTogglePaidAutoAllow}
                        />
                        <button
                            type="button"
                            className="sbChargingSectionToggle sbChargingPaidToggle"
                            data-popup-paid-toggle="true"
                            aria-expanded={paidExpanded}
                            aria-controls={PAID_DRAWER_ID}
                            onClick={() => setPaidExpanded((prev) => !prev)}
                        >
                            <span className={!paidAutoAllow ? "sbChargingPaidLabel-off" : ""}>
                                {t("bcPopupChargingPaidCount", `Paid Creators (${activePaidEntries.length})`, [
                                    String(activePaidEntries.length),
                                ])}
                            </span>
                            <svg
                                className={"sbChargingListToggle-caret" + (paidExpanded ? " open" : "")}
                                width="14"
                                height="14"
                                viewBox="0 0 16 16"
                                fill="none"
                                aria-hidden="true"
                            >
                                <path
                                    d="M4 6.25L8 10.25L12 6.25"
                                    stroke="currentColor"
                                    strokeWidth="1.6"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </svg>
                        </button>
                    </div>

                    {paidExpanded && (
                        <div id={PAID_DRAWER_ID} className="sbChargingDrawer sbChargingPaidDrawer">
                            <div className="sbChargingPaidBar">
                                <span className="sbChargingPaidHint">
                                    {!paidAutoAllow
                                        ? t("bcPopupChargingPaidDisabled", "Override off — list rules apply strictly.")
                                        : paidSyncState.status === "not-logged-in"
                                          ? t("bcPopupChargingPaidLoggedOut", "Sign in to Bilibili to detect.")
                                          : t(
                                                "bcPopupChargingPaidOverrideHint",
                                                "Overrides Blocklist & Allowlist until expiry."
                                            )}
                                </span>
                                <button
                                    type="button"
                                    className="sbChargingPaidSyncBtn"
                                    data-popup-paid-sync="true"
                                    disabled={paidSyncing}
                                    onClick={() => void handleSyncPaidNow()}
                                >
                                    {paidSyncing
                                        ? t("bcChargingPaidSyncingBtn", "Syncing...")
                                        : t("bcChargingPaidSyncShort", "Sync")}
                                </button>
                            </div>

                            {activePaidEntries.length === 0 && expiredPaidEntries.length === 0 ? (
                                <div className="sbChargingEmpty">
                                    {paidSyncState.status === "not-logged-in"
                                        ? t("bcPopupChargingPaidLoggedOut", "Sign in to Bilibili to detect.")
                                        : t("bcPopupChargingPaidEmpty", "No active paid creators detected.")}
                                </div>
                            ) : (
                                <ul className={"sbChargingList" + (!paidAutoAllow ? " sbChargingPaidList-dim" : "")}>
                                    {[...activePaidEntries, ...expiredPaidEntries].map((entry) => {
                                        const key = entry.id ? `id:${entry.id}` : `name:${entry.name.toLowerCase()}`;
                                        const expired = entry.expiresAt <= nowMs;
                                        const dateStr = formatExpiryDateIso(entry.expiresAt);
                                        return (
                                            <li
                                                key={key}
                                                className={
                                                    "sbChargingList-item" + (expired ? " sbChargingPaidItem-expired" : "")
                                                }
                                            >
                                                <span className="sbChargingList-label" title={entry.name}>
                                                    {entry.name}
                                                    {entry.id && entry.name !== `UID ${entry.id}` && (
                                                        <small className="sbChargingList-uid">#{entry.id}</small>
                                                    )}
                                                </span>
                                                <span
                                                    className={
                                                        "sbChargingPaidExpiry" +
                                                        (expired ? " is-expired" : paidAutoAllow ? " is-active" : "")
                                                    }
                                                >
                                                    {expired
                                                        ? t("bcChargingPaidExpired", "Expired")
                                                        : dateStr}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    )}
                </div>

                <div className="sbChargingSection">
                    <button
                        type="button"
                        className="sbChargingSectionToggle sbChargingListToggle"
                        aria-expanded={listExpanded}
                        aria-controls={LIST_DRAWER_ID}
                        onClick={() => setListExpanded((prev) => !prev)}
                    >
                        <span>{listCountLabel}</span>
                        <svg
                            className={"sbChargingListToggle-caret" + (listExpanded ? " open" : "")}
                            width="14"
                            height="14"
                            viewBox="0 0 16 16"
                            fill="none"
                            aria-hidden="true"
                        >
                            <path
                                d="M4 6.25L8 10.25L12 6.25"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                    </button>

                    {listExpanded && (
                        <div id={LIST_DRAWER_ID} className="sbChargingDrawer">
                            <form className="sbChargingAddForm" onSubmit={handleAddManualCharging}>
                                <input
                                    type="text"
                                    className="sbChargingAddInput"
                                    maxLength={100}
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value)}
                                    placeholder={t("bcChargingAddPlaceholder", "UID, Space URL, or UP name")}
                                    aria-label={t("bcChargingAddPlaceholder", "UID, Space URL, or UP name")}
                                />
                                <button type="submit" className="sbChargingAddBtn" disabled={!draft.trim()}>
                                    {t("bcAdd", "Add")}
                                </button>
                            </form>

                            {chargingList.length === 0 ? (
                                <div className="sbChargingEmpty">
                                    {!chargingActive
                                        ? t("bcPopupChargingOff", "Charge-only filter is paused.")
                                        : emptyListLabel}
                                </div>
                            ) : (
                                <ul className="sbChargingList">
                                    {chargingList.map((entry) => {
                                        const key = getChargingEntryKey(entry);
                                        const removeLabel = `${t("remove", "Remove")} ${entry.name}`;
                                        return (
                                            <li key={key} className="sbChargingList-item">
                                                <span className="sbChargingList-label" title={entry.name}>
                                                    {entry.name}
                                                    {entry.id && entry.name !== `UID ${entry.id}` && (
                                                        <small className="sbChargingList-uid">#{entry.id}</small>
                                                    )}
                                                </span>
                                                <button
                                                    type="button"
                                                    className="sbChargingList-remove"
                                                    data-bc-tip={removeLabel}
                                                    data-bc-tip-pos="left"
                                                    aria-label={removeLabel}
                                                    onClick={() => handleRemoveChargingEntry(entry)}
                                                >
                                                    ×
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            </section>
        );
    }
);

export default CreatorCleanerBox;
