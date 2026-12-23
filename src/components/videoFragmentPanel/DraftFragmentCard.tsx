import * as React from "react";
import CompileConfig from "../../../config.json";
import Config from "../../config";
import { resolveCategoryBarColor } from "../../config/categoryColors";
import {
    FragmentActionKind,
    resolveSupportedActionTypes,
    StandalonePreviewState,
} from "../../content/videoFragmentPanelCore";
import { ActionType, Category, SponsorTime } from "../../types";
import { DEFAULT_CATEGORY, isCategory, toActionType } from "../../utils/categoryUtils";
import { getFormattedTime, getFormattedTimeToSeconds } from "../../utils/formating";
import { translate as t } from "../../utils/i18n";

export interface StandalonePreviewLiveBarProps {
    previewState: StandalonePreviewState;
    accentColor: string;
}

function getPhaseLabel(previewState: StandalonePreviewState): string {
    switch (previewState.phase) {
        case "lead-in":
            return t("bcFragmentPreviewLeadIn", "-3s Lead-in");
        case "inside":
            if (previewState.action === "mute") {
                return t("bcFragmentPreviewMuted", "Muted");
            }
            return t("bcFragmentPreviewInside", "Fragment");
        case "lead-out":
            if (previewState.action === "skip" && previewState.hasSkipped) {
                return t("bcFragmentPreviewSkipped", "Skipped · +3s");
            }
            return t("bcFragmentPreviewLeadOut", "+3s Lead-out");
        case "ended":
        default:
            return t("bcFragmentPreviewDone", "Done");
    }
}

export const StandalonePreviewLiveBar: React.FC<StandalonePreviewLiveBarProps> = ({
    previewState,
    accentColor,
}) => {
    const span = Math.max(0.001, previewState.previewEnd - previewState.previewStart);
    const bandLeftPct = Math.max(0, Math.min(100, ((previewState.fragmentStart - previewState.previewStart) / span) * 100));
    const bandWidthPct = Math.max(
        2,
        Math.min(100 - bandLeftPct, ((previewState.fragmentEnd - previewState.fragmentStart) / span) * 100)
    );
    const playheadPct = Math.max(
        0,
        Math.min(100, ((previewState.currentTime - previewState.previewStart) / span) * 100)
    );

    return (
        <div className="bc-vfp-preview-live" data-preview-live={previewState.segmentId}>
            <div className="bc-vfp-preview-live-head">
                <span
                    className={
                        "bc-vfp-phase-badge" + (previewState.phase === "inside" ? " is-inside" : "")
                    }
                    data-preview-phase={previewState.phase}
                    data-preview-skipped={previewState.hasSkipped ? "true" : "false"}
                >
                    {getPhaseLabel(previewState)}
                </span>
                <span className="bc-vfp-preview-live-time">
                    {`${getFormattedTime(previewState.currentTime, true) ?? "0:00.000"} / ${getFormattedTime(previewState.previewEnd, false) ?? "0:00"}`}
                </span>
            </div>
            <div className="bc-vfp-preview-track" aria-hidden="true">
                <div
                    className="bc-vfp-preview-seg-band"
                    style={{
                        left: `${bandLeftPct}%`,
                        width: `${bandWidthPct}%`,
                        backgroundColor: accentColor,
                    }}
                />
                <div
                    className="bc-vfp-preview-playhead"
                    style={{ left: `${playheadPct}%` }}
                />
            </div>
        </div>
    );
};

interface BoundaryRowProps {
    label: string;
    boundIndex: 0 | 1;
    seconds: number | undefined;
    fps: number;
    allowScrollEdit: boolean;
    onNudge: (boundIndex: 0 | 1, deltaFrames: number) => void;
    onCommitTime: (boundIndex: 0 | 1, seconds: number) => void;
    onSetNow: (boundIndex: 0 | 1) => void;
    onSeek: (seconds: number) => void;
}

const BoundaryRow: React.FC<BoundaryRowProps> = ({
    label,
    boundIndex,
    seconds,
    fps,
    allowScrollEdit,
    onNudge,
    onCommitTime,
    onSetNow,
    onSeek,
}) => {
    const formatted = typeof seconds === "number" && Number.isFinite(seconds)
        ? getFormattedTime(seconds, true) ?? "0:00.000"
        : "";
    const [editing, setEditing] = React.useState(false);
    const [dirty, setDirty] = React.useState(false);
    const [draftValue, setDraftValue] = React.useState(formatted);

    React.useEffect(() => {
        if (!dirty) {
            setDraftValue(formatted);
        }
    }, [formatted, dirty]);

    const computeStepFrames = (shiftKey: boolean, altKey: boolean): number => {
        if (altKey) {
            return Math.max(1, Math.round(fps));
        }
        if (shiftKey) {
            return 5;
        }
        return 1;
    };

    const commitDraft = () => {
        setEditing(false);
        if (!dirty) {
            return;
        }
        setDirty(false);
        const parsed = getFormattedTimeToSeconds(draftValue.trim());
        if (parsed !== null && Number.isFinite(parsed) && parsed >= 0) {
            onCommitTime(boundIndex, parsed);
        } else {
            setDraftValue(formatted);
        }
    };

    const frameHint = t("bcFragmentFrameStepHint", "Click: 1 frame | Shift: 5 frames | Alt: 1s");
    const prevFrameLabel = t("bcFragmentPrevFrame", "Previous frame");
    const nextFrameLabel = t("bcFragmentNextFrame", "Next frame");

    if (seconds === undefined) {
        return (
            <div className="bc-vfp-bound-row" data-bound-row={boundIndex}>
                <span className="bc-vfp-bound-label">{label}</span>
                <button
                    type="button"
                    className="bc-vfp-btn bc-vfp-btn-sm bc-vfp-btn-grow"
                    data-action="set-now"
                    data-bound={boundIndex}
                    onClick={() => onSetNow(boundIndex)}
                >
                    {t("sponsorEnd", "End Segment Now")}
                </button>
            </div>
        );
    }

    return (
        <div className="bc-vfp-bound-group" data-bound-row={boundIndex}>
            <div className="bc-vfp-bound-row">
                <span className="bc-vfp-bound-label" title={label}>
                    {label}
                </span>

                <input
                    type="text"
                    className="bc-vfp-time-input"
                    data-bound-input={boundIndex}
                    aria-label={label}
                    value={editing && dirty ? draftValue : formatted}
                    onFocus={(event) => {
                        setEditing(true);
                        setDirty(false);
                        setDraftValue(formatted);
                        event.currentTarget.select();
                    }}
                    onChange={(event) => {
                        setDirty(true);
                        setDraftValue(event.target.value);
                    }}
                    onBlur={commitDraft}
                    onKeyDown={(event) => {
                        event.stopPropagation();
                        if (event.key === "Enter") {
                            commitDraft();
                            event.currentTarget.blur();
                        } else if (event.key === "Escape") {
                            setEditing(false);
                            setDirty(false);
                            setDraftValue(formatted);
                            event.currentTarget.blur();
                        } else if (event.key === "ArrowUp") {
                            event.preventDefault();
                            setDirty(false);
                            onNudge(boundIndex, computeStepFrames(event.shiftKey, event.altKey));
                        } else if (event.key === "ArrowDown") {
                            event.preventDefault();
                            setDirty(false);
                            onNudge(boundIndex, -computeStepFrames(event.shiftKey, event.altKey));
                        }
                    }}
                    onWheel={(event) => {
                        if (!allowScrollEdit) {
                            return;
                        }
                        event.preventDefault();
                        setDirty(false);
                        const direction = event.deltaY < 0 ? 1 : -1;
                        onNudge(boundIndex, direction * computeStepFrames(event.shiftKey, event.altKey));
                    }}
                />

                <button
                    type="button"
                    className="bc-vfp-now-btn"
                    data-action="set-now"
                    data-bound={boundIndex}
                    title={t("bcFragmentSetNowTitle", "Set to current player time")}
                    onClick={() => onSetNow(boundIndex)}
                >
                    {t("bcFragmentNow", "Now")}
                </button>

                <button
                    type="button"
                    className="bc-vfp-mini-icon-btn"
                    data-action="seek-bound"
                    data-bound={boundIndex}
                    title={t("bcFragmentSeekFrame", "Seek & pause at this frame")}
                    aria-label={t("bcFragmentSeekFrame", "Seek & pause at this frame")}
                    onClick={() => onSeek(seconds)}
                >
                    <svg
                        viewBox="0 0 16 16"
                        width="12"
                        height="12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <circle cx="8" cy="8" r="5" />
                        <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
                    </svg>
                </button>
            </div>

            <div className="bc-vfp-frame-pair">
                <button
                    type="button"
                    className="bc-vfp-frame-btn"
                    data-action="frame-dec"
                    data-bound={boundIndex}
                    title={`${prevFrameLabel} (${frameHint})`}
                    aria-label={`${label} ${prevFrameLabel}`}
                    onClick={(event) => onNudge(boundIndex, -computeStepFrames(event.shiftKey, event.altKey))}
                >
                    <svg
                        viewBox="0 0 16 16"
                        width="11"
                        height="11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <line x1="4" y1="3.5" x2="4" y2="12.5" />
                        <polygon points="12.5,3.5 6.5,8 12.5,12.5" fill="currentColor" stroke="none" />
                    </svg>
                    <span>{prevFrameLabel}</span>
                </button>

                <button
                    type="button"
                    className="bc-vfp-frame-btn"
                    data-action="frame-inc"
                    data-bound={boundIndex}
                    title={`${nextFrameLabel} (${frameHint})`}
                    aria-label={`${label} ${nextFrameLabel}`}
                    onClick={(event) => onNudge(boundIndex, computeStepFrames(event.shiftKey, event.altKey))}
                >
                    <span>{nextFrameLabel}</span>
                    <svg
                        viewBox="0 0 16 16"
                        width="11"
                        height="11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <polygon points="3.5,3.5 9.5,8 3.5,12.5" fill="currentColor" stroke="none" />
                        <line x1="12" y1="3.5" x2="12" y2="12.5" />
                    </svg>
                </button>
            </div>
        </div>
    );
};

export interface DraftFragmentCardProps {
    index: number;
    segment: SponsorTime;
    fps: number;
    lockedCategories: Category[];
    allowScrollEdit: boolean;
    isInvalid: boolean;
    activePreview: StandalonePreviewState | null;
    onSelectCategory: (index: number, category: Category) => void;
    onSelectActionType: (index: number, actionType: ActionType) => void;
    onNudgeBoundary: (index: number, boundIndex: 0 | 1, deltaFrames: number) => void;
    onCommitBoundaryTime: (index: number, boundIndex: 0 | 1, seconds: number) => void;
    onSetBoundaryNow: (index: number, boundIndex: 0 | 1) => void;
    onSeekToTime: (seconds: number) => void;
    onToggleStandalonePreview: (segment: SponsorTime) => void;
    onDeleteDraft: (index: number) => void;
    onHoverSegment: (UUID: SponsorTime["UUID"] | null) => void;
}

function getActionLabel(action: FragmentActionKind): string {
    switch (action) {
        case "skip":
            return t("skip", "Skip");
        case "mute":
            return t("mute", "Mute");
        case "full":
            return t("full", "Full Video");
        case "poi":
            return t("poi", "Highlight");
        default:
            return action;
    }
}

function getPermittedCategories(): Category[] {
    const result: Category[] = [];
    for (const rawCat of CompileConfig.categoryList) {
        if (!isCategory(rawCat)) {
            continue;
        }
        const permission = Config.config?.permissions?.[rawCat];
        const canSubmit = typeof permission === "boolean" ? permission : permission?.canSubmit;
        if (!Config.config?.showCategoryWithoutPermission && canSubmit === false) {
            continue;
        }
        result.push(rawCat);
    }
    return result;
}

export const DraftFragmentCard: React.FC<DraftFragmentCardProps> = ({
    index,
    segment,
    fps,
    lockedCategories,
    allowScrollEdit,
    isInvalid,
    activePreview,
    onSelectCategory,
    onSelectActionType,
    onNudgeBoundary,
    onCommitBoundaryTime,
    onSetBoundaryNow,
    onSeekToTime,
    onToggleStandalonePreview,
    onDeleteDraft,
    onHoverSegment,
}) => {
    const categories = React.useMemo(() => getPermittedCategories(), []);
    const supportedActions = React.useMemo(
        () => resolveSupportedActionTypes(segment.category, CompileConfig.categorySupport),
        [segment.category]
    );

    const accentColor = resolveCategoryBarColor(
        Config.config?.barTypes,
        Config.syncDefaults?.barTypes,
        segment.category
    );

    const isPreviewingThis = activePreview?.segmentId === segment.UUID;
    const isFull = segment.actionType === ActionType.Full;
    const isMute = segment.actionType === ActionType.Mute;
    const isPoi = segment.actionType === ActionType.Poi;
    const hasCompletedBounds = isPoi
        ? typeof segment.segment[0] === "number" && Number.isFinite(segment.segment[0])
        : segment.segment.length === 2 &&
          Number.isFinite(segment.segment[0]) &&
          Number.isFinite(segment.segment[1]) &&
          segment.segment[1] > segment.segment[0];

    return (
        <div
            className={
                "bc-vfp-draft-card" +
                (isInvalid ? " is-invalid" : "") +
                (isPreviewingThis ? " is-previewing" : "")
            }
            data-draft-uuid={segment.UUID}
            data-draft-index={index}
            onMouseEnter={() => onHoverSegment(segment.UUID)}
            onMouseLeave={() => onHoverSegment(null)}
        >
            <div className="bc-vfp-draft-top">
                <span
                    className="bc-vfp-cat-dot"
                    style={{ backgroundColor: accentColor }}
                    aria-hidden="true"
                />

                <select
                    className="bc-vfp-select"
                    data-action="draft-category"
                    value={segment.category}
                    aria-label={t("chooseACategory", "Choose a category")}
                    onChange={(event) => {
                        const nextVal = event.target.value;
                        if (isCategory(nextVal)) {
                            onSelectCategory(index, nextVal);
                        }
                    }}
                >
                    <option value={DEFAULT_CATEGORY}>
                        {t("chooseACategory", "Choose a category")}
                    </option>
                    {categories.map((cat) => (
                        <option
                            key={cat}
                            value={cat}
                            className={lockedCategories.includes(cat) ? "is-locked" : undefined}
                        >
                            {t(`category_${cat}`, cat)}
                        </option>
                    ))}
                </select>

                <button
                    type="button"
                    className="bc-vfp-icon-btn is-danger"
                    data-action="delete-draft"
                    title={t("delete", "Delete")}
                    aria-label={t("delete", "Delete")}
                    onClick={() => onDeleteDraft(index)}
                >
                    <svg
                        viewBox="0 0 16 16"
                        width="13"
                        height="13"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <polyline points="2.5 4.5 13.5 4.5" />
                        <path d="M5.5 4.5V3A1 1 0 0 1 6.5 2H9.5A1 1 0 0 1 10.5 3V4.5" />
                        <path d="M4 4.5L4.7 13A1 1 0 0 0 5.7 14H10.3A1 1 0 0 0 11.3 13L12 4.5" />
                    </svg>
                </button>
            </div>

            {segment.category !== DEFAULT_CATEGORY && supportedActions.length > 1 && (
                <div className="bc-vfp-action-pills" role="radiogroup" aria-label={t("actionType", "Action type")}>
                    {supportedActions.map((kind) => {
                        const actionVal = toActionType(kind);
                        const isActive = segment.actionType === actionVal;
                        return (
                            <button
                                key={kind}
                                type="button"
                                role="radio"
                                aria-checked={isActive}
                                data-action="draft-action-type"
                                data-action-type={kind}
                                className={"bc-vfp-action-pill" + (isActive ? " is-active" : "")}
                                onClick={() => onSelectActionType(index, actionVal)}
                            >
                                {getActionLabel(kind)}
                            </button>
                        );
                    })}
                </div>
            )}

            {!isFull && (
                <div className="bc-vfp-bound-rows">
                    <BoundaryRow
                        label={isPoi ? t("bcFragmentPoint", "Point") : t("bcFragmentStart", "Start")}
                        boundIndex={0}
                        seconds={segment.segment[0]}
                        fps={fps}
                        allowScrollEdit={allowScrollEdit}
                        onNudge={(bound, delta) => onNudgeBoundary(index, bound, delta)}
                        onCommitTime={(bound, sec) => onCommitBoundaryTime(index, bound, sec)}
                        onSetNow={(bound) => onSetBoundaryNow(index, bound)}
                        onSeek={onSeekToTime}
                    />
                    {!isPoi && (
                        <BoundaryRow
                            label={t("bcFragmentEnd", "End")}
                            boundIndex={1}
                            seconds={segment.segment.length === 2 ? segment.segment[1] : undefined}
                            fps={fps}
                            allowScrollEdit={allowScrollEdit}
                            onNudge={(bound, delta) => onNudgeBoundary(index, bound, delta)}
                            onCommitTime={(bound, sec) => onCommitBoundaryTime(index, bound, sec)}
                            onSetNow={(bound) => onSetBoundaryNow(index, bound)}
                            onSeek={onSeekToTime}
                        />
                    )}
                </div>
            )}

            {!isFull && hasCompletedBounds && (
                <div className="bc-vfp-draft-preview-row">
                    <button
                        type="button"
                        className={
                            "bc-vfp-preview-btn is-grow" + (isPreviewingThis ? " is-active" : "")
                        }
                        data-action="preview-standalone"
                        title={
                            isPoi
                                ? t("bcFragmentPreviewPoiTooltip", "Jump to this highlight point and play 3 seconds")
                                : isMute
                                  ? t(
                                        "bcFragmentPreviewMuteTooltip",
                                        "Play 3s before, mute this fragment, and play 3s after"
                                    )
                                  : t(
                                        "bcFragmentPreviewStandaloneTooltip",
                                        "Play 3s before, skip this fragment, and play 3s after"
                                    )
                        }
                        onClick={() => onToggleStandalonePreview(segment)}
                    >
                        {isPreviewingThis ? (
                            <svg viewBox="0 0 16 16" width="11" height="11" fill="currentColor" aria-hidden="true">
                                <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
                            </svg>
                        ) : (
                            <svg
                                viewBox="0 0 16 16"
                                width="12"
                                height="12"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                <polygon points="3,3.5 9.5,8 3,12.5" fill="currentColor" stroke="none" />
                                <line x1="12.5" y1="3.5" x2="12.5" y2="12.5" />
                            </svg>
                        )}
                        <span>
                            {isPreviewingThis
                                ? t("bcFragmentPreviewStop", "Stop")
                                : isPoi
                                  ? t("bcFragmentPreviewPoi", "Preview Jump +3s")
                                  : isMute
                                    ? t("bcFragmentPreviewMute", "Preview Mute ±3s")
                                    : t("bcFragmentPreviewStandalone", "Preview Skip ±3s")}
                        </span>
                    </button>
                </div>
            )}

            {isPreviewingThis && activePreview && (
                <StandalonePreviewLiveBar previewState={activePreview} accentColor={accentColor} />
            )}
        </div>
    );
};
