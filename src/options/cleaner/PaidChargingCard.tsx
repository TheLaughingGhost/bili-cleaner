import * as React from "react";
import {
    formatExpiryDateIso,
    getRemainingExpiryParts,
    PaidChargingSyncState,
    PaidChargingUpEntry,
    partitionPaidChargingEntries,
} from "../../utils/paidChargingCore";
import { translate as t } from "../../utils/i18n";

export interface PaidChargingCardProps {
    cleanerEnabled: boolean;
    enabled: boolean;
    entries: readonly PaidChargingUpEntry[];
    syncState: PaidChargingSyncState;
    syncing: boolean;
    onToggleEnabled: (next: boolean) => void;
    onSyncNow: () => void;
    onRemoveEntry: (entry: PaidChargingUpEntry) => void;
    onClearExpired: () => void;
    onClearAll: () => void;
}

function formatClock(timestampMs: number): string {
    const date = new Date(timestampMs);
    if (Number.isNaN(date.getTime())) {
        return "";
    }
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
}

function formatRemainingBadge(expiresAtMs: number, nowMs: number): { text: string; expired: boolean } {
    const dateStr = formatExpiryDateIso(expiresAtMs);
    const parts = getRemainingExpiryParts(expiresAtMs, nowMs);
    if (parts.expired) {
        return {
            expired: true,
            text: dateStr
                ? t("bcChargingPaidExpiredOn", `Expired ${dateStr}`, [dateStr])
                : t("bcChargingPaidExpired", "Expired"),
        };
    }

    let remainingText: string;
    if (parts.days >= 1) {
        remainingText = t("bcChargingPaidDaysLeft", `${parts.days}d left`, [String(parts.days)]);
    } else if (parts.hours >= 1) {
        remainingText = t("bcChargingPaidHoursLeft", `${parts.hours}h left`, [String(parts.hours)]);
    } else {
        remainingText = t("bcChargingPaidUnderHourLeft", "< 1h left");
    }

    return {
        expired: false,
        text: dateStr
            ? t("bcChargingPaidUntilWithLeft", `Until ${dateStr} · ${remainingText}`, [dateStr, remainingText])
            : remainingText,
    };
}

export const PaidChargingCard: React.FC<PaidChargingCardProps> = ({
    cleanerEnabled,
    enabled,
    entries,
    syncState,
    syncing,
    onToggleEnabled,
    onSyncNow,
    onRemoveEntry,
    onClearExpired,
    onClearAll,
}) => {
    const nowMs = Date.now();
    const { active, expired } = partitionPaidChargingEntries(entries, nowMs);
    const effectiveActive = cleanerEnabled && enabled;
    const toggleTitle = t("bcChargingPaidTitle", "Auto-Detected Paid Creators");

    let statusTone = "idle";
    let statusText = t("bcChargingPaidStatusNever", "Not synced yet");
    if (syncing) {
        statusTone = "syncing";
        statusText = t("bcChargingPaidStatusSyncing", "Checking Bilibili monthly charges...");
    } else if (syncState.status === "not-logged-in") {
        statusTone = "warn";
        statusText = t(
            "bcChargingPaidStatusLoggedOut",
            "Not signed in to Bilibili — sign in to auto-detect paid creators."
        );
    } else if (syncState.status === "error") {
        statusTone = "error";
        statusText = syncState.error
            ? t("bcChargingPaidStatusErrorDetail", `Sync failed: ${syncState.error}`, [syncState.error])
            : t("bcChargingPaidStatusError", "Sync failed — try again later.");
    } else if (syncState.lastSyncedAt !== null) {
        statusTone = "ok";
        const clock = formatClock(syncState.lastSyncedAt);
        statusText = t(
            "bcChargingPaidStatusSynced",
            `Synced ${clock} · ${active.length} active`,
            [clock, String(active.length)]
        );
    }

    return (
        <div
            className={`bc-card ${effectiveActive ? "bc-card-on" : ""} ${!cleanerEnabled ? "bc-disabled" : ""}`}
            data-cleaner-key="cleanerChargingPaidAutoAllow"
            data-paid-charging-card="true"
        >
            <div className="bc-card-row">
                <div className="bc-card-copy">
                    <div className="bc-card-title-row">
                        <span className="bc-card-title">{toggleTitle}</span>
                        <span className={`bc-badge ${effectiveActive ? "bc-paid-override-badge" : ""}`}>
                            {t("bcChargingPaidOverrideBadge", "Overrides Allowlist & Blocklist")}
                        </span>
                    </div>
                    <div className="bc-card-desc">
                        {t(
                            "bcChargingPaidDesc",
                            "Automatically detects creators you pay for on Bilibili (monthly charge) and keeps their charge-only content allowed until each subscription expires. Active paid creators override both Allowlist and Blocklist."
                        )}
                    </div>
                </div>
                <label className="switch bc-switch">
                    <input
                        type="checkbox"
                        aria-label={toggleTitle}
                        checked={enabled}
                        disabled={!cleanerEnabled}
                        onChange={(e) => onToggleEnabled(e.target.checked)}
                    />
                    <span className="slider round" />
                </label>
            </div>

            <div className="bc-subpanel bc-paid-panel">
                {!enabled && cleanerEnabled && (
                    <div className="bc-paid-paused-banner" role="status">
                        {t(
                            "bcChargingPaidDisabledBanner",
                            "Paid creator auto-allow is disabled. Your Blocklist or Allowlist above applies strictly to all creators."
                        )}
                    </div>
                )}

                <div className="bc-paid-toolbar">
                    <div className={`bc-paid-status bc-paid-status-${statusTone}`}>
                        <span className="bc-paid-status-dot" aria-hidden="true" />
                        <span className="bc-paid-status-text">{statusText}</span>
                    </div>

                    <div className="bc-paid-actions">
                        <button
                            type="button"
                            className="bc-mini-btn bc-paid-sync-btn"
                            data-paid-sync-btn="true"
                            disabled={!cleanerEnabled || syncing}
                            onClick={onSyncNow}
                        >
                            <svg
                                className={`bc-paid-sync-icon ${syncing ? "bc-paid-sync-spinning" : ""}`}
                                viewBox="0 0 16 16"
                                width="13"
                                height="13"
                                fill="none"
                                aria-hidden="true"
                            >
                                <path
                                    d="M13.5 8a5.5 5.5 0 1 1-1.45-3.73M13.5 2.75v2.6h-2.6"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </svg>
                            <span>
                                {syncing
                                    ? t("bcChargingPaidSyncingBtn", "Syncing...")
                                    : t("bcChargingPaidSyncNow", "Sync Now")}
                            </span>
                        </button>
                        {expired.length > 0 && (
                            <button
                                type="button"
                                className="bc-ghost-btn bc-mini-btn"
                                disabled={!cleanerEnabled}
                                onClick={onClearExpired}
                            >
                                {t("bcChargingPaidClearExpired", "Clear Expired")}
                            </button>
                        )}
                        {entries.length > 0 && (
                            <button
                                type="button"
                                className="bc-ghost-btn bc-mini-btn"
                                disabled={!cleanerEnabled}
                                onClick={onClearAll}
                            >
                                {t("bcClearAll", "Clear All")}
                            </button>
                        )}
                    </div>
                </div>

                {entries.length === 0 ? (
                    <div className={`bc-charging-empty ${!enabled ? "bc-paid-dimmed" : ""}`}>
                        {syncState.status === "not-logged-in"
                            ? t(
                                  "bcChargingPaidEmptyLoggedOut",
                                  "Sign in to Bilibili in this browser, then click Sync Now to detect active monthly-charge creators."
                              )
                            : t(
                                  "bcChargingPaidEmpty",
                                  "No active paid (monthly charge) creators detected yet. Click Sync Now to check your signed-in Bilibili account."
                              )}
                    </div>
                ) : (
                    <div
                        className={`bc-paid-list ${!enabled ? "bc-paid-dimmed" : ""}`}
                        data-paid-charging-list="true"
                    >
                        {[...active, ...expired].map((entry) => {
                            const entryKey = entry.id ? `id:${entry.id}` : `name:${entry.name.toLowerCase()}`;
                            const expiryBadge = formatRemainingBadge(entry.expiresAt, nowMs);
                            const removeLabel = `${t("remove", "Remove")} ${entry.name}`;
                            return (
                                <div
                                    key={entryKey}
                                    className={`bc-paid-row ${expiryBadge.expired ? "bc-paid-row-expired" : ""}`}
                                    data-paid-up-id={entry.id || undefined}
                                    data-paid-expired={expiryBadge.expired ? "true" : "false"}
                                >
                                    <div className="bc-paid-row-identity">
                                        {entry.id ? (
                                            <a
                                                href={`https://space.bilibili.com/${encodeURIComponent(entry.id)}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="bc-charging-chip-link bc-paid-name"
                                                title={`UID ${entry.id}`}
                                            >
                                                <span>{entry.name}</span>
                                                {entry.name !== `UID ${entry.id}` && (
                                                    <span className="bc-charging-chip-uid">#{entry.id}</span>
                                                )}
                                            </a>
                                        ) : (
                                            <span className="bc-paid-name">{entry.name}</span>
                                        )}

                                        {entry.tierName && (
                                            <span className="bc-paid-meta-pill">{entry.tierName}</span>
                                        )}
                                        {entry.autoRenew && !expiryBadge.expired && (
                                            <span className="bc-paid-meta-pill bc-paid-renew-pill">
                                                {t("bcChargingPaidAutoRenew", "Auto-renew")}
                                            </span>
                                        )}
                                    </div>

                                    <div className="bc-paid-row-right">
                                        <span
                                            className={`bc-paid-expiry-pill ${
                                                expiryBadge.expired
                                                    ? "bc-paid-expiry-expired"
                                                    : enabled
                                                      ? "bc-paid-expiry-active"
                                                      : "bc-paid-expiry-paused"
                                            }`}
                                        >
                                            {expiryBadge.text}
                                        </span>
                                        <button
                                            type="button"
                                            className="bc-charging-chip-remove"
                                            disabled={!cleanerEnabled}
                                            aria-label={removeLabel}
                                            data-bc-tip={removeLabel}
                                            data-bc-tip-align="right"
                                            onClick={() => onRemoveEntry(entry)}
                                        >
                                            ×
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};
