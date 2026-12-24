import * as React from "react";
import CompileConfig from "../../../config.json";
import Config from "../../config";
import { resolveCategoryBarColor } from "../../config/categoryColors";
import { assertNever } from "../../content/cleanerCore";
import {
    createHoldRepeatController,
    FragmentActionKind,
    HOLD_REPEAT_FRAME_INTERVAL_MS,
    HOLD_REPEAT_SECOND_INTERVAL_MS,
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

type StepActionId = "sec-dec" | "frame-dec" | "frame-inc" | "sec-inc";

interface BoundaryRowProps {
    label: string;
    boundIndex: 0 | 1;
    seconds: number | undefined;
    isSingle: boolean;
    allowScrollEdit: boolean;
    onNudge: (boundIndex: 0 | 1, deltaFrames: number) => void;
    onNudgeSeconds: (boundIndex: 0 | 1, deltaSeconds: number) => void;
    onCommitTime: (boundIndex: 0 | 1, seconds: number) => void;
    onSetNow: (boundIndex: 0 | 1) => void;
    onSeek: (seconds: number) => void;
}

const BoundaryRow: React.FC<BoundaryRowProps> = ({
    label,
    boundIndex,
    seconds,
    isSingle,
    allowScrollEdit,
    onNudge,
    onNudgeSeconds,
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
    const [holdingAction, setHoldingAction] = React.useState<StepActionId | null>(null);

    const holdController = React.useMemo(() => createHoldRepeatController(), []);
    const latestCallbacksRef = React.useRef({ onNudge, onNudgeSeconds, boundIndex });
    latestCallbacksRef.current = { onNudge, onNudgeSeconds, boundIndex };
    const suppressClickActionRef = React.useRef<StepActionId | null>(null);
    const suppressClickTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    const stopHold = React.useCallback(() => {
        holdController.stop();
        setHoldingAction(null);
    }, [holdController]);

    const scheduleSuppressReset = React.useCallback(() => {
        if (suppressClickTimerRef.current !== null) {
            clearTimeout(suppressClickTimerRef.current);
        }
        suppressClickTimerRef.current = setTimeout(() => {
            suppressClickActionRef.current = null;
            suppressClickTimerRef.current = null;
        }, 0);
    }, []);

    React.useEffect(() => {
        if (!dirty) {
            setDraftValue(formatted);
        }
    }, [formatted, dirty]);

    React.useEffect(() => {
        if (seconds === undefined) {
            stopHold();
        }
    }, [seconds, stopHold]);

    React.useEffect(() => {
        if (holdingAction === null) {
            return undefined;
        }
        const handleGlobalStop = () => {
            stopHold();
            scheduleSuppressReset();
        };
        window.addEventListener("pointerup", handleGlobalStop);
        window.addEventListener("pointercancel", handleGlobalStop);
        window.addEventListener("blur", handleGlobalStop);
        return () => {
            window.removeEventListener("pointerup", handleGlobalStop);
            window.removeEventListener("pointercancel", handleGlobalStop);
            window.removeEventListener("blur", handleGlobalStop);
        };
    }, [holdingAction, stopHold, scheduleSuppressReset]);

    React.useEffect(() => {
        return () => {
            holdController.stop();
            if (suppressClickTimerRef.current !== null) {
                clearTimeout(suppressClickTimerRef.current);
                suppressClickTimerRef.current = null;
            }
        };
    }, [holdController]);

    const performStep = React.useCallback((action: StepActionId): void => {
        const {
            onNudge: nudgeFrames,
            onNudgeSeconds: nudgeSecs,
            boundIndex: targetBound,
        } = latestCallbacksRef.current;
        switch (action) {
            case "sec-dec":
                nudgeSecs(targetBound, -1);
                return;
            case "sec-inc":
                nudgeSecs(targetBound, 1);
                return;
            case "frame-dec":
                nudgeFrames(targetBound, -1);
                return;
            case "frame-inc":
                nudgeFrames(targetBound, 1);
                return;
            default:
                return assertNever(action);
        }
    }, []);

    const getHoldHandlers = (action: StepActionId) => {
        const intervalMs =
            action === "sec-dec" || action === "sec-inc"
                ? HOLD_REPEAT_SECOND_INTERVAL_MS
                : HOLD_REPEAT_FRAME_INTERVAL_MS;
        return {
            onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
                if (event.button !== 0) {
                    return;
                }
                event.preventDefault();
                suppressClickActionRef.current = action;
                if (suppressClickTimerRef.current !== null) {
                    clearTimeout(suppressClickTimerRef.current);
                    suppressClickTimerRef.current = null;
                }
                try {
                    event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                    // Synthetic or unsupported pointer events may reject capture.
                }
                setHoldingAction(action);
                holdController.start(() => performStep(action), intervalMs);
            },
            onPointerUp: () => {
                stopHold();
                scheduleSuppressReset();
            },
            onPointerCancel: () => {
                stopHold();
                scheduleSuppressReset();
            },
            onLostPointerCapture: () => {
                stopHold();
                scheduleSuppressReset();
            },
            onContextMenu: () => {
                stopHold();
            },
            onClick: () => {
                if (suppressClickActionRef.current === action) {
                    suppressClickActionRef.current = null;
                    if (suppressClickTimerRef.current !== null) {
                        clearTimeout(suppressClickTimerRef.current);
                        suppressClickTimerRef.current = null;
                    }
                    return;
                }
                performStep(action);
            },
        };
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

    const holdHint = t("bcFragmentHoldToRepeatHint", "Hold to repeat");
    const prevSecondTip = `${t("bcFragmentPrevSecond", "Previous second")} (${holdHint})`;
    const nextSecondTip = `${t("bcFragmentNextSecond", "Next second")} (${holdHint})`;
    const prevFrameTip = `${t("bcFragmentPrevFrame", "Previous frame")} (${holdHint})`;
    const nextFrameTip = `${t("bcFragmentNextFrame", "Next frame")} (${holdHint})`;
    const seekTip = t("bcFragmentSeekFrame", "Seek & pause at this frame");
    const setNowTip = t("bcFragmentSetNowTitle", "Set to current player time");

    const leftTipAlign = boundIndex === 0 ? "left" : "center";
    const rightTipAlign = boundIndex === 1 || isSingle ? "right" : "center";

    if (seconds === undefined) {
        return (
            <div className="bc-vfp-bound-cell is-pending" data-bound-row={boundIndex}>
                <div className="bc-vfp-bound-head">
                    <span className="bc-vfp-bound-label" title={label}>
                        {label}
                    </span>
                </div>
                <button
                    type="button"
                    className="bc-vfp-btn bc-vfp-btn-sm bc-vfp-bound-pending-btn"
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
        <div className="bc-vfp-bound-cell" data-bound-row={boundIndex}>
            <div className="bc-vfp-bound-head">
                <button
                    type="button"
                    className="bc-vfp-bound-text-btn is-start"
                    data-action="seek-bound"
                    data-bound={boundIndex}
                    data-bc-tip={seekTip}
                    data-bc-tip-align={leftTipAlign}
                    aria-label={`${label}: ${seekTip}`}
                    onClick={() => onSeek(seconds)}
                >
                    {t("bcFragmentGoTo", "Go to")}
                </button>

                <span className="bc-vfp-bound-label" title={label}>
                    {label}
                </span>

                <button
                    type="button"
                    className="bc-vfp-bound-text-btn is-end"
                    data-action="set-now"
                    data-bound={boundIndex}
                    data-bc-tip={setNowTip}
                    data-bc-tip-align={rightTipAlign}
                    aria-label={`${label}: ${setNowTip}`}
                    onClick={() => onSetNow(boundIndex)}
                >
                    {t("bcFragmentNow", "Now")}
                </button>
            </div>

            <div className="bc-vfp-time-editor">
                <button
                    type="button"
                    className={
                        "bc-vfp-frame-icon-btn is-left is-outer" +
                        (holdingAction === "sec-dec" ? " is-holding" : "")
                    }
                    data-action="sec-dec"
                    data-bound={boundIndex}
                    data-bc-tip={prevSecondTip}
                    data-bc-tip-align={leftTipAlign}
                    aria-label={`${label}: ${t("bcFragmentPrevSecond", "Previous second")}`}
                    {...getHoldHandlers("sec-dec")}
                >
                    <svg
                        viewBox="0 0 16 16"
                        width="11"
                        height="11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <polyline points="8.5 3.5 4 8 8.5 12.5" />
                        <polyline points="13 3.5 8.5 8 13 12.5" />
                    </svg>
                </button>

                <button
                    type="button"
                    className={
                        "bc-vfp-frame-icon-btn is-left" +
                        (holdingAction === "frame-dec" ? " is-holding" : "")
                    }
                    data-action="frame-dec"
                    data-bound={boundIndex}
                    data-bc-tip={prevFrameTip}
                    data-bc-tip-align={leftTipAlign}
                    aria-label={`${label}: ${t("bcFragmentPrevFrame", "Previous frame")}`}
                    {...getHoldHandlers("frame-dec")}
                >
                    <svg
                        viewBox="0 0 16 16"
                        width="11"
                        height="11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <line x1="4" y1="3.5" x2="4" y2="12.5" />
                        <polyline points="11.5 3.5 6.5 8 11.5 12.5" />
                    </svg>
                </button>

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
                            performStep("frame-inc");
                        } else if (event.key === "ArrowDown") {
                            event.preventDefault();
                            setDirty(false);
                            performStep("frame-dec");
                        }
                    }}
                    onWheel={(event) => {
                        if (!allowScrollEdit) {
                            return;
                        }
                        event.preventDefault();
                        setDirty(false);
                        performStep(event.deltaY < 0 ? "frame-inc" : "frame-dec");
                    }}
                />

                <button
                    type="button"
                    className={
                        "bc-vfp-frame-icon-btn is-right" +
                        (holdingAction === "frame-inc" ? " is-holding" : "")
                    }
                    data-action="frame-inc"
                    data-bound={boundIndex}
                    data-bc-tip={nextFrameTip}
                    data-bc-tip-align={rightTipAlign}
                    aria-label={`${label}: ${t("bcFragmentNextFrame", "Next frame")}`}
                    {...getHoldHandlers("frame-inc")}
                >
                    <svg
                        viewBox="0 0 16 16"
                        width="11"
                        height="11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <polyline points="4.5 3.5 9.5 8 4.5 12.5" />
                        <line x1="12" y1="3.5" x2="12" y2="12.5" />
                    </svg>
                </button>

                <button
                    type="button"
                    className={
                        "bc-vfp-frame-icon-btn is-right is-outer" +
                        (holdingAction === "sec-inc" ? " is-holding" : "")
                    }
                    data-action="sec-inc"
                    data-bound={boundIndex}
                    data-bc-tip={nextSecondTip}
                    data-bc-tip-align={rightTipAlign}
                    aria-label={`${label}: ${t("bcFragmentNextSecond", "Next second")}`}
                    {...getHoldHandlers("sec-inc")}
                >
                    <svg
                        viewBox="0 0 16 16"
                        width="11"
                        height="11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <polyline points="3 3.5 7.5 8 3 12.5" />
                        <polyline points="7.5 3.5 12 8 7.5 12.5" />
                    </svg>
                </button>
            </div>
        </div>
    );
};

export interface DraftFragmentCardProps {
    index: number;
    segment: SponsorTime;
    lockedCategories: Category[];
    allowScrollEdit: boolean;
    isInvalid: boolean;
    activePreview: StandalonePreviewState | null;
    onSelectCategory: (index: number, category: Category) => void;
    onSelectActionType: (index: number, actionType: ActionType) => void;
    onNudgeBoundary: (index: number, boundIndex: 0 | 1, deltaFrames: number) => void;
    onNudgeBoundarySeconds: (index: number, boundIndex: 0 | 1, deltaSeconds: number) => void;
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
    lockedCategories,
    allowScrollEdit,
    isInvalid,
    activePreview,
    onSelectCategory,
    onSelectActionType,
    onNudgeBoundary,
    onNudgeBoundarySeconds,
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

    const showActionPicker = segment.category !== DEFAULT_CATEGORY && supportedActions.length > 1;
    const canPreview = !isFull && hasCompletedBounds;
    const deleteTip = t("delete", "Delete");
    const previewTip = isPreviewingThis
        ? t("bcFragmentPreviewStop", "Stop")
        : isPoi
          ? t("bcFragmentPreviewPoiTooltip", "Jump to this highlight point and play 3 seconds")
          : isMute
            ? t("bcFragmentPreviewMuteTooltip", "Play 3s before, mute this fragment, and play 3s after")
            : t("bcFragmentPreviewStandaloneTooltip", "Play 3s before, skip this fragment, and play 3s after");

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
                {!isFull && (
                    <button
                        type="button"
                        className={"bc-vfp-icon-btn is-preview" + (isPreviewingThis ? " is-active" : "")}
                        data-action="preview-standalone"
                        disabled={!canPreview}
                        data-bc-tip={previewTip}
                        data-bc-tip-pos="bottom"
                        data-bc-tip-align="left"
                        aria-label={previewTip}
                        onClick={() => onToggleStandalonePreview(segment)}
                    >
                        {isPreviewingThis ? (
                            <svg viewBox="0 0 16 16" width="11" height="11" fill="currentColor" aria-hidden="true">
                                <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
                            </svg>
                        ) : (
                            <svg
                                viewBox="0 0 16 16"
                                width="13"
                                height="13"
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
                    </button>
                )}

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
                    className="bc-vfp-icon-btn is-delete"
                    data-action="delete-draft"
                    data-bc-tip={deleteTip}
                    data-bc-tip-pos="bottom"
                    data-bc-tip-align="right"
                    aria-label={deleteTip}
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

            {showActionPicker && (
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
                <div className={"bc-vfp-bound-grid" + (isPoi ? " is-single" : "")}>
                    <BoundaryRow
                        label={isPoi ? t("bcFragmentPoint", "Point") : t("bcFragmentStart", "Start")}
                        boundIndex={0}
                        seconds={segment.segment[0]}
                        isSingle={isPoi}
                        allowScrollEdit={allowScrollEdit}
                        onNudge={(bound, delta) => onNudgeBoundary(index, bound, delta)}
                        onNudgeSeconds={(bound, delta) => onNudgeBoundarySeconds(index, bound, delta)}
                        onCommitTime={(bound, sec) => onCommitBoundaryTime(index, bound, sec)}
                        onSetNow={(bound) => onSetBoundaryNow(index, bound)}
                        onSeek={onSeekToTime}
                    />
                    {!isPoi && (
                        <BoundaryRow
                            label={t("bcFragmentEnd", "End")}
                            boundIndex={1}
                            seconds={segment.segment.length === 2 ? segment.segment[1] : undefined}
                            isSingle={false}
                            allowScrollEdit={allowScrollEdit}
                            onNudge={(bound, delta) => onNudgeBoundary(index, bound, delta)}
                            onNudgeSeconds={(bound, delta) => onNudgeBoundarySeconds(index, bound, delta)}
                            onCommitTime={(bound, sec) => onCommitBoundaryTime(index, bound, sec)}
                            onSetNow={(bound) => onSetBoundaryNow(index, bound)}
                            onSeek={onSeekToTime}
                        />
                    )}
                </div>
            )}

            {isPreviewingThis && activePreview && (
                <StandalonePreviewLiveBar previewState={activePreview} accentColor={accentColor} />
            )}
        </div>
    );
};
