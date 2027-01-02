import * as React from "react";
import { createPortal } from "react-dom";
import { assertNever, formatDurationLabel } from "../../content/cleanerCore";
import { translate as t } from "../../utils/i18n";
import {
    buildMergedSettingsPatch,
    createInitialMergeChoices,
    isRecord,
    MergeChoice,
    MergeDiffEntry,
    MergeEntryStatus,
    SETTINGS_SECTION_ORDER,
    SettingsSectionId,
    ThreeWayMergePlan,
} from "../../utils/settingsBackupCore";

export type MergeModalSource = "chrome-cloud" | "cloud-upload-conflict" | "json-file" | "json-paste";

export interface SettingsMergeApplyPayload {
    patch: Record<string, unknown>;
    resultingSettings: Record<string, unknown>;
    appliedChangeCount: number;
    alsoUploadToCloud: boolean;
}

export interface SettingsMergeModalProps {
    plan: ThreeWayMergePlan;
    source: MergeModalSource;
    baseLabel: string;
    incomingLabel: string;
    incomingVersion?: string;
    incomingTimestamp?: string;
    currentLocalSettings: Record<string, unknown>;
    applying: boolean;
    errorMessage: string | null;
    showUploadAfterApply: boolean;
    onCancel: () => void;
    onApply: (payload: SettingsMergeApplyPayload) => void;
}

type MergeFilterTab = "all" | "conflicts" | "auto";

function getSectionLabel(section: SettingsSectionId): string {
    switch (section) {
        case "ui-cleaner":
            return t("optionsGroupUiCleaner", "UI Cleaner");
        case "text-rules":
            return t("bcTabTextRules", "Text Rules");
        case "attribute-rules":
            return t("bcTabAttributeRules", "Attribute Rules");
        case "creator-cleaner":
            return t("optionsGroupCreatorCleaner", "Creator Cleaner");
        case "video-skipper":
            return t("optionsGroupVideoCleaner", "Video Fragments Cleaner");
        case "shortcuts":
            return t("optionsTabKeyBinds", "Shortcuts");
        case "appearance-server":
            return t("bcSyncSectionAppearanceServer", "Appearance, Server & Data");
        case "account":
            return t("bcSyncSectionAccount", "Account Identity");
        default:
            return assertNever(section);
    }
}

function getSourceBadgeLabel(source: MergeModalSource): string {
    switch (source) {
        case "chrome-cloud":
            return t("bcSyncSourceCloud", "Chrome Cloud");
        case "cloud-upload-conflict":
            return t("bcSyncSourceCloudUpload", "Merge Before Upload");
        case "json-file":
            return t("bcSyncSourceJsonFile", "JSON File");
        case "json-paste":
            return t("bcSyncSourceJsonPaste", "Pasted JSON");
        default:
            return assertNever(source);
    }
}

function getStatusBadgeLabel(status: MergeEntryStatus): string {
    switch (status) {
        case "conflict":
            return t("bcSyncStatusConflict", "Conflict");
        case "auto-merged":
            return t("bcSyncStatusAutoMerged", "Auto-Merged");
        case "incoming-only":
            return t("bcSyncStatusIncoming", "Incoming");
        case "local-only":
            return t("bcSyncStatusLocalOnly", "Local Only");
        default:
            return assertNever(status);
    }
}

function formatKeybindPreview(raw: unknown): string {
    if (raw === null || raw === undefined) {
        return t("bcSyncValueUnbound", "Unbound");
    }
    if (!isRecord(raw) || typeof raw.key !== "string" || !raw.key) {
        return t("bcSyncValueUnbound", "Unbound");
    }
    const parts: string[] = [];
    if (raw.ctrl === true) {
        parts.push("Ctrl");
    }
    if (raw.alt === true) {
        parts.push("Alt");
    }
    if (raw.shift === true) {
        parts.push("Shift");
    }
    const keyLabel = raw.key === " " ? "Space" : raw.key.length === 1 ? raw.key.toUpperCase() : raw.key;
    parts.push(keyLabel);
    return parts.join(" + ");
}

function formatListItemsPreview(kind: MergeDiffEntry["kind"], raw: unknown): string[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const labels: string[] = [];
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (kind === "string-list" && typeof item === "string") {
            labels.push(item);
        } else if ((kind === "charging-list" || kind === "whitelist-list") && isRecord(item)) {
            const id = typeof item.id === "string" ? item.id.trim() : "";
            const name = typeof item.name === "string" ? item.name.trim() : "";
            labels.push(name || (id ? `UID ${id}` : "?"));
        } else if (kind === "creator-local-marks" && isRecord(item)) {
            const cid = typeof item.creatorId === "string" ? item.creatorId.trim() : "";
            const cname = typeof item.creatorName === "string" && item.creatorName.trim() ? item.creatorName.trim() : `UID ${cid}`;
            const ctype = typeof item.creatorType === "string" ? item.creatorType : "?";
            const sign = item.vote === -1 ? "-" : "+";
            labels.push(`${cname} (${sign}${ctype})`);
        } else if ((kind === "category-selections" || kind === "dynamic-sponsor-selections") && isRecord(item)) {
            const name = typeof item.name === "string" ? item.name : "?";
            const opt = typeof item.option === "number" ? item.option : 0;
            labels.push(`${name}:${opt}`);
        } else if (kind === "sponsor-regex-rules" && isRecord(item)) {
            const pat = typeof item.pattern === "string" ? item.pattern : typeof item.id === "string" ? item.id : "?";
            labels.push(pat.length > 26 ? `${pat.slice(0, 25)}...` : pat);
        }
    }
    return labels;
}

function formatScalarPreview(entry: MergeDiffEntry, value: unknown): string {
    if (value === undefined) {
        return t("bcSyncValueUnset", "Default");
    }
    switch (entry.kind) {
        case "boolean":
            return value === true ? t("bcStateOn", "On") : t("bcStateOff", "Off");
        case "number": {
            const num = typeof value === "number" ? value : Number(value);
            if (!Number.isFinite(num)) {
                return String(value);
            }
            if (entry.key === "cleanerMinVideoDuration") {
                return num === 0 ? t("bcDurationOff", "Off") : formatDurationLabel(num);
            }
            if (entry.key === "cleanerFrameStepFps") {
                return `${num} FPS`;
            }
            if (entry.key === "speedUpPlaybackRate") {
                return `${num}x`;
            }
            if (entry.key === "skipSoundVolume") {
                return `${Math.round(num * 100)}%`;
            }
            return String(num);
        }
        case "string": {
            if (value === null || value === "") {
                return t("bcSyncValueEmpty", "Empty");
            }
            const str = String(value);
            if (entry.key === "userID") {
                return str.length > 10 ? `${str.slice(0, 5)}...${str.slice(-4)}` : "***";
            }
            if (entry.key === "cleanerChargingListMode") {
                return str === "allowlist"
                    ? t("bcChargingModeAllowlist", "Allowlist")
                    : t("bcChargingModeBlocklist", "Blocklist");
            }
            if (entry.key === "cleanerTextRulesViewMode") {
                return str === "cards"
                    ? t("bcRulesViewCards", "Compact cards view")
                    : t("bcRulesViewList", "List view");
            }
            if (entry.key === "themeMode") {
                if (str === "light") {
                    return t("themeLight", "Light");
                }
                if (str === "dark") {
                    return t("themeDark", "Dark");
                }
                return t("themeAuto", "Auto");
            }
            if (entry.key === "language") {
                if (str === "en") {
                    return t("languageEn", "English");
                }
                if (str === "zh_TW") {
                    return t("languageZhTW", "Traditional Chinese (zh-TW)");
                }
                if (str === "zh_HK") {
                    return t("languageZhHK", "Traditional Chinese (zh-HK)");
                }
                if (str === "ja") {
                    return t("languageJa", "Japanese (ja)");
                }
                return t("languageAuto", "Auto (Browser)");
            }
            return str.length > 48 ? `${str.slice(0, 47)}...` : str;
        }
        case "keybind":
            return formatKeybindPreview(value);
        case "object": {
            if (!isRecord(value)) {
                return t("bcSyncValueEmpty", "Empty");
            }
            const keys = Object.keys(value);
            if (entry.key === "serverPreferences" && typeof value.primary === "string" && value.primary) {
                return `${value.primary} (${keys.length})`;
            }
            return t("bcSyncObjectPropsCount", `${keys.length} fields`, [String(keys.length)]);
        }
        case "string-list":
        case "charging-list":
        case "creator-local-marks":
        case "whitelist-list":
        case "category-selections":
        case "dynamic-sponsor-selections":
        case "sponsor-regex-rules": {
            const items = formatListItemsPreview(entry.kind, value);
            return t("bcSyncListCount", `${items.length} items`, [String(items.length)]);
        }
        default:
            return assertNever(entry.kind);
    }
}

function renderCellValue(
    entry: MergeDiffEntry,
    value: unknown,
    diffHints?: { added?: string[]; removed?: string[] }
): React.ReactNode {
    if (entry.listDetails !== undefined) {
        const items = formatListItemsPreview(entry.kind, value);
        const previewItems = items.slice(0, 3);
        const remaining = Math.max(0, items.length - previewItems.length);
        const added = diffHints?.added ?? [];
        const removed = diffHints?.removed ?? [];

        return (
            <div className="bc-merge-val-list">
                <div className="bc-merge-val-count">
                    {t("bcSyncListCount", `${items.length} items`, [String(items.length)])}
                </div>
                {(added.length > 0 || removed.length > 0) && (
                    <div className="bc-merge-diff-chips">
                        {added.slice(0, 3).map((label) => (
                            <span key={`add-${label}`} className="bc-merge-chip bc-merge-chip-add">
                                +{label}
                            </span>
                        ))}
                        {added.length > 3 && (
                            <span className="bc-merge-chip bc-merge-chip-add">+{added.length - 3}</span>
                        )}
                        {removed.slice(0, 3).map((label) => (
                            <span key={`rem-${label}`} className="bc-merge-chip bc-merge-chip-rem">
                                -{label}
                            </span>
                        ))}
                        {removed.length > 3 && (
                            <span className="bc-merge-chip bc-merge-chip-rem">-{removed.length - 3}</span>
                        )}
                    </div>
                )}
                {added.length === 0 && removed.length === 0 && previewItems.length > 0 && (
                    <div className="bc-merge-diff-chips">
                        {previewItems.map((label) => (
                            <span key={`item-${label}`} className="bc-merge-chip">
                                {label}
                            </span>
                        ))}
                        {remaining > 0 && (
                            <span className="bc-merge-chip">+{remaining}</span>
                        )}
                    </div>
                )}
            </div>
        );
    }

    const formatted = formatScalarPreview(entry, value);
    if (entry.kind === "boolean") {
        const isOn = value === true;
        return (
            <span className={`bc-merge-bool-pill ${isOn ? "bc-merge-bool-on" : "bc-merge-bool-off"}`}>
                {formatted}
            </span>
        );
    }
    if (entry.kind === "keybind") {
        return <kbd className="bc-merge-kbd">{formatted}</kbd>;
    }
    return <span className="bc-merge-val-text">{formatted}</span>;
}

export function SettingsMergeModal({
    plan,
    source,
    baseLabel,
    incomingLabel,
    incomingVersion,
    incomingTimestamp,
    currentLocalSettings,
    applying,
    errorMessage,
    showUploadAfterApply,
    onCancel,
    onApply,
}: SettingsMergeModalProps): JSX.Element | null {
    const [choices, setChoices] = React.useState<Record<string, MergeChoice>>(() => createInitialMergeChoices(plan));
    const [filterTab, setFilterTab] = React.useState<MergeFilterTab>("all");
    const dialogRef = React.useRef<HTMLDivElement | null>(null);

    React.useEffect(() => {
        setChoices(createInitialMergeChoices(plan));
        setFilterTab("all");
    }, [plan]);

    React.useLayoutEffect(() => {
        if (dialogRef.current) {
            dialogRef.current.focus({ preventScroll: true });
        }
    }, [plan]);

    React.useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !applying) {
                event.preventDefault();
                onCancel();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [applying, onCancel]);

    const unresolvedCount = React.useMemo(() => {
        let count = 0;
        for (let i = 0; i < plan.entries.length; i++) {
            const entry = plan.entries[i];
            const choice = choices[entry.key] ?? entry.defaultChoice;
            if (choice === "unresolved") {
                count += 1;
            }
        }
        return count;
    }, [plan, choices]);

    const previewResult = React.useMemo(() => {
        if (unresolvedCount > 0) {
            return null;
        }
        const built = buildMergedSettingsPatch(plan, choices, currentLocalSettings);
        return built.ok ? built : null;
    }, [plan, choices, currentLocalSettings, unresolvedCount]);

    const visibleEntries = React.useMemo(() => {
        if (filterTab === "conflicts") {
            return plan.entries.filter((entry) => entry.status === "conflict");
        }
        if (filterTab === "auto") {
            return plan.entries.filter((entry) => entry.status !== "conflict");
        }
        return plan.entries;
    }, [plan.entries, filterTab]);

    const groupedEntries = React.useMemo(() => {
        const groups: Array<{ section: SettingsSectionId; items: MergeDiffEntry[]; hasConflict: boolean }> = [];
        for (let i = 0; i < SETTINGS_SECTION_ORDER.length; i++) {
            const section = SETTINGS_SECTION_ORDER[i];
            const sectionItems = visibleEntries.filter((entry) => entry.section === section);
            if (sectionItems.length > 0) {
                const sortedItems = [...sectionItems].sort((a, b) => {
                    const aConflict = a.status === "conflict" ? 0 : 1;
                    const bConflict = b.status === "conflict" ? 0 : 1;
                    return aConflict - bConflict;
                });
                groups.push({
                    section,
                    items: sortedItems,
                    hasConflict: sortedItems[0].status === "conflict",
                });
            }
        }
        groups.sort((a, b) => Number(b.hasConflict) - Number(a.hasConflict));
        return groups;
    }, [visibleEntries]);

    const applyPreset = (preset: "smart" | "local" | "incoming") => {
        const next: Record<string, MergeChoice> = {};
        for (let i = 0; i < plan.entries.length; i++) {
            const entry = plan.entries[i];
            switch (preset) {
                case "smart":
                    next[entry.key] = entry.defaultChoice;
                    break;
                case "local":
                    next[entry.key] = "local";
                    break;
                case "incoming":
                    next[entry.key] = "incoming";
                    break;
                default:
                    next[entry.key] = assertNever(preset);
            }
        }
        setChoices(next);
    };

    const setEntryChoice = (key: string, choice: MergeChoice) => {
        setChoices((prev) => ({ ...prev, [key]: choice }));
    };

    const handleSubmit = (alsoUploadToCloud: boolean) => {
        const built = buildMergedSettingsPatch(plan, choices, currentLocalSettings);
        if (built.ok === false) {
            setFilterTab("conflicts");
            return;
        }
        onApply({
            patch: built.patch,
            resultingSettings: built.resultingSettings,
            appliedChangeCount: built.appliedChangeCount,
            alsoUploadToCloud,
        });
    };

    if (typeof document === "undefined" || !document.body) {
        return null;
    }

    const autoCount = plan.autoMergedCount + plan.incomingOnlyCount + plan.localOnlyCount;

    return createPortal(
        <div
            className="bc-merge-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !applying) {
                    onCancel();
                }
            }}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="bc-merge-modal-title"
                className="bc-merge-modal"
                data-merge-source={source}
            >
                <div className="bc-merge-header">
                    <div className="bc-merge-header-copy">
                        <div className="bc-merge-title-row">
                            <h3 id="bc-merge-modal-title" className="bc-merge-title">
                                {t("bcMergeTitle", "3-Way Settings Merge")}
                            </h3>
                            <span className="bc-badge bc-merge-source-badge">{getSourceBadgeLabel(source)}</span>
                        </div>
                        <div className="bc-merge-subtitle">
                            <span>{t("bcMergeBaseMeta", `Base: ${baseLabel}`, [baseLabel])}</span>
                            <span className="bc-merge-sep">&middot;</span>
                            <span>{t("bcMergeIncomingMeta", `Incoming: ${incomingLabel}`, [incomingLabel])}</span>
                            {incomingVersion && incomingVersion !== "unknown" && (
                                <>
                                    <span className="bc-merge-sep">&middot;</span>
                                    <span>v{incomingVersion}</span>
                                </>
                            )}
                            {incomingTimestamp && (
                                <>
                                    <span className="bc-merge-sep">&middot;</span>
                                    <span>{incomingTimestamp}</span>
                                </>
                            )}
                        </div>
                    </div>
                    <button
                        type="button"
                        className="bc-merge-close"
                        data-bc-tip={t("cancel", "Cancel")}
                        data-bc-tip-pos="bottom"
                        data-bc-tip-align="right"
                        aria-label={t("cancel", "Cancel")}
                        disabled={applying}
                        onClick={onCancel}
                    >
                        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true">
                            <path
                                d="M4 4L12 12M12 4L4 12"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                strokeLinecap="round"
                            />
                        </svg>
                    </button>
                </div>

                <div className="bc-merge-toolbar">
                    <div className="bc-merge-filters" role="tablist" aria-label={t("bcMergeFilterAria", "Filter changes")}>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={filterTab === "all"}
                            data-merge-filter="all"
                            className={`bc-merge-filter-btn ${filterTab === "all" ? "bc-merge-filter-active" : ""}`}
                            onClick={() => setFilterTab("all")}
                        >
                            <span>{t("bcMergeFilterAll", "All Changes")}</span>
                            <span className="bc-count-chip">{plan.entries.length}</span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={filterTab === "conflicts"}
                            data-merge-filter="conflicts"
                            className={`bc-merge-filter-btn ${filterTab === "conflicts" ? "bc-merge-filter-active" : ""}`}
                            onClick={() => setFilterTab("conflicts")}
                        >
                            <span>{t("bcMergeFilterConflicts", "Conflicts")}</span>
                            <span
                                className={`bc-count-chip ${
                                    unresolvedCount > 0 ? "bc-count-chip-warn" : ""
                                }`}
                            >
                                {plan.conflictCount}
                            </span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={filterTab === "auto"}
                            data-merge-filter="auto"
                            className={`bc-merge-filter-btn ${filterTab === "auto" ? "bc-merge-filter-active" : ""}`}
                            onClick={() => setFilterTab("auto")}
                        >
                            <span>{t("bcMergeFilterAuto", "Auto-Resolved")}</span>
                            <span className="bc-count-chip">{autoCount}</span>
                        </button>
                    </div>

                    <div className="bc-merge-presets">
                        <button
                            type="button"
                            className="bc-mini-btn"
                            data-merge-preset="smart"
                            disabled={applying}
                            onClick={() => applyPreset("smart")}
                        >
                            {t("bcMergePresetSmart", "Smart 3-Way")}
                        </button>
                        <button
                            type="button"
                            className="bc-mini-btn"
                            data-merge-preset="local"
                            disabled={applying}
                            onClick={() => applyPreset("local")}
                        >
                            {t("bcMergePresetLocal", "All Local")}
                        </button>
                        <button
                            type="button"
                            className="bc-mini-btn"
                            data-merge-preset="incoming"
                            disabled={applying}
                            onClick={() => applyPreset("incoming")}
                        >
                            {t("bcMergePresetIncoming", "All Incoming")}
                        </button>
                    </div>
                </div>

                <div className="bc-merge-body">
                    {groupedEntries.length === 0 ? (
                        <div className="bc-empty">
                            {t("bcMergeFilterEmpty", "No differences in this filter category.")}
                        </div>
                    ) : (
                        groupedEntries.map((group) => (
                            <div key={group.section} className="bc-merge-section">
                                <div className="bc-merge-section-head">
                                    <span>{getSectionLabel(group.section)}</span>
                                    <span className="bc-count-chip">{group.items.length}</span>
                                </div>

                                <div className="bc-merge-rows">
                                    {group.items.map((entry) => {
                                        const choice = choices[entry.key] ?? entry.defaultChoice;
                                        const isUnresolved = choice === "unresolved";
                                        const entryLabel = t(entry.labelKey, entry.defaultLabel);
                                        const mergedPreview =
                                            entry.canMerge && entry.mergedValue !== undefined
                                                ? formatListItemsPreview(entry.kind, entry.mergedValue)
                                                : null;

                                        return (
                                            <div
                                                key={entry.key}
                                                data-merge-key={entry.key}
                                                data-merge-status={entry.status}
                                                data-merge-choice={choice}
                                                className={`bc-merge-row ${isUnresolved ? "bc-merge-row-unresolved" : ""}`}
                                            >
                                                <div className="bc-merge-row-top">
                                                    <div className="bc-merge-row-title-wrap">
                                                        <span className="bc-merge-row-title">{entryLabel}</span>
                                                        <span className={`bc-merge-status bc-merge-status-${entry.status}`}>
                                                            {getStatusBadgeLabel(entry.status)}
                                                        </span>
                                                    </div>

                                                    <div
                                                        className="bc-segmented bc-merge-choice-group"
                                                        role="radiogroup"
                                                        aria-label={entryLabel}
                                                    >
                                                        <button
                                                            type="button"
                                                            role="radio"
                                                            aria-checked={choice === "local"}
                                                            data-choice="local"
                                                            disabled={applying}
                                                            className={`bc-seg-btn ${choice === "local" ? "bc-seg-btn-active" : ""}`}
                                                            onClick={() => setEntryChoice(entry.key, "local")}
                                                        >
                                                            {t("bcMergeChoiceLocal", "Local")}
                                                        </button>
                                                        {entry.canMerge && (
                                                            <button
                                                                type="button"
                                                                role="radio"
                                                                aria-checked={choice === "merged"}
                                                                data-choice="merged"
                                                                disabled={applying}
                                                                className={`bc-seg-btn ${choice === "merged" ? "bc-seg-btn-active" : ""}`}
                                                                onClick={() => setEntryChoice(entry.key, "merged")}
                                                            >
                                                                {t("bcMergeChoiceMerge", "Merge")}
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            role="radio"
                                                            aria-checked={choice === "incoming"}
                                                            data-choice="incoming"
                                                            disabled={applying}
                                                            className={`bc-seg-btn ${choice === "incoming" ? "bc-seg-btn-active" : ""}`}
                                                            onClick={() => setEntryChoice(entry.key, "incoming")}
                                                        >
                                                            {t("bcMergeChoiceIncoming", "Incoming")}
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="bc-merge-cols">
                                                    <div className="bc-merge-col bc-merge-col-base">
                                                        <div className="bc-merge-col-label">
                                                            {t("bcMergeColBase", "Base")}
                                                        </div>
                                                        <div className="bc-merge-col-val">
                                                            {renderCellValue(entry, entry.baseValue)}
                                                        </div>
                                                    </div>

                                                    <div
                                                        className={`bc-merge-col ${
                                                            choice === "local" ? "bc-merge-col-selected" : ""
                                                        }`}
                                                    >
                                                        <div className="bc-merge-col-label">
                                                            {t("bcMergeColLocal", "Local (Current)")}
                                                        </div>
                                                        <div className="bc-merge-col-val">
                                                            {renderCellValue(entry, entry.localValue, {
                                                                added: entry.listDetails?.localAdded,
                                                                removed: entry.listDetails?.localRemoved,
                                                            })}
                                                        </div>
                                                    </div>

                                                    <div
                                                        className={`bc-merge-col ${
                                                            choice === "incoming" ? "bc-merge-col-selected" : ""
                                                        }`}
                                                    >
                                                        <div className="bc-merge-col-label">
                                                            {t("bcMergeColIncoming", "Incoming")}
                                                        </div>
                                                        <div className="bc-merge-col-val">
                                                            {renderCellValue(entry, entry.incomingValue, {
                                                                added: entry.listDetails?.incomingAdded,
                                                                removed: entry.listDetails?.incomingRemoved,
                                                            })}
                                                        </div>
                                                    </div>
                                                </div>

                                                {choice === "merged" && mergedPreview && (
                                                    <div className="bc-merge-result-strip">
                                                        <span className="bc-merge-result-label">
                                                            {t(
                                                                "bcMergeCombinedPreview",
                                                                `Merged result (${mergedPreview.length} items):`,
                                                                [String(mergedPreview.length)]
                                                            )}
                                                        </span>
                                                        <div className="bc-merge-diff-chips">
                                                            {mergedPreview.slice(0, 6).map((label) => (
                                                                <span key={`m-${label}`} className="bc-merge-chip">
                                                                    {label}
                                                                </span>
                                                            ))}
                                                            {mergedPreview.length > 6 && (
                                                                <span className="bc-merge-chip">
                                                                    +{mergedPreview.length - 6}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>

                {errorMessage && (
                    <div className="bc-merge-error-bar" role="alert">
                        {errorMessage}
                    </div>
                )}

                <div className="bc-merge-footer">
                    <div className="bc-merge-footer-status">
                        {unresolvedCount > 0 ? (
                            <>
                                <span className="bc-merge-dot bc-merge-dot-warn" aria-hidden="true" />
                                <span>
                                    {t(
                                        "bcMergeUnresolvedHint",
                                        `${unresolvedCount} conflict(s) remaining — choose Local or Incoming to continue.`,
                                        [String(unresolvedCount)]
                                    )}
                                </span>
                            </>
                        ) : (
                            <>
                                <span className="bc-merge-dot bc-merge-dot-ok" aria-hidden="true" />
                                <span>
                                    {t(
                                        "bcMergeReadySummary",
                                        `Ready to apply ${previewResult?.appliedChangeCount ?? 0} change(s) (${plan.unchangedCount} unchanged).`,
                                        [
                                            String(previewResult?.appliedChangeCount ?? 0),
                                            String(plan.unchangedCount),
                                        ]
                                    )}
                                </span>
                            </>
                        )}
                    </div>

                    <div className="bc-merge-footer-actions">
                        <button
                            type="button"
                            className="bc-ghost-btn"
                            disabled={applying}
                            onClick={onCancel}
                        >
                            {t("cancel", "Cancel")}
                        </button>
                        {showUploadAfterApply && (
                            <button
                                type="button"
                                className="bc-reset-btn"
                                data-merge-apply-upload="true"
                                disabled={applying || unresolvedCount > 0}
                                onClick={() => handleSubmit(true)}
                            >
                                {applying
                                    ? t("bcSyncWorking", "Syncing...")
                                    : t("bcMergeApplyAndUpload", "Apply & Upload to Cloud")}
                            </button>
                        )}
                        <button
                            type="button"
                            className="bc-add-btn"
                            data-merge-apply="true"
                            disabled={applying || unresolvedCount > 0}
                            onClick={() => handleSubmit(false)}
                        >
                            {applying
                                ? t("bcSyncWorking", "Applying...")
                                : t("bcMergeApply", "Apply Merged Settings")}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
}
