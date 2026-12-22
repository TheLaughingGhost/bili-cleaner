import * as React from "react";
import { createRoot } from "react-dom/client";
import Config from "../../config";
import { assertNever } from "../../content/cleanerCore";
import { translate as t } from "../../utils/i18n";
import { isCloudBackupStorageKey } from "../../utils/settingsBackupCore";
import { CloudSyncRelation, inspectCloudStorageState } from "../../utils/settingsCloudStorage";
import {
    DisplaySyncState,
    DisplaySyncSummary,
    formatSyncClock,
    LiveSyncSource,
    LiveSyncStatusSnapshot,
    resolveDisplaySyncStatus,
} from "../../utils/syncStatusCore";

const MIN_SYNCING_VISUAL_MS = 360;

export function useLiveSyncStatus(): LiveSyncStatusSnapshot {
    const [rawStatus, setRawStatus] = React.useState<LiveSyncStatusSnapshot>(() => Config.getLiveSyncStatus());
    const [holdSyncing, setHoldSyncing] = React.useState(false);
    const syncingStartedAtRef = React.useRef<number>(0);
    const holdTimerRef = React.useRef<number | null>(null);

    React.useEffect(() => {
        const handleStatus = (next: LiveSyncStatusSnapshot) => {
            if (next.phase === "syncing" || next.pendingWrites > 0) {
                syncingStartedAtRef.current = Date.now();
                if (holdTimerRef.current !== null) {
                    window.clearTimeout(holdTimerRef.current);
                    holdTimerRef.current = null;
                }
                setHoldSyncing(true);
            } else if (syncingStartedAtRef.current > 0) {
                const elapsed = Date.now() - syncingStartedAtRef.current;
                const remaining = MIN_SYNCING_VISUAL_MS - elapsed;
                if (remaining > 20) {
                    if (holdTimerRef.current !== null) {
                        window.clearTimeout(holdTimerRef.current);
                    }
                    holdTimerRef.current = window.setTimeout(() => {
                        holdTimerRef.current = null;
                        syncingStartedAtRef.current = 0;
                        setHoldSyncing(false);
                    }, remaining);
                } else {
                    syncingStartedAtRef.current = 0;
                    setHoldSyncing(false);
                }
            }
            setRawStatus(next);
        };

        Config.syncStatusListeners.push(handleStatus);
        setRawStatus(Config.getLiveSyncStatus());

        const handleOnline = () => {
            Config.reportExternalSyncEvent({ type: "connectivity", online: true });
        };
        const handleOffline = () => {
            Config.reportExternalSyncEvent({ type: "connectivity", online: false });
        };

        window.addEventListener("online", handleOnline);
        window.addEventListener("offline", handleOffline);

        return () => {
            const idx = Config.syncStatusListeners.indexOf(handleStatus);
            if (idx >= 0) {
                Config.syncStatusListeners.splice(idx, 1);
            }
            window.removeEventListener("online", handleOnline);
            window.removeEventListener("offline", handleOffline);
            if (holdTimerRef.current !== null) {
                window.clearTimeout(holdTimerRef.current);
                holdTimerRef.current = null;
            }
        };
    }, []);

    if (holdSyncing && rawStatus.phase !== "error") {
        return {
            ...rawStatus,
            phase: "syncing",
            pendingWrites: Math.max(1, rawStatus.pendingWrites),
        };
    }

    return rawStatus;
}

function getSourceDetailLabel(source: LiveSyncSource): string {
    switch (source) {
        case "local":
            return t("bcSyncStatusSrcLocal", "Local change");
        case "remote":
            return t("bcSyncStatusSrcRemote", "Synced from another device");
        case "batch":
            return t("bcSyncStatusSrcBatch", "Merged settings");
        case "cloud-upload":
            return t("bcSyncStatusSrcCloudUpload", "Chrome Cloud snapshot");
        case "cloud-clear":
            return t("bcSyncStatusSrcCloudClear", "Cloud snapshot cleared");
        case "initial":
            return t("bcSyncStatusSrcAuto", "Auto-sync active");
        default:
            return assertNever(source);
    }
}

export interface DisplaySyncCopy {
    compactLabel: string;
    stripTitle: string;
    stripDetail: string;
    pillText: string;
    tooltip: string;
}

function getCompactLabelForState(state: DisplaySyncState): string {
    switch (state) {
        case "syncing":
            return t("bcSyncLiveSyncingShort", "Syncing...");
        case "synced":
            return t("bcSyncLiveSyncedShort", "Synced");
        case "remote-synced":
            return t("bcSyncLiveRemoteShort", "Updated from cloud");
        case "idle":
            return t("bcSyncLiveIdleShort", "Chrome Sync");
        case "offline":
            return t("bcSyncLiveOfflineShort", "Offline · Local");
        case "cloud-update":
            return t("bcSyncLiveCloudUpdateShort", "Cloud update");
        case "diverged":
            return t("bcSyncLiveDivergedShort", "Cloud diverged");
        case "error":
            return t("bcSyncLiveErrorShort", "Sync error");
        default:
            return assertNever(state);
    }
}

export function getDisplaySyncCopy(summary: DisplaySyncSummary): DisplaySyncCopy {
    const compactLabel = getCompactLabelForState(summary.state);
    const clockWithSec = formatSyncClock(summary.lastSyncedAt, true);
    const sourceLabel = getSourceDetailLabel(summary.lastSource);

    switch (summary.state) {
        case "syncing": {
            const title = t("bcSyncLiveSyncingTitle", "Syncing settings to Chrome...");
            const detail =
                summary.pendingWrites > 1
                    ? t(
                          "bcSyncLiveSyncingPending",
                          `${summary.pendingWrites} sync operation(s) in progress`,
                          [String(summary.pendingWrites)]
                      )
                    : t("bcSyncLiveSyncingOne", "Writing changes to Chrome Sync storage");
            return {
                compactLabel,
                stripTitle: title,
                stripDetail: detail,
                pillText: t("bcSyncLivePillSyncing", "Syncing"),
                tooltip: `${title} — ${detail}`,
            };
        }
        case "error": {
            const title = t("bcSyncLiveErrorTitle", "Chrome Sync attention needed");
            const detail = summary.errorMessage || t("bcSyncLiveErrorDetail", "Last Chrome Sync write failed.");
            return {
                compactLabel,
                stripTitle: title,
                stripDetail: detail,
                pillText: t("bcSyncLivePillError", "Error"),
                tooltip: `${title}: ${detail}`,
            };
        }
        case "offline": {
            const title = t("bcSyncLiveOfflineTitle", "Offline — changes saved locally");
            const detail = t(
                "bcSyncLiveOfflineDetail",
                "Chrome will sync your settings automatically once you are back online."
            );
            return {
                compactLabel,
                stripTitle: title,
                stripDetail: detail,
                pillText: t("bcSyncLivePillOffline", "Offline"),
                tooltip: `${title}. ${detail}`,
            };
        }
        case "diverged": {
            const title = t("bcSyncLiveDivergedTitle", "Live Sync active · Cloud snapshot diverged");
            const detail = t(
                "bcSyncLiveDivergedDetail",
                "Local settings and your Chrome Cloud snapshot both changed — click Download & Merge to review."
            );
            return {
                compactLabel,
                stripTitle: title,
                stripDetail: detail,
                pillText: t("bcSyncRelDiverged", "Diverged"),
                tooltip: `${title}. ${detail}`,
            };
        }
        case "cloud-update": {
            const title = t("bcSyncLiveCloudUpdateTitle", "Live Sync active · Cloud snapshot updated");
            const detail = t(
                "bcSyncLiveCloudUpdateDetail",
                "A newer Chrome Cloud snapshot is available — click Download & Merge to inspect."
            );
            return {
                compactLabel,
                stripTitle: title,
                stripDetail: detail,
                pillText: t("bcSyncRelCloudAhead", "Cloud Update"),
                tooltip: `${title}. ${detail}`,
            };
        }
        case "remote-synced": {
            const title = t("bcSyncLiveRemoteTitle", "Updated from Chrome Sync");
            const detail = clockWithSec
                ? t("bcSyncLiveLastSyncedMeta", `Last synced ${clockWithSec} · ${sourceLabel}`, [
                      clockWithSec,
                      sourceLabel,
                  ])
                : sourceLabel;
            return {
                compactLabel,
                stripTitle: title,
                stripDetail: detail,
                pillText: t("bcSyncLivePillActive", "Live Sync"),
                tooltip: `${title} (${detail})`,
            };
        }
        case "synced": {
            const title = t("bcSyncLiveSyncedTitle", "All settings synced");
            const detail = clockWithSec
                ? t("bcSyncLiveLastSyncedMeta", `Last synced ${clockWithSec} · ${sourceLabel}`, [
                      clockWithSec,
                      sourceLabel,
                  ])
                : sourceLabel;
            return {
                compactLabel,
                stripTitle: title,
                stripDetail: detail,
                pillText: t("bcSyncLivePillActive", "Live Sync"),
                tooltip: `${title} (${detail})`,
            };
        }
        case "idle": {
            const title = t("bcSyncLiveIdleTitle", "Live Chrome Sync active");
            const detail = t(
                "bcSyncLiveIdleDetail",
                "Changes sync automatically across your signed-in Chrome browsers."
            );
            return {
                compactLabel,
                stripTitle: title,
                stripDetail: detail,
                pillText: t("bcSyncLivePillActive", "Live Sync"),
                tooltip: `${title} — ${detail}`,
            };
        }
        default:
            return assertNever(summary.state);
    }
}

export interface LiveSyncStatusStripProps {
    summary: DisplaySyncSummary;
}

export function LiveSyncStatusStrip({ summary }: LiveSyncStatusStripProps): JSX.Element {
    const copy = getDisplaySyncCopy(summary);

    return (
        <div
            className={`bc-live-sync-strip bc-live-sync-tone-${summary.tone}`}
            role="status"
            aria-live="polite"
            data-live-sync-strip="true"
            data-live-sync-state={summary.state}
            data-live-sync-tone={summary.tone}
        >
            <div className="bc-live-sync-main">
                <span
                    className={`bc-live-sync-glyph ${summary.spinning ? "bc-live-sync-spinner" : "bc-live-sync-dot"}`}
                    aria-hidden="true"
                />
                <div className="bc-live-sync-copy">
                    <div className="bc-live-sync-title">{copy.stripTitle}</div>
                    <div className="bc-live-sync-detail">{copy.stripDetail}</div>
                </div>
            </div>
            <span className={`bc-sync-pill bc-live-sync-badge-${summary.tone}`}>{copy.pillText}</span>
        </div>
    );
}

interface SidebarSyncStatusProps {
    onOpenSyncSettings: () => void;
}

export function SidebarSyncStatus({ onOpenSyncSettings }: SidebarSyncStatusProps): JSX.Element {
    const liveStatus = useLiveSyncStatus();
    const [cloudRelation, setCloudRelation] = React.useState<CloudSyncRelation | null>(null);
    const [cloudError, setCloudError] = React.useState<string | null>(null);

    const refreshCloudHint = React.useCallback(async () => {
        try {
            const state = await inspectCloudStorageState();
            setCloudRelation(state.relation);
            setCloudError(state.cloudError);
        } catch {
            // Leave existing hint intact if transient storage read fails.
        }
    }, []);

    React.useEffect(() => {
        void refreshCloudHint();

        const syncListener = () => {
            void refreshCloudHint();
        };
        Config.configSyncListeners.push(syncListener);

        const storageListener = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => {
            if (areaName !== "sync") {
                return;
            }
            for (const key of Object.keys(changes)) {
                if (isCloudBackupStorageKey(key)) {
                    void refreshCloudHint();
                    return;
                }
            }
        };

        if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
            chrome.storage.onChanged.addListener(storageListener);
        }

        return () => {
            const idx = Config.configSyncListeners.indexOf(syncListener);
            if (idx >= 0) {
                Config.configSyncListeners.splice(idx, 1);
            }
            if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
                chrome.storage.onChanged.removeListener(storageListener);
            }
        };
    }, [refreshCloudHint]);

    const summary = resolveDisplaySyncStatus(liveStatus, cloudRelation, cloudError);
    const copy = getDisplaySyncCopy(summary);
    const compactClock = formatSyncClock(summary.lastSyncedAt, false);
    const openHint = t("bcSyncSidebarOpenHint", "Open Settings Backup & Chrome Cloud Sync");

    return (
        <button
            type="button"
            className={`bc-sidebar-sync bc-live-sync-tone-${summary.tone}`}
            data-sidebar-sync-status="true"
            data-live-sync-state={summary.state}
            data-live-sync-tone={summary.tone}
            title={`${copy.tooltip}\n${openHint}`}
            aria-label={`${copy.compactLabel} — ${openHint}`}
            onClick={onOpenSyncSettings}
        >
            <span
                className={`bc-live-sync-glyph ${summary.spinning ? "bc-live-sync-spinner" : "bc-live-sync-dot"}`}
                aria-hidden="true"
            />
            <span className="bc-sidebar-sync-label">{copy.compactLabel}</span>
            {compactClock && !summary.spinning && !summary.needsAttention && (
                <span className="bc-sidebar-sync-time">{compactClock}</span>
            )}
            <svg
                className="bc-sidebar-sync-chevron"
                viewBox="0 0 12 12"
                width="11"
                height="11"
                fill="none"
                aria-hidden="true"
            >
                <path
                    d="M4.5 2.75L7.75 6L4.5 9.25"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>
        </button>
    );
}

export function mountSidebarSyncStatus(
    container: HTMLElement | null,
    onOpenSyncSettings: () => void
): void {
    if (!container) {
        return;
    }
    const root = createRoot(container);
    root.render(<SidebarSyncStatus onOpenSyncSettings={onOpenSyncSettings} />);
}
