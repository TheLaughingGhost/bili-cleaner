import * as React from "react";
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
    disabled: boolean;
    onModeChange: (mode: ChargingListMode) => void;
    onListChange: (list: ChargingUpEntry[], toastMessage: string) => void;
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

export const ChargingListControl: React.FC<ChargingListControlProps> = ({
    mode,
    list,
    disabled,
    onModeChange,
    onListChange,
}) => {
    const [draft, setDraft] = React.useState("");
    const [error, setError] = React.useState("");
    const modeCopy = getChargingModeCopy(mode);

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

    return (
        <div className={`bc-subpanel bc-charging-control ${disabled ? "bc-disabled" : ""}`}>
            <div className="bc-charging-top">
                <div className="bc-charging-mode-group" role="group" aria-label={t("bcChargingModeLabel", "Charge-only list mode")}>
                    <button
                        type="button"
                        disabled={disabled}
                        aria-pressed={mode === "blocklist"}
                        className={`bc-seg-btn ${mode === "blocklist" ? "bc-seg-btn-active" : ""}`}
                        onClick={() => onModeChange("blocklist")}
                    >
                        {t("bcChargingModeBlocklist", "Blocklist")}
                    </button>
                    <button
                        type="button"
                        disabled={disabled}
                        aria-pressed={mode === "allowlist"}
                        className={`bc-seg-btn ${mode === "allowlist" ? "bc-seg-btn-active" : ""}`}
                        onClick={() => onModeChange("allowlist")}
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
                        if (error) setError("");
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
                                    title={removeLabel}
                                    onClick={() => handleRemove(entry)}
                                >
                                    ×
                                </button>
                            </span>
                        );
                    })}
                </div>
            )}
        </div>
    );
};
