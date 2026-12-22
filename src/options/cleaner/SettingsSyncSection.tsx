import * as React from "react";
import { createRoot } from "react-dom/client";
import Config from "../../config";
import { assertNever } from "../../content/cleanerCore";
import { translate as t } from "../../utils/i18n";
import {
    buildSettingsBackupEnvelope,
    CHROME_SYNC_QUOTA_BYTES,
    computeThreeWayMerge,
    isCloudBackupStorageKey,
    parseSettingsBackupJson,
    ThreeWayMergePlan,
} from "../../utils/settingsBackupCore";
import {
    clearCloudBackupSnapshot,
    CloudStorageSnapshotState,
    CloudSyncRelation,
    getExtensionVersionSafe,
    inspectCloudStorageState,
    readCurrentPortableSettings,
    readDefaultPortableSettings,
    saveLocalMergeBase,
    uploadSettingsToCloud,
} from "../../utils/settingsCloudStorage";
import {
    MergeModalSource,
    SettingsMergeApplyPayload,
    SettingsMergeModal,
} from "./SettingsMergeModal";
import { resolveDisplaySyncStatus } from "../../utils/syncStatusCore";
import { LiveSyncStatusStrip, useLiveSyncStatus } from "./SyncStatusIndicator";

interface PendingMergeSession {
    plan: ThreeWayMergePlan;
    source: MergeModalSource;
    baseLabel: string;
    incomingLabel: string;
    incomingVersion?: string;
    incomingTimestamp?: string;
    incomingSettings: Record<string, unknown>;
    incomingIncludesUserId: boolean;
    cloudChecksum?: string;
    currentLocalSettings: Record<string, unknown>;
    showUploadAfterApply: boolean;
}

interface StatusBanner {
    tone: "ok" | "error" | "info";
    text: string;
}

function formatTimestampShort(isoString?: string | null): string {
    if (!isoString) {
        return "";
    }
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
        return isoString;
    }
    try {
        return new Intl.DateTimeFormat(undefined, {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        }).format(date);
    } catch {
        return date.toISOString().slice(0, 16).replace("T", " ");
    }
}

function formatBytesKb(bytes: number): string {
    const safe = Number.isFinite(bytes) && bytes >= 0 ? bytes : 0;
    return `${(safe / 1024).toFixed(1)} KB`;
}

function getRelationPillMeta(relation: CloudSyncRelation): { label: string; className: string } {
    switch (relation) {
        case "none":
            return {
                label: t("bcSyncRelNone", "No Snapshot"),
                className: "bc-sync-pill-muted",
            };
        case "synced":
            return {
                label: t("bcSyncRelSynced", "Up to Date"),
                className: "bc-sync-pill-ok",
            };
        case "local-ahead":
            return {
                label: t("bcSyncRelLocalAhead", "Local Changes"),
                className: "bc-sync-pill-info",
            };
        case "cloud-ahead":
            return {
                label: t("bcSyncRelCloudAhead", "Cloud Update"),
                className: "bc-sync-pill-info",
            };
        case "diverged":
            return {
                label: t("bcSyncRelDiverged", "Diverged"),
                className: "bc-sync-pill-warn",
            };
        case "corrupted":
            return {
                label: t("bcSyncRelCorrupted", "Damaged"),
                className: "bc-sync-pill-err",
            };
        default:
            return assertNever(relation);
    }
}

export function SettingsSyncSection(): JSX.Element {
    const [cloudState, setCloudState] = React.useState<CloudStorageSnapshotState | null>(null);
    const [loadingCloud, setLoadingCloud] = React.useState(true);
    const [busyAction, setBusyAction] = React.useState<"upload" | "download" | "clear" | "apply" | null>(null);
    const [includeUserId, setIncludeUserId] = React.useState(false);
    const [copiedJson, setCopiedJson] = React.useState(false);
    const [showPasteBox, setShowPasteBox] = React.useState(false);
    const [pasteDraft, setPasteDraft] = React.useState("");
    const [confirmClearCloud, setConfirmClearCloud] = React.useState(false);
    const [banner, setBanner] = React.useState<StatusBanner | null>(null);
    const [pendingMerge, setPendingMerge] = React.useState<PendingMergeSession | null>(null);
    const [mergeError, setMergeError] = React.useState<string | null>(null);

    const fileInputRef = React.useRef<HTMLInputElement | null>(null);
    const copyTimerRef = React.useRef<number | null>(null);
    const bannerTimerRef = React.useRef<number | null>(null);

    const showBanner = React.useCallback((tone: StatusBanner["tone"], text: string) => {
        setBanner({ tone, text });
        if (bannerTimerRef.current !== null) {
            window.clearTimeout(bannerTimerRef.current);
        }
        if (tone !== "error") {
            bannerTimerRef.current = window.setTimeout(() => {
                setBanner(null);
                bannerTimerRef.current = null;
            }, 4500);
        }
    }, []);

    const refreshCloudState = React.useCallback(async (): Promise<CloudStorageSnapshotState | null> => {
        try {
            const next = await inspectCloudStorageState();
            setCloudState(next);
            return next;
        } catch (err) {
            showBanner(
                "error",
                err instanceof Error ? err.message : t("bcSyncErrReadCloud", "Could not read Chrome Cloud storage.")
            );
            return null;
        } finally {
            setLoadingCloud(false);
        }
    }, [showBanner]);

    React.useEffect(() => {
        void refreshCloudState();

        const syncConfigListener = () => {
            void refreshCloudState();
        };
        Config.configSyncListeners.push(syncConfigListener);

        const storageListener = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => {
            if (areaName !== "sync") {
                return;
            }
            for (const key of Object.keys(changes)) {
                if (isCloudBackupStorageKey(key)) {
                    void refreshCloudState();
                    return;
                }
            }
        };

        if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
            chrome.storage.onChanged.addListener(storageListener);
        }

        return () => {
            const idx = Config.configSyncListeners.indexOf(syncConfigListener);
            if (idx >= 0) {
                Config.configSyncListeners.splice(idx, 1);
            }
            if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
                chrome.storage.onChanged.removeListener(storageListener);
            }
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
            if (bannerTimerRef.current !== null) {
                window.clearTimeout(bannerTimerRef.current);
            }
        };
    }, [refreshCloudState]);

    const openMergeFromEnvelope = (params: {
        source: MergeModalSource;
        incomingLabel: string;
        incomingSettings: Record<string, unknown>;
        incomingIncludesUserId: boolean;
        incomingVersion?: string;
        incomingTimestamp?: string;
        cloudChecksum?: string;
        showUploadAfterApply: boolean;
        latestState: CloudStorageSnapshotState | null;
    }) => {
        const allowUserId = params.incomingIncludesUserId;
        const currentLocal = readCurrentPortableSettings({ includeUserId: allowUserId });
        const defaults = readDefaultPortableSettings({ includeUserId: allowUserId });
        const localBase = params.latestState?.localBase ?? null;
        const baseSettings = localBase ? localBase.settings : defaults;
        const baseLabel = localBase
            ? t("bcSyncBaseLastSynced", `Last Sync (${formatTimestampShort(localBase.updatedAt)})`, [
                  formatTimestampShort(localBase.updatedAt),
              ])
            : t("bcSyncBaseDefaults", "Extension Defaults");

        const plan = computeThreeWayMerge({
            base: baseSettings,
            local: currentLocal,
            incoming: params.incomingSettings,
            defaults,
        });

        if (plan.entries.length === 0) {
            if (params.source === "chrome-cloud" && params.cloudChecksum) {
                void saveLocalMergeBase({
                    updatedAt: params.incomingTimestamp ?? new Date().toISOString(),
                    source: "chrome-cloud",
                    cloudChecksum: params.cloudChecksum,
                    settings: params.incomingSettings,
                }).then(() => refreshCloudState());
            }
            showBanner("info", t("bcSyncAlreadyIdentical", "Settings are already identical — nothing to merge."));
            return;
        }

        setMergeError(null);
        setPendingMerge({
            plan,
            source: params.source,
            baseLabel,
            incomingLabel: params.incomingLabel,
            incomingVersion: params.incomingVersion,
            incomingTimestamp: formatTimestampShort(params.incomingTimestamp),
            incomingSettings: params.incomingSettings,
            incomingIncludesUserId: params.incomingIncludesUserId,
            cloudChecksum: params.cloudChecksum,
            currentLocalSettings: currentLocal,
            showUploadAfterApply: params.showUploadAfterApply,
        });
    };

    const handleExportJson = () => {
        const settings = readCurrentPortableSettings({ includeUserId });
        const envelope = buildSettingsBackupEnvelope({
            settings,
            extensionVersion: getExtensionVersionSafe(),
            source: "json-export",
            includesUserId: includeUserId,
        });
        const pretty = `${JSON.stringify(envelope, null, 2)}\n`;
        const blob = new Blob([pretty], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const dateStamp = new Date().toISOString().slice(0, 10);
        const link = document.createElement("a");
        link.href = url;
        link.download = `bili-cleaner-settings-${dateStamp}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 1500);
        showBanner(
            "ok",
            t(
                "bcSyncToastExported",
                `Exported ${Object.keys(envelope.settings).length} settings to JSON file.`,
                [String(Object.keys(envelope.settings).length)]
            )
        );
    };

    const handleCopyJson = async () => {
        const settings = readCurrentPortableSettings({ includeUserId });
        const envelope = buildSettingsBackupEnvelope({
            settings,
            extensionVersion: getExtensionVersionSafe(),
            source: "json-export",
            includesUserId: includeUserId,
        });
        const pretty = JSON.stringify(envelope, null, 2);
        try {
            await navigator.clipboard.writeText(pretty);
            setCopiedJson(true);
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
            copyTimerRef.current = window.setTimeout(() => {
                setCopiedJson(false);
                copyTimerRef.current = null;
            }, 1600);
            showBanner("ok", t("bcSyncToastCopied", "Copied settings JSON to clipboard."));
        } catch {
            showBanner("error", t("bcSyncErrClipboard", "Could not access clipboard. Use Export JSON instead."));
        }
    };

    const handleImportRawJson = async (rawText: string, source: "json-file" | "json-paste", label: string) => {
        const parsed = parseSettingsBackupJson(rawText);
        if (parsed.ok === false) {
            showBanner("error", parsed.error);
            return;
        }
        const latestState = await refreshCloudState();
        setShowPasteBox(false);
        setPasteDraft("");
        openMergeFromEnvelope({
            source,
            incomingLabel: label,
            incomingSettings: parsed.envelope.settings,
            incomingIncludesUserId: parsed.envelope.includesUserId,
            incomingVersion: parsed.envelope.extensionVersion,
            incomingTimestamp: parsed.envelope.exportedAt,
            showUploadAfterApply: true,
            latestState,
        });
    };

    const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) {
            return;
        }
        try {
            const text = await file.text();
            await handleImportRawJson(text, "json-file", file.name);
        } catch {
            showBanner("error", t("bcSyncErrReadFile", "Failed to read the selected JSON file."));
        }
    };

    const handleUploadToCloud = async () => {
        setBusyAction("upload");
        setConfirmClearCloud(false);
        try {
            const latest = await refreshCloudState();
            if (
                latest &&
                latest.cloudEnvelope &&
                latest.cloudMeta &&
                (latest.relation === "diverged" || latest.relation === "cloud-ahead")
            ) {
                openMergeFromEnvelope({
                    source: "cloud-upload-conflict",
                    incomingLabel: t("bcSyncSourceCloud", "Chrome Cloud"),
                    incomingSettings: latest.cloudEnvelope.settings,
                    incomingIncludesUserId: latest.cloudEnvelope.includesUserId,
                    incomingVersion: latest.cloudMeta.extensionVersion,
                    incomingTimestamp: latest.cloudMeta.updatedAt,
                    cloudChecksum: latest.cloudMeta.checksum,
                    showUploadAfterApply: true,
                    latestState: latest,
                });
                return;
            }

            const currentSettings = readCurrentPortableSettings({ includeUserId });
            const uploaded = await uploadSettingsToCloud({
                settings: currentSettings,
                includeUserId,
            });
            if (uploaded.ok === false) {
                showBanner("error", uploaded.error);
                return;
            }
            await refreshCloudState();
            showBanner(
                "ok",
                t(
                    "bcSyncToastUploaded",
                    `Uploaded settings snapshot to Chrome Cloud (${formatBytesKb(uploaded.meta.totalBytes)}).`,
                    [formatBytesKb(uploaded.meta.totalBytes)]
                )
            );
        } finally {
            setBusyAction(null);
        }
    };

    const handleDownloadFromCloud = async () => {
        setBusyAction("download");
        setConfirmClearCloud(false);
        try {
            const latest = await refreshCloudState();
            if (!latest) {
                return;
            }
            if (latest.cloudError) {
                showBanner("error", latest.cloudError);
                return;
            }
            if (!latest.cloudEnvelope || !latest.cloudMeta) {
                showBanner("info", t("bcSyncErrNoCloud", "No settings snapshot found in Chrome Cloud yet."));
                return;
            }

            openMergeFromEnvelope({
                source: "chrome-cloud",
                incomingLabel: t("bcSyncSourceCloud", "Chrome Cloud"),
                incomingSettings: latest.cloudEnvelope.settings,
                incomingIncludesUserId: latest.cloudEnvelope.includesUserId,
                incomingVersion: latest.cloudMeta.extensionVersion,
                incomingTimestamp: latest.cloudMeta.updatedAt,
                cloudChecksum: latest.cloudMeta.checksum,
                showUploadAfterApply: true,
                latestState: latest,
            });
        } finally {
            setBusyAction(null);
        }
    };

    const handleClearCloudSnapshot = async () => {
        setBusyAction("clear");
        try {
            const cleared = await clearCloudBackupSnapshot();
            setConfirmClearCloud(false);
            if (cleared.ok === false) {
                showBanner("error", cleared.error);
                return;
            }
            await refreshCloudState();
            showBanner("ok", t("bcSyncToastClearedCloud", "Cleared Chrome Cloud snapshot."));
        } finally {
            setBusyAction(null);
        }
    };

    const handleApplyMerge = async (payload: SettingsMergeApplyPayload) => {
        if (!pendingMerge) {
            return;
        }
        setBusyAction("apply");
        setMergeError(null);
        try {
            const willReloadForLanguage = Object.prototype.hasOwnProperty.call(payload.patch, "language");
            const effectiveIncludeUserId = includeUserId || pendingMerge.incomingIncludesUserId;
            const isCloudSource =
                pendingMerge.source === "chrome-cloud" || pendingMerge.source === "cloud-upload-conflict";

            if (payload.alsoUploadToCloud) {
                // Upload to Chrome Cloud before applying patch so a language reload cannot interrupt upload.
                const uploaded = await uploadSettingsToCloud({
                    settings: payload.resultingSettings,
                    includeUserId: effectiveIncludeUserId,
                });
                if (uploaded.ok === false) {
                    setMergeError(uploaded.error);
                    return;
                }
            } else if (willReloadForLanguage && isCloudSource && pendingMerge.cloudChecksum) {
                await saveLocalMergeBase({
                    updatedAt: new Date().toISOString(),
                    source: "chrome-cloud",
                    cloudChecksum: pendingMerge.cloudChecksum,
                    settings: pendingMerge.incomingSettings,
                });
            }

            await Config.applySyncBatch(payload.patch);

            if (!payload.alsoUploadToCloud) {
                if (isCloudSource && pendingMerge.cloudChecksum) {
                    await saveLocalMergeBase({
                        updatedAt: new Date().toISOString(),
                        source: "chrome-cloud",
                        cloudChecksum: pendingMerge.cloudChecksum,
                        settings: pendingMerge.incomingSettings,
                    });
                } else if (!cloudState?.localBase) {
                    await saveLocalMergeBase({
                        updatedAt: new Date().toISOString(),
                        source: "json-import",
                        settings: payload.resultingSettings,
                    });
                }
            }

            setPendingMerge(null);
            await refreshCloudState();

            if (payload.alsoUploadToCloud) {
                showBanner(
                    "ok",
                    t(
                        "bcSyncToastMergedAndUploaded",
                        `Applied ${payload.appliedChangeCount} change(s) and updated Chrome Cloud.`,
                        [String(payload.appliedChangeCount)]
                    )
                );
            } else {
                showBanner(
                    "ok",
                    t(
                        "bcSyncToastMerged",
                        `Applied ${payload.appliedChangeCount} merged setting change(s).`,
                        [String(payload.appliedChangeCount)]
                    )
                );
            }
        } catch (err) {
            setMergeError(
                err instanceof Error ? err.message : t("bcSyncErrApply", "Failed to apply merged settings.")
            );
        } finally {
            setBusyAction(null);
        }
    };

    const liveStatus = useLiveSyncStatus();
    const relation = cloudState?.relation ?? "none";
    const relationPill = getRelationPillMeta(relation);
    const liveDisplaySummary = resolveDisplaySyncStatus(
        liveStatus,
        cloudState ? cloudState.relation : null,
        cloudState?.cloudError ?? null
    );
    const bytesInUse = cloudState?.syncBytesInUse ?? 0;
    const quotaBytes = cloudState?.syncQuotaBytes ?? CHROME_SYNC_QUOTA_BYTES;
    const quotaPct = Math.min(100, Math.round((bytesInUse / Math.max(1, quotaBytes)) * 100));
    const quotaToneClass =
        quotaPct >= 90 ? "bc-quota-fill-danger" : quotaPct >= 75 ? "bc-quota-fill-warn" : "";
    const hasCloudSnapshot = Boolean(cloudState?.cloudMeta);
    const isBusy = busyAction !== null;

    return (
        <div className="section bc-sync-section" data-settings-sync-section="true">
            <div className="bc-sync-section-head">
                <div>
                    <h3>{t("bcSyncSectionTitle", "Settings Backup & Chrome Cloud Sync")}</h3>
                    <div className="small-description">
                        {t(
                            "bcSyncSectionDesc",
                            "Live settings stay synced via Chrome Sync automatically. Export/import JSON files across browsers or Prod/Dev builds, or manage an explicit Chrome Cloud snapshot with 3-way merge."
                        )}
                    </div>
                </div>
            </div>

            <LiveSyncStatusStrip summary={liveDisplaySummary} />

            {banner && (
                <div
                    className={`bc-sync-banner bc-sync-banner-${banner.tone}`}
                    role={banner.tone === "error" ? "alert" : "status"}
                    data-sync-banner={banner.tone}
                >
                    <span>{banner.text}</span>
                </div>
            )}

            <div className="bc-sync-grid">
                <div className="bc-sync-card" data-sync-card="json">
                    <div className="bc-sync-card-head">
                        <div className="bc-sync-card-title-row">
                            <span className="bc-sync-card-title">{t("bcSyncJsonTitle", "JSON Export & Import")}</span>
                            <span className="bc-badge">{t("bcSyncJsonBadge", "Portable")}</span>
                        </div>
                        <div className="bc-sync-card-desc">
                            {t(
                                "bcSyncJsonDesc",
                                "Move rules, filters, and keybinds between browsers or Prod and Dev installs. Importing opens the 3-way merge review."
                            )}
                        </div>
                    </div>

                    <div className="bc-sync-actions">
                        <button
                            type="button"
                            className="bc-add-btn"
                            data-sync-action="export-json"
                            disabled={isBusy}
                            onClick={handleExportJson}
                        >
                            {t("bcSyncExportJson", "Export JSON")}
                        </button>
                        <button
                            type="button"
                            className="bc-reset-btn"
                            data-sync-action="copy-json"
                            disabled={isBusy}
                            onClick={() => void handleCopyJson()}
                        >
                            {copiedJson ? t("bcCopied", "Copied") : t("bcSyncCopyJson", "Copy JSON")}
                        </button>
                        <button
                            type="button"
                            className="bc-reset-btn"
                            data-sync-action="import-file"
                            disabled={isBusy}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {t("bcSyncImportFile", "Import File")}
                        </button>
                        <button
                            type="button"
                            className="bc-ghost-btn"
                            data-sync-action="toggle-paste"
                            disabled={isBusy}
                            onClick={() => setShowPasteBox((prev) => !prev)}
                        >
                            {t("bcSyncPasteJson", "Paste JSON")}
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".json,application/json"
                            className="bc-sr-only"
                            data-sync-file-input="true"
                            onChange={(e) => void handleFileSelected(e)}
                        />
                    </div>

                    {showPasteBox && (
                        <div className="bc-sync-paste-box">
                            <textarea
                                className="bc-sync-textarea"
                                rows={4}
                                data-sync-paste-input="true"
                                placeholder={t(
                                    "bcSyncPastePlaceholder",
                                    "Paste exported Bili-Cleaner JSON or chrome.storage.sync JSON here..."
                                )}
                                value={pasteDraft}
                                onChange={(e) => setPasteDraft(e.target.value)}
                            />
                            <div className="bc-sync-paste-actions">
                                <button
                                    type="button"
                                    className="bc-add-btn"
                                    data-sync-action="paste-merge"
                                    disabled={isBusy || !pasteDraft.trim()}
                                    onClick={() =>
                                        void handleImportRawJson(
                                            pasteDraft,
                                            "json-paste",
                                            t("bcSyncSourceJsonPaste", "Pasted JSON")
                                        )
                                    }
                                >
                                    {t("bcSyncReviewMerge", "Review & Merge")}
                                </button>
                                <button
                                    type="button"
                                    className="bc-ghost-btn"
                                    disabled={isBusy}
                                    onClick={() => {
                                        setShowPasteBox(false);
                                        setPasteDraft("");
                                    }}
                                >
                                    {t("cancel", "Cancel")}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                <div className="bc-sync-card" data-sync-card="cloud">
                    <div className="bc-sync-card-head">
                        <div className="bc-sync-card-title-row">
                            <span className="bc-sync-card-title">{t("bcSyncCloudTitle", "Chrome Cloud Snapshot")}</span>
                            <span
                                className={`bc-sync-pill ${relationPill.className}`}
                                data-cloud-relation={relation}
                            >
                                {loadingCloud ? t("bcSyncChecking", "Checking...") : relationPill.label}
                            </span>
                        </div>
                        <div className="bc-sync-card-desc">
                            {t(
                                "bcSyncCloudDesc",
                                "Upload a versioned snapshot to Chrome Cloud or download and 3-way merge it with your current settings."
                            )}
                        </div>
                    </div>

                    <div className="bc-sync-meta-box">
                        <div className="bc-sync-meta-row">
                            <span>
                                {cloudState?.cloudMeta
                                    ? t(
                                          "bcSyncCloudMetaSaved",
                                          `Saved ${formatTimestampShort(cloudState.cloudMeta.updatedAt)} · ${cloudState.cloudMeta.settingCount} settings (${formatBytesKb(cloudState.cloudMeta.totalBytes)})`,
                                          [
                                              formatTimestampShort(cloudState.cloudMeta.updatedAt),
                                              String(cloudState.cloudMeta.settingCount),
                                              formatBytesKb(cloudState.cloudMeta.totalBytes),
                                          ]
                                      )
                                    : cloudState?.cloudError
                                      ? cloudState.cloudError
                                      : t("bcSyncCloudMetaEmpty", "No Chrome Cloud snapshot saved yet.")}
                            </span>
                        </div>
                        <div className="bc-sync-quota-row">
                            <span className="bc-sync-quota-label">
                                {t(
                                    "bcSyncQuotaUsage",
                                    `Chrome Sync quota: ${formatBytesKb(bytesInUse)} / ${formatBytesKb(quotaBytes)}`,
                                    [formatBytesKb(bytesInUse), formatBytesKb(quotaBytes)]
                                )}
                            </span>
                            <span className="bc-sync-quota-pct">{quotaPct}%</span>
                        </div>
                        <div className="bc-sync-quota-track" aria-hidden="true">
                            <div
                                className={`bc-sync-quota-fill ${quotaToneClass}`}
                                style={{ width: `${quotaPct}%` }}
                            />
                        </div>
                    </div>

                    <div className="bc-sync-actions">
                        <button
                            type="button"
                            className="bc-add-btn"
                            data-sync-action="cloud-upload"
                            disabled={isBusy}
                            onClick={() => void handleUploadToCloud()}
                        >
                            {busyAction === "upload"
                                ? t("bcSyncUploading", "Uploading...")
                                : t("bcSyncUploadCloud", "Upload to Cloud")}
                        </button>
                        <button
                            type="button"
                            className="bc-reset-btn"
                            data-sync-action="cloud-download"
                            disabled={isBusy || (!hasCloudSnapshot && !cloudState?.cloudError)}
                            onClick={() => void handleDownloadFromCloud()}
                        >
                            {busyAction === "download"
                                ? t("bcSyncDownloading", "Downloading...")
                                : t("bcSyncDownloadCloud", "Download & Merge")}
                        </button>
                        {(hasCloudSnapshot || cloudState?.cloudError) &&
                            (!confirmClearCloud ? (
                                <button
                                    type="button"
                                    className="bc-link-btn bc-link-danger"
                                    data-sync-action="cloud-clear"
                                    disabled={isBusy}
                                    onClick={() => setConfirmClearCloud(true)}
                                >
                                    {t("bcSyncClearCloud", "Clear Snapshot")}
                                </button>
                            ) : (
                                <div className="bc-confirm-group">
                                    <button
                                        type="button"
                                        className="bc-danger-btn"
                                        data-sync-action="cloud-clear-confirm"
                                        disabled={isBusy}
                                        onClick={() => void handleClearCloudSnapshot()}
                                    >
                                        {t("bcConfirmClear", "Confirm Clear")}
                                    </button>
                                    <button
                                        type="button"
                                        className="bc-ghost-btn"
                                        disabled={isBusy}
                                        onClick={() => setConfirmClearCloud(false)}
                                    >
                                        {t("cancel", "Cancel")}
                                    </button>
                                </div>
                            ))}
                    </div>
                </div>
            </div>

            <div className="bc-sync-footer-bar">
                <label className="bc-sync-checkbox">
                    <input
                        type="checkbox"
                        checked={includeUserId}
                        data-sync-include-userid="true"
                        onChange={(e) => setIncludeUserId(e.target.checked)}
                    />
                    <span>
                        {t(
                            "bcSyncIncludeUserId",
                            "Include anonymous User ID when exporting or uploading (keep unchecked when sharing)"
                        )}
                    </span>
                </label>
                <span className="bc-sync-base-note">
                    {cloudState?.localBase
                        ? t(
                              "bcSyncBaseIndicator",
                              `3-way base: ${formatTimestampShort(cloudState.localBase.updatedAt)}`,
                              [formatTimestampShort(cloudState.localBase.updatedAt)]
                          )
                        : t("bcSyncBaseIndicatorDefault", "3-way base: Extension defaults")}
                </span>
            </div>

            {pendingMerge && (
                <SettingsMergeModal
                    plan={pendingMerge.plan}
                    source={pendingMerge.source}
                    baseLabel={pendingMerge.baseLabel}
                    incomingLabel={pendingMerge.incomingLabel}
                    incomingVersion={pendingMerge.incomingVersion}
                    incomingTimestamp={pendingMerge.incomingTimestamp}
                    currentLocalSettings={pendingMerge.currentLocalSettings}
                    applying={busyAction === "apply"}
                    errorMessage={mergeError}
                    showUploadAfterApply={pendingMerge.showUploadAfterApply}
                    onCancel={() => {
                        setPendingMerge(null);
                        setMergeError(null);
                    }}
                    onApply={(payload) => void handleApplyMerge(payload)}
                />
            )}
        </div>
    );
}

export function mountSettingsSyncSection(container: HTMLElement | null): void {
    if (!container) {
        return;
    }
    const root = createRoot(container);
    root.render(<SettingsSyncSection />);
}
