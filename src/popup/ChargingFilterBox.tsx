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
import type { Message } from "../messageTypes";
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
import { HiddenItemsDrawerContent } from "./HiddenItemsBox";

interface ChargingFilterBoxProps {
    sendTabMessage: (data: Message, callback?: (response: unknown) => void) => void;
    openOptionsAt: (section: string) => void;
    hiddenSupported?: boolean;
    hiddenItems?: readonly HiddenPageItem[];
}

export interface ChargingFilterBoxHandle {
    refreshUploader: () => void;
}

const DRAWER_ID = "sb-charging-drawer";
const PAID_DRAWER_ID = "sb-charging-paid-drawer";
const HIDDEN_DRAWER_ID = "sb-hidden-drawer-charging";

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
                emptyListLabel: t("bcChargingAllowlistEmpty", "All UPs' charge-only videos and dynamic posts are hidden."),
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

function getPopupSwitchConfirmCopy(
    targetMode: ChargingListMode,
    listLength: number
): { title: string; summary: string; confirmLabel: string } {
    switch (targetMode) {
        case "allowlist":
            return {
                title: t("bcPopupChargingConfirmAllowTitle", "Switch to Allowlist mode?"),
                summary:
                    listLength > 0
                        ? t(
                              "bcPopupChargingConfirmAllowWithList",
                              `Hides charge-only content for ALL creators except your ${listLength} listed creator(s) (currently treated as Blocklist).`,
                              [String(listLength)]
                          )
                        : t(
                              "bcPopupChargingConfirmAllowEmpty",
                              "Hides charge-only content for ALL creators across Bilibili unless added to your Allowlist."
                          ),
                confirmLabel: t("bcChargingConfirmSwitchToAllow", "Switch to Allowlist"),
            };
        case "blocklist":
            return {
                title: t("bcPopupChargingConfirmBlockTitle", "Switch to Blocklist mode?"),
                summary:
                    listLength > 0
                        ? t(
                              "bcPopupChargingConfirmBlockWithList",
                              `Stops global hiding and treats your ${listLength} listed creator(s) as BLOCKED instead of allowed.`,
                              [String(listLength)]
                          )
                        : t(
                              "bcPopupChargingConfirmBlockEmpty",
                              "Stops global hiding. Charge-only content will only be hidden for creators explicitly added to your Blocklist."
                          ),
                confirmLabel: t("bcChargingConfirmSwitchToBlock", "Switch to Blocklist"),
            };
        default:
            return assertNever(targetMode);
    }
}

export const ChargingFilterBox = React.forwardRef<ChargingFilterBoxHandle, ChargingFilterBoxProps>(
    function ChargingFilterBox({ sendTabMessage, openOptionsAt, hiddenSupported = false, hiddenItems = [] }, ref) {
        const [featureEnabled, setFeatureEnabled] = React.useState<boolean>(
            () => Config.config?.cleanerHideChargingVideos !== false
        );
        const [mode, setMode] = React.useState<ChargingListMode>(() =>
            normalizeChargingListMode(Config.config?.cleanerChargingListMode)
        );
        const [list, setList] = React.useState<ChargingUpEntry[]>(() =>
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
        const [pageUploader, setPageUploader] = React.useState<{ id: string; name: string } | null>(null);
        const [hiddenExpanded, setHiddenExpanded] = React.useState<boolean>(false);
        const [paidExpanded, setPaidExpanded] = React.useState<boolean>(false);
        const [expanded, setExpanded] = React.useState<boolean>(false);
        const [draft, setDraft] = React.useState<string>("");
        const [pendingMode, setPendingMode] = React.useState<ChargingListMode | null>(null);
        const [modeAckChecked, setModeAckChecked] = React.useState<boolean>(false);
        const [refreshNonce, setRefreshNonce] = React.useState<number>(0);

        React.useImperativeHandle(
            ref,
            () => ({
                refreshUploader: () => setRefreshNonce((n) => n + 1),
            }),
            []
        );

        const active = featureEnabled;

        React.useEffect(() => {
            const syncFromConfig = (changes?: StorageChangesObject) => {
                if (
                    changes &&
                    !("cleanerHideChargingVideos" in changes) &&
                    !("cleanerChargingListMode" in changes) &&
                    !("cleanerChargingUpList" in changes) &&
                    !("cleanerChargingPaidAutoAllow" in changes)
                ) {
                    return;
                }
                if (!Config.config) {
                    return;
                }
                setFeatureEnabled(Config.config.cleanerHideChargingVideos !== false);
                setMode(normalizeChargingListMode(Config.config.cleanerChargingListMode));
                setList(normalizeChargingUpList(Config.config.cleanerChargingUpList));
                setPaidAutoAllow(Config.config.cleanerChargingPaidAutoAllow !== false);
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

        React.useEffect(() => {
            if (!pendingMode) {
                return undefined;
            }
            const onKeyDown = (event: KeyboardEvent) => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    setPendingMode(null);
                    setModeAckChecked(false);
                }
            };
            window.addEventListener("keydown", onKeyDown);
            return () => {
                window.removeEventListener("keydown", onKeyDown);
            };
        }, [pendingMode]);

        React.useEffect(() => {
            if (pendingMode === mode) {
                setPendingMode(null);
                setModeAckChecked(false);
            }
        }, [mode, pendingMode]);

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
                const id = "channelID" in raw && typeof raw.channelID === "string" ? raw.channelID.trim() : "";
                const name = "channelName" in raw && typeof raw.channelName === "string" ? raw.channelName.trim() : "";
                if (id || name) {
                    setPageUploader({ id, name: name || `UID ${id}` });
                } else {
                    setPageUploader(null);
                }
            });
            return () => {
                mounted = false;
            };
        }, [refreshNonce]);

        const ensureActive = () => {
            if (!Config.config) {
                return;
            }
            if (!featureEnabled) {
                setFeatureEnabled(true);
                Config.config.cleanerHideChargingVideos = true;
            }
        };

        const handleToggleActive = () => {
            if (!Config.config) {
                return;
            }
            if (active) {
                setFeatureEnabled(false);
                setPendingMode(null);
                setModeAckChecked(false);
                Config.config.cleanerHideChargingVideos = false;
            } else {
                ensureActive();
            }
        };

        const requestModeChange = (nextMode: ChargingListMode) => {
            if (nextMode === mode) {
                setPendingMode(null);
                setModeAckChecked(false);
                if (!active) {
                    ensureActive();
                }
                return;
            }
            setPendingMode(nextMode);
            setModeAckChecked(false);
        };

        const cancelModeChange = () => {
            setPendingMode(null);
            setModeAckChecked(false);
        };

        const confirmModeChange = () => {
            if (!pendingMode || !modeAckChecked) {
                return;
            }
            const nextMode = pendingMode;
            setPendingMode(null);
            setModeAckChecked(false);
            setMode(nextMode);
            if (Config.config) {
                Config.config.cleanerChargingListMode = nextMode;
                ensureActive();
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

        const commitList = (nextList: ChargingUpEntry[], activateIfPaused = false) => {
            const normalized = normalizeChargingUpList(nextList);
            setList(normalized);
            if (Config.config) {
                Config.config.cleanerChargingUpList = normalized;
                if (activateIfPaused) {
                    ensureActive();
                }
            }
        };

        const handleToggleCurrentUploader = () => {
            if (!pageUploader) {
                return;
            }
            const { list: nextList } = toggleUploaderInChargingList(list, pageUploader);
            commitList(nextList, true);
        };

        const handleAddManual = (e: React.FormEvent) => {
            e.preventDefault();
            const entry = parseManualChargingEntry(draft);
            if (!entry) {
                return;
            }
            if (isUploaderInChargingList(entry, list)) {
                setDraft("");
                return;
            }
            commitList([...list, entry], true);
            setDraft("");
        };

        const handleRemoveEntry = (entry: ChargingUpEntry) => {
            const { list: nextList } = toggleUploaderInChargingList(list, entry);
            commitList(nextList, false);
        };

        const nowMs = Date.now();
        const { active: activePaidEntries, expired: expiredPaidEntries } = partitionPaidChargingEntries(paidList, nowMs);
        const currentInList = pageUploader ? isUploaderInChargingList(pageUploader, list) : false;
        const currentPaidEntry =
            pageUploader && paidAutoAllow ? findActivePaidChargingEntry(pageUploader, activePaidEntries, nowMs) : null;
        const { currentActionLabel, listCountLabel, emptyListLabel } = getPopupModeCopy(
            mode,
            currentInList,
            list.length
        );
        const pendingCopy = pendingMode ? getPopupSwitchConfirmCopy(pendingMode, list.length) : null;
        const groupTitle = t("optionsGroupChargingCleaner", "Charge-Only Cleaner");
        const toggleAriaLabel = t("bcToggleChargingCleaner", "Toggle Charge-Only Cleaner");
        const paidToggleAriaLabel = t("bcToggleChargingPaid", "Toggle Paid Creators Auto-Allow");
        const hiddenCount = hiddenItems.length;
        const showHiddenDrawer = hiddenSupported && hiddenExpanded;

        return (
            <section
                className={"sbCard sbChargingBox" + (active ? "" : " sbChargingBox-paused")}
                data-cleaner-group="charging"
                aria-label={groupTitle}
            >
                <div className="sbChargingBox-body">
                    <div className="sbChargingBox-header">
                        <div className="sbChargingBox-titleGroup">
                            <button
                                type="button"
                                role="switch"
                                aria-checked={active}
                                aria-label={toggleAriaLabel}
                                title={toggleAriaLabel}
                                className={"sbChargingToggleDot" + (active ? " on" : "")}
                                data-cleaner-switch="charging"
                                onClick={handleToggleActive}
                            />
                            <svg
                                className="sbHiddenBox-icon sbChargingBox-icon"
                                viewBox="0 0 20 20"
                                width="14"
                                height="14"
                                fill="none"
                                aria-hidden="true"
                            >
                                <path
                                    d="M11.2 2.5L4.8 11h4.8l-.8 6.5L15.2 9h-4.8l.8-6.5Z"
                                    stroke="currentColor"
                                    strokeWidth="1.6"
                                    strokeLinejoin="round"
                                />
                            </svg>
                            <span className="sbChargingBox-title">{groupTitle}</span>
                        </div>
                        <button
                            type="button"
                            className="sbChargingBox-manageBtn"
                            onClick={() => openOptionsAt("charging-rules")}
                        >
                            {t("bcManageRules", "Settings")}
                        </button>
                    </div>

                    <div
                        className="sbChargingMode"
                        role="group"
                        aria-label={t("bcChargingModeLabel", "Charge-only list mode")}
                    >
                        <button
                            type="button"
                            aria-pressed={mode === "blocklist"}
                            data-popup-charging-mode="blocklist"
                            className={
                                "sbChargingMode-btn" +
                                (active && mode === "blocklist" ? " active" : "") +
                                (pendingMode === "blocklist" ? " pending" : "")
                            }
                            onClick={() => requestModeChange("blocklist")}
                        >
                            {t("bcChargingModeBlocklist", "Blocklist")}
                        </button>
                        <button
                            type="button"
                            aria-pressed={mode === "allowlist"}
                            data-popup-charging-mode="allowlist"
                            className={
                                "sbChargingMode-btn" +
                                (active && mode === "allowlist" ? " active" : "") +
                                (pendingMode === "allowlist" ? " pending" : "")
                            }
                            onClick={() => requestModeChange("allowlist")}
                        >
                            {t("bcChargingModeAllowlist", "Allowlist")}
                        </button>
                    </div>

                    {pendingMode && pendingCopy && (
                        <div
                            className="sbChargingConfirm"
                            role="alertdialog"
                            aria-label={pendingCopy.title}
                            data-popup-mode-confirm="true"
                        >
                            <div className="sbChargingConfirm-head">
                                <svg
                                    className="sbChargingConfirm-icon"
                                    viewBox="0 0 18 18"
                                    width="14"
                                    height="14"
                                    fill="none"
                                    aria-hidden="true"
                                >
                                    <path
                                        d="M9 2.6L16 14.8H2L9 2.6Z"
                                        stroke="currentColor"
                                        strokeWidth="1.6"
                                        strokeLinejoin="round"
                                    />
                                    <path
                                        d="M9 7v3.6M9 12.8h.01"
                                        stroke="currentColor"
                                        strokeWidth="1.7"
                                        strokeLinecap="round"
                                    />
                                </svg>
                                <span className="sbChargingConfirm-title">{pendingCopy.title}</span>
                            </div>
                            <p className="sbChargingConfirm-desc">{pendingCopy.summary}</p>
                            {paidAutoAllow && activePaidEntries.length > 0 && (
                                <p className="sbChargingConfirm-note">
                                    {t(
                                        "bcChargingModeConfirmPaidNote",
                                        `${activePaidEntries.length} active auto-detected paid creator(s) will still remain allowed until expiry.`,
                                        [String(activePaidEntries.length)]
                                    )}
                                </p>
                            )}
                            <label className="sbChargingConfirm-ack">
                                <input
                                    type="checkbox"
                                    data-popup-mode-ack="true"
                                    checked={modeAckChecked}
                                    onChange={(e) => setModeAckChecked(e.target.checked)}
                                />
                                <span>
                                    {t(
                                        "bcPopupChargingConfirmAck",
                                        "I understand this changes filtering immediately"
                                    )}
                                </span>
                            </label>
                            <div className="sbChargingConfirm-actions">
                                <button
                                    type="button"
                                    className="sbChargingConfirm-cancel"
                                    data-popup-mode-cancel="true"
                                    onClick={cancelModeChange}
                                >
                                    {t("cancel", "Cancel")}
                                </button>
                                <button
                                    type="button"
                                    className="sbChargingConfirm-apply"
                                    data-popup-mode-confirm-btn="true"
                                    disabled={!modeAckChecked}
                                    onClick={confirmModeChange}
                                >
                                    {pendingCopy.confirmLabel}
                                </button>
                            </div>
                        </div>
                    )}

                    {!active && (
                        <div className="sbChargingPausedNote">
                            {t("bcPopupChargingOff", "Charge-only filter is paused.")}
                        </div>
                    )}

                    {pageUploader && (
                        <div className="sbChargingCurrent">
                            <div className="sbChargingCurrent-info" title={pageUploader.name}>
                                <span className="sbChargingCurrent-name">{pageUploader.name}</span>
                                {pageUploader.id && pageUploader.name !== `UID ${pageUploader.id}` && (
                                    <span className="sbChargingCurrent-uid">UID {pageUploader.id}</span>
                                )}
                                {active && currentPaidEntry && (
                                    <span className="sbChargingCurrent-paid" data-popup-paid-override="true">
                                        {t(
                                            "bcPopupChargingPaidUntil",
                                            `Paid · Allowed until ${formatExpiryDateIso(currentPaidEntry.expiresAt)}`,
                                            [formatExpiryDateIso(currentPaidEntry.expiresAt)]
                                        )}
                                    </span>
                                )}
                            </div>
                            <button
                                type="button"
                                className={"sbChargingCurrent-btn" + (active && currentInList ? " active" : "")}
                                onClick={handleToggleCurrentUploader}
                            >
                                {currentActionLabel}
                            </button>
                        </div>
                    )}
                </div>

                {hiddenSupported && (
                    <div className="sbChargingSection">
                        <button
                            type="button"
                            className="sbChargingSectionToggle"
                            data-charging-hidden-toggle="true"
                            aria-expanded={showHiddenDrawer}
                            aria-controls={HIDDEN_DRAWER_ID}
                            onClick={() => setHiddenExpanded((prev) => !prev)}
                        >
                            <span>{t("bcPopupHiddenTitle", "Hidden on this page")}</span>
                            <span className="sbHiddenBox-right">
                                <span className={"sbHiddenBox-count" + (hiddenCount === 0 ? " is-zero" : "")}>
                                    {hiddenCount}
                                </span>
                                <svg
                                    className={"sbChargingListToggle-caret" + (showHiddenDrawer ? " open" : "")}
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
                            </span>
                        </button>
                        {showHiddenDrawer && (
                            <HiddenItemsDrawerContent
                                drawerId={HIDDEN_DRAWER_ID}
                                items={hiddenItems}
                                enabled={active}
                                titleLabel={groupTitle}
                                emptyText={t("bcPopupHiddenChargingEmpty", "No charge-only items hidden on this page.")}
                            />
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
                            className={"sbChargingToggleDot sbChargingToggleDot-sm" + (paidAutoAllow ? " on" : "")}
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
                        aria-expanded={expanded}
                        aria-controls={DRAWER_ID}
                        onClick={() => setExpanded((prev) => !prev)}
                    >
                        <span>{listCountLabel}</span>
                        <svg
                            className={"sbChargingListToggle-caret" + (expanded ? " open" : "")}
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

                    {expanded && (
                        <div id={DRAWER_ID} className="sbChargingDrawer">
                            <form className="sbChargingAddForm" onSubmit={handleAddManual}>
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

                            {list.length === 0 ? (
                                <div className="sbChargingEmpty">
                                    {!active
                                        ? t("bcPopupChargingOff", "Charge-only filter is paused.")
                                        : emptyListLabel}
                                </div>
                            ) : (
                                <ul className="sbChargingList">
                                    {list.map((entry) => {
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
                                                    onClick={() => handleRemoveEntry(entry)}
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

export default ChargingFilterBox;
