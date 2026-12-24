import * as React from "react";
import { createPortal } from "react-dom";
import {
    assertNever,
    ChargingListMode,
    ChargingUpEntry,
    getChargingEntryKey,
    isUploaderInChargingList,
    parseManualChargingEntry,
    toggleUploaderInChargingList,
} from "../../content/cleanerCore";
import { translate as t } from "../../utils/i18n";

interface ChargingListControlProps {
    mode: ChargingListMode;
    list: ChargingUpEntry[];
    activePaidCount: number;
    paidAutoAllow: boolean;
    disabled: boolean;
    onModeChange: (mode: ChargingListMode) => void;
    onListChange: (list: ChargingUpEntry[], toastMessage: string) => void;
}

function getChargingModeLabel(mode: ChargingListMode): string {
    switch (mode) {
        case "allowlist":
            return t("bcChargingModeAllowlist", "Allowlist");
        case "blocklist":
            return t("bcChargingModeBlocklist", "Blocklist");
        default:
            return assertNever(mode);
    }
}

function getChargingModeCopy(mode: ChargingListMode): { hint: string; emptyText: string } {
    switch (mode) {
        case "allowlist":
            return {
                hint: t(
                    "bcChargingAllowlistHint",
                    "Hides charge-only videos, dynamic posts, and filter selector for all creators except those listed below."
                ),
                emptyText: t("bcChargingAllowlistEmpty", "All UPs' charge-only videos and dynamic posts are hidden."),
            };
        case "blocklist":
            return {
                hint: t(
                    "bcChargingBlocklistHint",
                    "Hides charge-only videos, dynamic posts, and filter selector only for creators listed below."
                ),
                emptyText: t(
                    "bcChargingBlocklistEmpty",
                    "No UPs added yet. You can also toggle any UP from the extension popup."
                ),
            };
        default:
            return assertNever(mode);
    }
}

function getSwitchImpactCopy(targetMode: ChargingListMode): {
    impactSummary: string;
    listWarning: (count: number) => string;
    confirmButtonLabel: string;
} {
    switch (targetMode) {
        case "allowlist":
            return {
                impactSummary: t(
                    "bcChargingSwitchToAllowImpact",
                    "Charge-only videos, dynamic posts, and Space filters will be hidden for ALL creators across Bilibili unless they are in your Allowlist."
                ),
                listWarning: (count: number) =>
                    t(
                        "bcChargingSwitchToAllowListWarn",
                        `Your current list has ${count} creator(s). Switching will immediately treat those creators as ALLOWED instead of blocked.`,
                        [String(count)]
                    ),
                confirmButtonLabel: t("bcChargingConfirmSwitchToAllow", "Switch to Allowlist"),
            };
        case "blocklist":
            return {
                impactSummary: t(
                    "bcChargingSwitchToBlockImpact",
                    "Global hiding will stop. Charge-only content will become visible across Bilibili except for creators explicitly listed in your Blocklist."
                ),
                listWarning: (count: number) =>
                    t(
                        "bcChargingSwitchToBlockListWarn",
                        `Your current list has ${count} creator(s). Switching will immediately treat those creators as BLOCKED instead of allowed.`,
                        [String(count)]
                    ),
                confirmButtonLabel: t("bcChargingConfirmSwitchToBlock", "Switch to Blocklist"),
            };
        default:
            return assertNever(targetMode);
    }
}

export const ChargingListControl: React.FC<ChargingListControlProps> = ({
    mode,
    list,
    activePaidCount,
    paidAutoAllow,
    disabled,
    onModeChange,
    onListChange,
}) => {
    const [draft, setDraft] = React.useState("");
    const [error, setError] = React.useState("");
    const [pendingMode, setPendingMode] = React.useState<ChargingListMode | null>(null);
    const [ackChecked, setAckChecked] = React.useState(false);
    const cancelBtnRef = React.useRef<HTMLButtonElement | null>(null);
    const modeCopy = getChargingModeCopy(mode);

    React.useEffect(() => {
        if (disabled || pendingMode === mode) {
            setPendingMode(null);
            setAckChecked(false);
        }
    }, [disabled, mode, pendingMode]);

    React.useEffect(() => {
        if (!pendingMode) {
            return undefined;
        }
        cancelBtnRef.current?.focus();
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                setPendingMode(null);
                setAckChecked(false);
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [pendingMode]);

    const requestModeSwitch = (targetMode: ChargingListMode) => {
        if (disabled || targetMode === mode) {
            return;
        }
        setPendingMode(targetMode);
        setAckChecked(false);
    };

    const closeModeModal = () => {
        setPendingMode(null);
        setAckChecked(false);
    };

    const confirmModeSwitch = () => {
        if (!pendingMode || !ackChecked) {
            return;
        }
        const nextMode = pendingMode;
        setPendingMode(null);
        setAckChecked(false);
        onModeChange(nextMode);
    };

    const handleAdd = (e: React.FormEvent) => {
        e.preventDefault();
        const entry = parseManualChargingEntry(draft);
        if (!entry) {
            setError(t("bcChargingErrEmpty", "Enter a creator UID, Space URL, or name."));
            return;
        }
        if (isUploaderInChargingList(entry, list)) {
            setError(t("bcChargingErrDuplicate", "This creator is already in the list."));
            return;
        }
        setDraft("");
        setError("");
        onListChange(
            [...list, entry],
            t("bcChargingToastAdded", `Added ${entry.name}`, [entry.name])
        );
    };

    const handleRemove = (entry: ChargingUpEntry) => {
        const { list: next } = toggleUploaderInChargingList(list, entry);
        onListChange(next, t("bcChargingToastRemoved", `Removed ${entry.name}`, [entry.name]));
    };

    const handleClear = () => {
        onListChange([], t("bcChargingToastCleared", "Cleared charge-only creator list"));
    };

    const pendingImpact = pendingMode ? getSwitchImpactCopy(pendingMode) : null;

    return (
        <div className={`bc-subpanel bc-charging-control ${disabled ? "bc-disabled" : ""}`}>
            <div className="bc-charging-top">
                <div
                    className="bc-charging-mode-group"
                    role="group"
                    aria-label={t("bcChargingModeLabel", "Charge-only list mode")}
                >
                    <button
                        type="button"
                        disabled={disabled}
                        aria-pressed={mode === "blocklist"}
                        data-charging-mode-btn="blocklist"
                        className={`bc-seg-btn ${mode === "blocklist" ? "bc-seg-btn-active" : ""} ${
                            pendingMode === "blocklist" ? "bc-seg-btn-pending" : ""
                        }`}
                        onClick={() => requestModeSwitch("blocklist")}
                    >
                        {t("bcChargingModeBlocklist", "Blocklist")}
                    </button>
                    <button
                        type="button"
                        disabled={disabled}
                        aria-pressed={mode === "allowlist"}
                        data-charging-mode-btn="allowlist"
                        className={`bc-seg-btn ${mode === "allowlist" ? "bc-seg-btn-active" : ""} ${
                            pendingMode === "allowlist" ? "bc-seg-btn-pending" : ""
                        }`}
                        onClick={() => requestModeSwitch("allowlist")}
                    >
                        {t("bcChargingModeAllowlist", "Allowlist")}
                    </button>
                </div>

                <span className="bc-charging-mode-hint">{modeCopy.hint}</span>
            </div>

            <form className="bc-charging-form" onSubmit={handleAdd}>
                <input
                    type="text"
                    className="bc-text-input"
                    maxLength={100}
                    disabled={disabled}
                    value={draft}
                    onChange={(e) => {
                        setDraft(e.target.value);
                        if (error) {
                            setError("");
                        }
                    }}
                    placeholder={t("bcChargingAddPlaceholder", "UID, Space URL, or UP name")}
                    aria-label={t("bcChargingAddPlaceholder", "UID, Space URL, or UP name")}
                />
                <button type="submit" className="bc-add-btn" disabled={disabled || !draft.trim()}>
                    {t("bcAdd", "Add")}
                </button>
                {list.length > 0 && (
                    <button type="button" className="bc-ghost-btn" disabled={disabled} onClick={handleClear}>
                        {t("bcClearAll", "Clear All")}
                    </button>
                )}
            </form>

            {error && (
                <div className="bc-error" role="alert">
                    {error}
                </div>
            )}

            {list.length === 0 ? (
                <div className="bc-charging-empty">{modeCopy.emptyText}</div>
            ) : (
                <div className="bc-charging-chips">
                    {list.map((entry) => {
                        const key = getChargingEntryKey(entry);
                        const removeLabel = `${t("remove", "Remove")} ${entry.name}`;
                        return (
                            <span key={key} className="bc-charging-chip">
                                {entry.id ? (
                                    <a
                                        href={`https://space.bilibili.com/${encodeURIComponent(entry.id)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="bc-charging-chip-link"
                                        title={`UID ${entry.id}`}
                                    >
                                        {entry.name}
                                        {entry.name !== `UID ${entry.id}` && (
                                            <span className="bc-charging-chip-uid">#{entry.id}</span>
                                        )}
                                    </a>
                                ) : (
                                    <span className="bc-charging-chip-name">{entry.name}</span>
                                )}
                                <button
                                    type="button"
                                    className="bc-charging-chip-remove"
                                    disabled={disabled}
                                    aria-label={removeLabel}
                                    data-bc-tip={removeLabel}
                                    data-bc-tip-align="right"
                                    onClick={() => handleRemove(entry)}
                                >
                                    ×
                                </button>
                            </span>
                        );
                    })}
                </div>
            )}

            {pendingMode &&
                pendingImpact &&
                typeof document !== "undefined" &&
                document.body &&
                createPortal(
                    <div
                        className="bc-mode-confirm-backdrop"
                        data-charging-mode-modal="true"
                        onMouseDown={(e) => {
                            if (e.target === e.currentTarget) {
                                closeModeModal();
                            }
                        }}
                    >
                        <div
                            className="bc-mode-confirm-dialog"
                            role="alertdialog"
                            aria-modal="true"
                            aria-labelledby="bc-charging-mode-modal-title"
                            aria-describedby="bc-charging-mode-modal-desc"
                        >
                            <div className="bc-mode-confirm-head">
                                <span className="bc-mode-confirm-icon" aria-hidden="true">
                                    <svg viewBox="0 0 20 20" width="20" height="20" fill="none">
                                        <path
                                            d="M10 3.2L17.6 16.5H2.4L10 3.2Z"
                                            stroke="currentColor"
                                            strokeWidth="1.7"
                                            strokeLinejoin="round"
                                        />
                                        <path
                                            d="M10 8v4.2M10 14.4h.01"
                                            stroke="currentColor"
                                            strokeWidth="1.8"
                                            strokeLinecap="round"
                                        />
                                    </svg>
                                </span>
                                <div className="bc-mode-confirm-head-copy">
                                    <h3 id="bc-charging-mode-modal-title" className="bc-mode-confirm-title">
                                        {t("bcChargingModeConfirmTitle", "Switch Charge-Only Clean Mode?")}
                                    </h3>
                                    <div className="bc-mode-transition">
                                        <span className="bc-mode-pill">{getChargingModeLabel(mode)}</span>
                                        <span className="bc-mode-arrow" aria-hidden="true">
                                            →
                                        </span>
                                        <span className="bc-mode-pill bc-mode-pill-target">
                                            {getChargingModeLabel(pendingMode)}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div id="bc-charging-mode-modal-desc" className="bc-mode-confirm-body">
                                <p className="bc-mode-confirm-impact">{pendingImpact.impactSummary}</p>
                                {list.length > 0 && (
                                    <div className="bc-mode-confirm-callout bc-mode-confirm-callout-warn">
                                        {pendingImpact.listWarning(list.length)}
                                    </div>
                                )}
                                {paidAutoAllow && activePaidCount > 0 && (
                                    <div className="bc-mode-confirm-callout bc-mode-confirm-callout-info">
                                        {t(
                                            "bcChargingModeConfirmPaidNote",
                                            `${activePaidCount} active auto-detected paid creator(s) will still remain allowed until expiry.`,
                                            [String(activePaidCount)]
                                        )}
                                    </div>
                                )}

                                <label className="bc-mode-confirm-ack">
                                    <input
                                        type="checkbox"
                                        data-charging-mode-ack="true"
                                        checked={ackChecked}
                                        onChange={(e) => setAckChecked(e.target.checked)}
                                    />
                                    <span>
                                        {t(
                                            "bcChargingModeConfirmAck",
                                            "I understand this immediately changes how charge-only content is hidden across Bilibili."
                                        )}
                                    </span>
                                </label>
                            </div>

                            <div className="bc-mode-confirm-footer">
                                <button
                                    ref={cancelBtnRef}
                                    type="button"
                                    className="bc-ghost-btn"
                                    data-charging-mode-cancel="true"
                                    onClick={closeModeModal}
                                >
                                    {t("cancel", "Cancel")}
                                </button>
                                <button
                                    type="button"
                                    className="bc-warn-btn"
                                    data-charging-mode-confirm="true"
                                    disabled={!ackChecked}
                                    onClick={confirmModeSwitch}
                                >
                                    {pendingImpact.confirmButtonLabel}
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
};
