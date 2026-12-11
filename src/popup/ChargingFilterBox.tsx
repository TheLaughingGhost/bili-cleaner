import * as React from "react";
import Config from "../config";
import type { StorageChangesObject } from "../config/config";
import {
    ChargingListMode,
    ChargingUpEntry,
    getChargingEntryKey,
    isUploaderInChargingList,
    normalizeChargingListMode,
    normalizeChargingUpList,
    parseManualChargingEntry,
    toggleUploaderInChargingList,
} from "../content/cleanerCore";
import type { GetPageUploaderInfoResponse, Message } from "../messageTypes";
import { translate as t } from "../utils/i18n";

interface ChargingFilterBoxProps {
    sendTabMessage: (data: Message, callback?: (response: unknown) => void) => void;
    openOptionsAt: (section: string) => void;
}

export interface ChargingFilterBoxHandle {
    refreshUploader: () => void;
}

const DRAWER_ID = "sb-charging-drawer";

export const ChargingFilterBox = React.forwardRef<ChargingFilterBoxHandle, ChargingFilterBoxProps>(
    function ChargingFilterBox({ sendTabMessage, openOptionsAt }, ref) {
        const [masterEnabled, setMasterEnabled] = React.useState<boolean>(
            () => Config.config?.enableUiCleaner !== false
        );
        const [featureEnabled, setFeatureEnabled] = React.useState<boolean>(
            () => Config.config?.cleanerHideChargingVideos !== false
        );
        const [mode, setMode] = React.useState<ChargingListMode>(() =>
            normalizeChargingListMode(Config.config?.cleanerChargingListMode)
        );
        const [list, setList] = React.useState<ChargingUpEntry[]>(() =>
            normalizeChargingUpList(Config.config?.cleanerChargingUpList)
        );
        const [pageUploader, setPageUploader] = React.useState<{ id: string; name: string } | null>(null);
        const [expanded, setExpanded] = React.useState<boolean>(false);
        const [draft, setDraft] = React.useState<string>("");
        const [refreshNonce, setRefreshNonce] = React.useState<number>(0);

        React.useImperativeHandle(
            ref,
            () => ({
                refreshUploader: () => setRefreshNonce((n) => n + 1),
            }),
            []
        );

        const active = masterEnabled && featureEnabled;

        React.useEffect(() => {
            const syncFromConfig = (changes?: StorageChangesObject) => {
                if (
                    changes &&
                    !("enableUiCleaner" in changes) &&
                    !("cleanerHideChargingVideos" in changes) &&
                    !("cleanerChargingListMode" in changes) &&
                    !("cleanerChargingUpList" in changes)
                ) {
                    return;
                }
                if (!Config.config) return;
                setMasterEnabled(Config.config.enableUiCleaner !== false);
                setFeatureEnabled(Config.config.cleanerHideChargingVideos !== false);
                setMode(normalizeChargingListMode(Config.config.cleanerChargingListMode));
                setList(normalizeChargingUpList(Config.config.cleanerChargingUpList));
            };

            Config.configSyncListeners.push(syncFromConfig);
            return () => {
                const idx = Config.configSyncListeners.indexOf(syncFromConfig);
                if (idx >= 0) Config.configSyncListeners.splice(idx, 1);
            };
        }, []);

        const sendTabMessageRef = React.useRef(sendTabMessage);
        sendTabMessageRef.current = sendTabMessage;

        React.useEffect(() => {
            let mounted = true;
            sendTabMessageRef.current({ message: "getPageUploaderInfo" }, (raw) => {
                void chrome.runtime.lastError;
                if (!mounted) return;
                if (!raw || typeof raw !== "object") {
                    setPageUploader(null);
                    return;
                }
                const info = raw as Partial<GetPageUploaderInfoResponse>;
                const id = typeof info.channelID === "string" ? info.channelID.trim() : "";
                const name = typeof info.channelName === "string" ? info.channelName.trim() : "";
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
        if (!Config.config) return;
        if (!masterEnabled) {
            setMasterEnabled(true);
            Config.config.enableUiCleaner = true;
        }
        if (!featureEnabled) {
            setFeatureEnabled(true);
            Config.config.cleanerHideChargingVideos = true;
        }
    };

    const handleToggleActive = () => {
        if (!Config.config) return;
        if (active) {
            setFeatureEnabled(false);
            Config.config.cleanerHideChargingVideos = false;
        } else {
            ensureActive();
        }
    };

    const updateMode = (nextMode: ChargingListMode) => {
        setMode(nextMode);
        if (Config.config) {
            Config.config.cleanerChargingListMode = nextMode;
            ensureActive();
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
        if (!pageUploader) return;
        const { list: nextList } = toggleUploaderInChargingList(list, pageUploader);
        commitList(nextList, true);
    };

    const handleAddManual = (e: React.FormEvent) => {
        e.preventDefault();
        const entry = parseManualChargingEntry(draft);
        if (!entry) return;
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

    const currentInList = pageUploader ? isUploaderInChargingList(pageUploader, list) : false;
    const isAllowlist = mode === "allowlist";

    const currentActionLabel = currentInList
        ? isAllowlist
            ? t("bcPopupChargingRemoveAllow", "Remove from allowlist")
            : t("bcPopupChargingRemoveBlock", "Remove from blocklist")
        : isAllowlist
          ? t("bcPopupChargingAddAllow", "Allow charge-only")
          : t("bcPopupChargingAddBlock", "Hide charge-only");

    return (
        <section
            className={"sbChargingBox" + (active ? "" : " sbChargingBox-paused")}
            aria-label={t("bcChargingTitle", "Filter Charge-Only Videos by Creator")}
        >
            <div className="sbChargingBox-header">
                <div className="sbChargingBox-titleGroup">
                    <button
                        type="button"
                        role="switch"
                        aria-checked={active}
                        aria-label={t("bcChargingShortTitle", "Charge-Only Filter")}
                        className={"sbChargingToggleDot" + (active ? " on" : "")}
                        onClick={handleToggleActive}
                    />
                    <span className="sbChargingBox-title">{t("bcChargingShortTitle", "Charge-Only Filter")}</span>
                    <button
                        type="button"
                        className="sbChargingBox-manageBtn"
                        onClick={() => openOptionsAt("content-filters")}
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
                        className={"sbChargingMode-btn" + (active && mode === "blocklist" ? " active" : "")}
                        onClick={() => updateMode("blocklist")}
                    >
                        {t("bcChargingModeBlocklist", "Blocklist")}
                    </button>
                    <button
                        type="button"
                        aria-pressed={mode === "allowlist"}
                        className={"sbChargingMode-btn" + (active && mode === "allowlist" ? " active" : "")}
                        onClick={() => updateMode("allowlist")}
                    >
                        {t("bcChargingModeAllowlist", "Allowlist")}
                    </button>
                </div>
            </div>

            {!active && (
                <div className="sbChargingPausedNote">{t("bcPopupChargingOff", "Charge-only filter is paused.")}</div>
            )}

            {pageUploader && (
                <div className="sbChargingCurrent">
                    <div className="sbChargingCurrent-info" title={pageUploader.name}>
                        <span className="sbChargingCurrent-name">{pageUploader.name}</span>
                        {pageUploader.id && pageUploader.name !== `UID ${pageUploader.id}` && (
                            <span className="sbChargingCurrent-uid">UID {pageUploader.id}</span>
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

            <button
                type="button"
                className="sbChargingListToggle"
                aria-expanded={expanded}
                aria-controls={DRAWER_ID}
                onClick={() => setExpanded((prev) => !prev)}
            >
                <span>
                    {isAllowlist
                        ? t("bcChargingAllowlistCount", `Allowlist (${list.length})`, [String(list.length)])
                        : t("bcChargingBlocklistCount", `Blocklist (${list.length})`, [String(list.length)])}
                </span>
                <span className={"sbChargingListToggle-caret" + (expanded ? " open" : "")} aria-hidden="true">
                    ▾
                </span>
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
                                : isAllowlist
                                  ? t("bcChargingAllowlistEmpty", "All UPs' charge-only videos are hidden.")
                                  : t("bcPopupChargingBlocklistEmpty", "No UPs added yet.")}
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
                                            title={removeLabel}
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
        </section>
    );
});

export default ChargingFilterBox;
