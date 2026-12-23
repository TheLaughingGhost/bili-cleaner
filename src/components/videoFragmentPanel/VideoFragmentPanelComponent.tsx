import * as React from "react";
import Config from "../../config";
import { resolveCategoryBarColor } from "../../config/categoryColors";
import { Keybind, keybindToString } from "../../config/config";
import { assertNever } from "../../content/cleanerCore";
import {
    getSubmitActionState,
    PanelDrawerTab,
    sortCommunitySegments,
    StandalonePreviewState,
    SubmitStatus,
} from "../../content/videoFragmentPanelCore";
import { VoteResponse } from "../../messageTypes";
import { ActionType, Category, NewVideoID, SegmentUUID, SponsorHideType, SponsorTime } from "../../types";
import { BuiltinFragment, isBuiltinFragmentMarked } from "../../utils/builtinFragments";
import { getSkippingText, shortCategoryName } from "../../utils/categoryUtils";
import { getFormattedTime } from "../../utils/formating";
import { translate as t } from "../../utils/i18n";
import type { EffectiveTheme } from "../../utils/theme";
import { DraftFragmentCard, StandalonePreviewLiveBar } from "./DraftFragmentCard";
import { VIDEO_FRAGMENT_PANEL_STYLES } from "./videoFragmentPanelStyles";

export interface VideoFragmentPanelSnapshot {
    visible: boolean;
    collapsed: boolean;
    activeDrawer: PanelDrawerTab;
    videoID: NewVideoID | null;
    effectiveTheme: EffectiveTheme;
    effectiveFps: number;
    sponsorTimes: SponsorTime[];
    sponsorTimesSubmitting: SponsorTime[];
    fullVideoSegment: SponsorTime | null;
    lockedCategories: Category[];
    lastResponseStatus: number;
    loadingSegments: boolean;
    currentTime: number;
    channelWhitelisted: boolean;
    highlightSegment: SponsorTime | null;
    builtinFragments: BuiltinFragment[];
    submitStatus: SubmitStatus;
    activePreview: StandalonePreviewState | null;
    ruleEngineEnabled: boolean;
    previewIncludeOtherSegments: boolean;
    allowScrollEdit: boolean;
    validationMessage: string | null;
    invalidDraftIds: string[];
    usernamePromptOpen: boolean;
    hideInfoSection: boolean;
    hideStartControls: boolean;
    hideUploadControls: boolean;
    hideDeleteControls: boolean;
    hideSkipHighlight: boolean;
    startKeybind: Keybind | null;
    submitKeybind: Keybind | null;
    actuallySubmitKeybind: Keybind | null;
    skipHighlightKeybind: Keybind | null;
}

export interface VideoFragmentPanelCallbacks {
    onToggleCollapsed: () => void;
    onSelectDrawer: (drawer: PanelDrawerTab) => void;
    onStartOrEndSegment: () => void;
    onCancelSegment: () => void;
    onClearSegments: () => void;
    onOpenSubmissionMenu: () => void;
    onRefreshSegments: () => void;
    onToggleWhitelist: () => void;
    onSkipHighlight: (segment: SponsorTime) => void;
    onSelectSegment: (UUID: SegmentUUID | null) => void;
    onVoteSegment: (type: number, UUID: SegmentUUID) => Promise<VoteResponse | undefined>;
    onToggleHideSegment: (segment: SponsorTime) => void;
    onSkipSegment: (segment: SponsorTime) => void;
    onCopyText: (text: string) => void;
    onExportSegments: () => void;
    onImportSegments: (rawText: string) => void;
    onMarkBuiltinFragment: (fragment: BuiltinFragment) => void;
    onDraftCategoryChange: (index: number, category: Category) => void;
    onDraftActionTypeChange: (index: number, actionType: ActionType) => void;
    onDraftNudgeBoundary: (index: number, boundIndex: 0 | 1, deltaFrames: number) => void;
    onDraftCommitBoundaryTime: (index: number, boundIndex: 0 | 1, seconds: number) => void;
    onDraftSetBoundaryNow: (index: number, boundIndex: 0 | 1) => void;
    onSeekToFrame: (seconds: number) => void;
    onToggleStandalonePreview: (segment: SponsorTime) => void;
    onDeleteDraft: (index: number) => void;
    onSortDrafts: () => void;
    onExportDrafts: () => void;
    onToggleIncludeOtherSegments: (checked: boolean) => void;
    onSubmitDraftsFinal: () => void;
    onSaveUsernameAndSubmit: (username: string) => void;
    onCancelUsernamePrompt: () => void;
}

interface VideoFragmentPanelProps {
    snapshot: VideoFragmentPanelSnapshot;
    callbacks: VideoFragmentPanelCallbacks;
}

function formatKeybindBadge(keybind: Keybind | null): string {
    if (!keybind) {
        return "";
    }
    const text = keybindToString(keybind);
    return text ? text.trim() : "";
}

function getHiddenSuffix(hidden: SponsorHideType): string {
    switch (hidden) {
        case SponsorHideType.Downvoted:
            return ` (${t("hiddenDueToDownvote", "downvoted")})`;
        case SponsorHideType.MinimumDuration:
            return ` (${t("hiddenDueToDuration", "too short")})`;
        case SponsorHideType.Hidden:
            return ` (${t("manuallyHidden", "hidden")})`;
        case SponsorHideType.Visible:
            return "";
        default:
            return "";
    }
}

function formatCompactTimestamp(seconds: number): string {
    const isWholeSecond = Math.abs(seconds - Math.round(seconds)) < 0.005;
    return getFormattedTime(seconds, !isWholeSecond) ?? "0:00";
}

function formatSegmentRange(segment: SponsorTime): string {
    if (segment.actionType === ActionType.Full) {
        return t("full", "Full Video");
    }
    const startText = formatCompactTimestamp(segment.segment[0]);
    if (segment.actionType === ActionType.Poi) {
        return startText;
    }
    const endText = formatCompactTimestamp(segment.segment[1]);
    return `${startText} – ${endText}`;
}

function canSkipSegment(segment: SponsorTime): boolean {
    if (segment.actionType === ActionType.Skip || segment.actionType === ActionType.Mute) {
        return true;
    }
    return (
        segment.actionType === ActionType.Poi &&
        (segment.hidden === undefined ||
            segment.hidden === SponsorHideType.Visible ||
            segment.hidden === SponsorHideType.Hidden)
    );
}

function getCategoryColor(category: string): string {
    return resolveCategoryBarColor(Config.config?.barTypes, Config.syncDefaults?.barTypes, category);
}

function getStatusDotClass(snapshot: VideoFragmentPanelSnapshot): string {
    if (snapshot.loadingSegments) {
        return "is-loading";
    }
    if (snapshot.sponsorTimes.length > 0) {
        return "is-ok";
    }
    if (
        snapshot.lastResponseStatus !== 0 &&
        snapshot.lastResponseStatus !== 200 &&
        snapshot.lastResponseStatus !== 404
    ) {
        return "is-error";
    }
    return "";
}

function getSubmitButtonText(submitStatus: SubmitStatus): string {
    switch (submitStatus) {
        case "submitting":
            return t("bcFragmentSubmitting", "Submitting...");
        case "failed":
            return t("bcFragmentSubmitFailed", "Retry");
        case "idle":
            return t("recordTimesDescription", "Submit");
        default:
            return assertNever(submitStatus);
    }
}

export const VideoFragmentPanelComponent: React.FC<VideoFragmentPanelProps> = ({ snapshot, callbacks }) => {
    const [confirmClear, setConfirmClear] = React.useState(false);
    const [expandedSegmentId, setExpandedSegmentId] = React.useState<SegmentUUID | null>(null);
    const [votingSegmentId, setVotingSegmentId] = React.useState<SegmentUUID | null>(null);
    const [importDraft, setImportDraft] = React.useState("");
    const [usernameDraft, setUsernameDraft] = React.useState("");

    const prevVideoIdRef = React.useRef<NewVideoID | null>(snapshot.videoID);
    React.useEffect(() => {
        if (prevVideoIdRef.current !== snapshot.videoID) {
            prevVideoIdRef.current = snapshot.videoID;
            setConfirmClear(false);
            setExpandedSegmentId(null);
            setVotingSegmentId(null);
            setImportDraft("");
            setUsernameDraft("");
        }
    }, [snapshot.videoID]);

    const submitState = React.useMemo(
        () => getSubmitActionState(snapshot.sponsorTimesSubmitting),
        [snapshot.sponsorTimesSubmitting]
    );

    React.useEffect(() => {
        if (!submitState.canClear && confirmClear) {
            setConfirmClear(false);
        }
    }, [submitState.canClear, confirmClear]);

    React.useEffect(() => {
        if (!snapshot.usernamePromptOpen) {
            setUsernameDraft("");
        }
    }, [snapshot.usernamePromptOpen]);

    const sortedSegments = React.useMemo(
        () => sortCommunitySegments(snapshot.sponsorTimes),
        [snapshot.sponsorTimes]
    );

    if (!snapshot.visible) {
        return null;
    }

    const activeDrawer = snapshot.activeDrawer;
    const collapsed = snapshot.collapsed;

    const showStartBtn = !snapshot.hideStartControls;
    const showSubmitBtn = submitState.canSubmit && !snapshot.hideUploadControls;
    const showClearBtn = submitState.canClear && !snapshot.hideDeleteControls;
    const showActionsRow = showStartBtn || showSubmitBtn || showClearBtn;
    const showHighlight = Boolean(snapshot.highlightSegment) && !snapshot.hideSkipHighlight;
    const showDraftsTab = submitState.totalCount > 0 && !snapshot.hideUploadControls;
    const showSegmentsTab = !snapshot.hideInfoSection;
    const showChaptersTab = !snapshot.hideUploadControls && snapshot.builtinFragments.length > 0;
    const showDrawerBar = showDraftsTab || showSegmentsTab || showChaptersTab;

    const startKeyLabel = formatKeybindBadge(snapshot.startKeybind);
    const submitKeyLabel = formatKeybindBadge(snapshot.submitKeybind);
    const actuallySubmitKeyLabel = formatKeybindBadge(snapshot.actuallySubmitKeybind);
    const highlightKeyLabel = formatKeybindBadge(snapshot.skipHighlightKeybind);

    const toggleDrawer = (tab: Exclude<PanelDrawerTab, "none">) => {
        callbacks.onSelectDrawer(activeDrawer === tab ? "none" : tab);
    };

    const handleVote = async (type: number, UUID: SegmentUUID) => {
        setVotingSegmentId(UUID);
        try {
            await callbacks.onVoteSegment(type, UUID);
        } finally {
            setVotingSegmentId((curr) => (curr === UUID ? null : curr));
        }
    };

    const handleImportSubmit = () => {
        const trimmed = importDraft.trim();
        if (!trimmed) {
            return;
        }
        callbacks.onImportSegments(trimmed);
        setImportDraft("");
    };

    const handleUsernameSubmit = () => {
        const trimmed = usernameDraft.trim();
        if (!trimmed) {
            return;
        }
        callbacks.onSaveUsernameAndSubmit(trimmed);
    };

    const renderDrawerContent = () => {
        switch (activeDrawer) {
            case "none":
                return null;
            case "drafts": {
                const drafts = snapshot.sponsorTimesSubmitting;
                if (drafts.length === 0) {
                    return (
                        <div className="bc-vfp-drawer" data-drawer="drafts">
                            <div className="bc-vfp-empty">
                                {t("bcFragmentNoDrafts", "No draft segments yet. Use Start Segment to mark one.")}
                            </div>
                        </div>
                    );
                }

                const invalidSet = new Set(snapshot.invalidDraftIds);
                const fpsDisplay = Number.isInteger(snapshot.effectiveFps)
                    ? `${snapshot.effectiveFps} fps`
                    : `${snapshot.effectiveFps.toFixed(2)} fps`;

                return (
                    <div className="bc-vfp-drawer" data-drawer="drafts">
                        <div className="bc-vfp-draft-toolbar">
                            <span
                                className="bc-vfp-fps-chip"
                                title={t("bcFragmentFrameStepHint", "Click: 1 frame | Shift: 5 frames | Alt: 1s")}
                            >
                                {fpsDisplay}
                            </span>

                            <div className="bc-vfp-draft-tools">
                                {drafts.length > 1 && (
                                    <button
                                        type="button"
                                        className="bc-vfp-icon-btn"
                                        data-action="sort-drafts"
                                        data-bc-tip={t("sortSegments", "Sort segments")}
                                        data-bc-tip-align="right"
                                        aria-label={t("sortSegments", "Sort segments")}
                                        onClick={callbacks.onSortDrafts}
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
                                            <path d="M3 4.5H11" />
                                            <path d="M3 8H9" />
                                            <path d="M3 11.5H7" />
                                            <path d="M12.5 5V12.5" />
                                            <polyline points="10.5 10.5 12.5 12.5 14.5 10.5" />
                                        </svg>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    className="bc-vfp-icon-btn"
                                    data-action="export-drafts"
                                    data-bc-tip={t("exportSegments", "Export segments")}
                                    data-bc-tip-align="right"
                                    aria-label={t("exportSegments", "Export segments")}
                                    onClick={callbacks.onExportDrafts}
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
                                        <path d="M8 10.5V3" />
                                        <polyline points="5 6 8 3 11 6" />
                                        <path d="M2.5 11.5V12.5A1.5 1.5 0 0 0 4 14H12A1.5 1.5 0 0 0 13.5 12.5V11.5" />
                                    </svg>
                                </button>
                            </div>
                        </div>

                        <div className="bc-vfp-draft-list" role="list">
                            {drafts.map((seg, idx) => (
                                <DraftFragmentCard
                                    key={seg.UUID}
                                    index={idx}
                                    segment={seg}
                                    fps={snapshot.effectiveFps}
                                    lockedCategories={snapshot.lockedCategories}
                                    allowScrollEdit={snapshot.allowScrollEdit}
                                    isInvalid={invalidSet.has(seg.UUID)}
                                    activePreview={snapshot.activePreview}
                                    onSelectCategory={callbacks.onDraftCategoryChange}
                                    onSelectActionType={callbacks.onDraftActionTypeChange}
                                    onNudgeBoundary={callbacks.onDraftNudgeBoundary}
                                    onCommitBoundaryTime={callbacks.onDraftCommitBoundaryTime}
                                    onSetBoundaryNow={callbacks.onDraftSetBoundaryNow}
                                    onSeekToTime={callbacks.onSeekToFrame}
                                    onToggleStandalonePreview={callbacks.onToggleStandalonePreview}
                                    onDeleteDraft={callbacks.onDeleteDraft}
                                    onHoverSegment={callbacks.onSelectSegment}
                                />
                            ))}
                        </div>

                        {snapshot.ruleEngineEnabled && (
                            <label className="bc-vfp-checkbox-row">
                                <input
                                    type="checkbox"
                                    checked={snapshot.previewIncludeOtherSegments}
                                    onChange={(event) => callbacks.onToggleIncludeOtherSegments(event.target.checked)}
                                />
                                <span>
                                    {t("previewIncludeOtherSegments", "Include other segments during preview")}
                                </span>
                            </label>
                        )}

                        {snapshot.validationMessage && (
                            <div className="bc-vfp-validation-warn" role="alert">
                                {snapshot.validationMessage}
                            </div>
                        )}

                        {snapshot.usernamePromptOpen && (
                            <div className="bc-vfp-username-box" data-username-prompt="true">
                                <label className="bc-vfp-username-label" htmlFor="bcVfpUsernameInput">
                                    {t(
                                        "usernameRequiredPrompt",
                                        "Set a public username before submitting segments:"
                                    )}
                                </label>
                                <input
                                    id="bcVfpUsernameInput"
                                    type="text"
                                    className="bc-vfp-username-input"
                                    value={usernameDraft}
                                    placeholder={t("bcFragmentUsernamePlaceholder", "Enter username")}
                                    onChange={(event) => setUsernameDraft(event.target.value)}
                                    onKeyDown={(event) => {
                                        event.stopPropagation();
                                        if (event.key === "Enter") {
                                            handleUsernameSubmit();
                                        } else if (event.key === "Escape") {
                                            callbacks.onCancelUsernamePrompt();
                                        }
                                    }}
                                />
                                <div className="bc-vfp-username-actions">
                                    <button
                                        type="button"
                                        className="bc-vfp-btn bc-vfp-btn-sm"
                                        onClick={callbacks.onCancelUsernamePrompt}
                                    >
                                        {t("cancel", "Cancel")}
                                    </button>
                                    <button
                                        type="button"
                                        className="bc-vfp-btn bc-vfp-btn-sm bc-vfp-btn-primary"
                                        disabled={!usernameDraft.trim() || snapshot.submitStatus === "submitting"}
                                        onClick={handleUsernameSubmit}
                                    >
                                        {t("bcFragmentSaveAndSubmit", "Save & Submit")}
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="bc-vfp-draft-footer">
                            <button
                                type="button"
                                className="bc-vfp-btn bc-vfp-btn-primary bc-vfp-btn-grow"
                                data-action="submit-drafts-final"
                                disabled={snapshot.submitStatus === "submitting"}
                                title={
                                    t("submit", "Submit") +
                                    (actuallySubmitKeyLabel ? ` (${actuallySubmitKeyLabel})` : "")
                                }
                                onClick={callbacks.onSubmitDraftsFinal}
                            >
                                {snapshot.submitStatus === "submitting" ? (
                                    <svg
                                        viewBox="0 0 24 24"
                                        width="13"
                                        height="13"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2.2"
                                        className="bc-vfp-spin"
                                        aria-hidden="true"
                                    >
                                        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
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
                                        <path d="M8 11V3" />
                                        <polyline points="4.5 6.5 8 3 11.5 6.5" />
                                        <path d="M2.5 11.5V12.5A1.5 1.5 0 0 0 4 14H12A1.5 1.5 0 0 0 13.5 12.5V11.5" />
                                    </svg>
                                )}
                                <span className="bc-vfp-btn-label">
                                    {snapshot.submitStatus === "submitting"
                                        ? t("bcFragmentSubmitting", "Submitting...")
                                        : t("submit", "Submit")}
                                </span>
                                <span className="bc-vfp-btn-count">{drafts.length}</span>
                                {actuallySubmitKeyLabel && (
                                    <kbd className="bc-vfp-kbd">{actuallySubmitKeyLabel}</kbd>
                                )}
                            </button>
                        </div>
                    </div>
                );
            }
            case "segments": {
                let statusMessage: string | null = null;
                if (snapshot.loadingSegments && sortedSegments.length === 0) {
                    statusMessage = t("segmentsStillLoading", "Segments still loading...");
                } else if (sortedSegments.length === 0) {
                    if (
                        snapshot.lastResponseStatus !== 0 &&
                        snapshot.lastResponseStatus !== 200 &&
                        snapshot.lastResponseStatus !== 404
                    ) {
                        statusMessage = `${t("connectionError", "Connection error:")} ${snapshot.lastResponseStatus}`;
                    } else {
                        statusMessage = t("sponsor404", "No segments found");
                    }
                }

                return (
                    <div className="bc-vfp-drawer" data-drawer="segments">
                        {statusMessage ? (
                            <div className="bc-vfp-empty">{statusMessage}</div>
                        ) : (
                            <div className="bc-vfp-seg-list" role="list">
                                {sortedSegments.map((seg) => {
                                    const isExpanded = expandedSegmentId === seg.UUID;
                                    const isVoting = votingSegmentId === seg.UUID;
                                    const isActive =
                                        snapshot.currentTime >= seg.segment[0] &&
                                        snapshot.currentTime < seg.segment[1];
                                    const isPassed =
                                        snapshot.currentTime >= seg.segment[0] &&
                                        snapshot.currentTime >= seg.segment[1];
                                    const isHidden = seg.hidden === SponsorHideType.Hidden;
                                    const segAccent = getCategoryColor(seg.category);
                                    const isPreviewingSeg = snapshot.activePreview?.segmentId === seg.UUID;
                                    const isSegPoi = seg.actionType === ActionType.Poi;
                                    const isSegMute = seg.actionType === ActionType.Mute;
                                    const segPreviewTip = isPreviewingSeg
                                        ? t("bcFragmentPreviewStop", "Stop")
                                        : isSegPoi
                                          ? t(
                                                "bcFragmentPreviewPoiTooltip",
                                                "Jump to this highlight point and play 3 seconds"
                                            )
                                          : isSegMute
                                            ? t(
                                                  "bcFragmentPreviewMuteTooltip",
                                                  "Play 3s before, mute this fragment, and play 3s after"
                                              )
                                            : t(
                                                  "bcFragmentPreviewStandaloneTooltip",
                                                  "Play 3s before, skip this fragment, and play 3s after"
                                              );

                                    return (
                                        <div
                                            key={seg.UUID}
                                            className="bc-vfp-seg-card"
                                            role="listitem"
                                            data-uuid={seg.UUID}
                                            onMouseEnter={() => callbacks.onSelectSegment(seg.UUID)}
                                            onMouseLeave={() => callbacks.onSelectSegment(null)}
                                        >
                                            <button
                                                type="button"
                                                className={
                                                    "bc-vfp-seg-head" +
                                                    (isActive ? " is-active" : isPassed ? " is-passed" : "")
                                                }
                                                aria-expanded={isExpanded}
                                                onClick={() =>
                                                    setExpandedSegmentId((prev) =>
                                                        prev === seg.UUID ? null : seg.UUID
                                                    )
                                                }
                                            >
                                                <span className="bc-vfp-seg-label-group">
                                                    <span
                                                        className="bc-vfp-cat-dot"
                                                        style={{ backgroundColor: segAccent }}
                                                        aria-hidden="true"
                                                    />
                                                    <span className="bc-vfp-seg-name">
                                                        {shortCategoryName(seg.category) + getHiddenSuffix(seg.hidden)}
                                                    </span>
                                                </span>
                                                <span className="bc-vfp-seg-range">{formatSegmentRange(seg)}</span>
                                            </button>

                                            {isExpanded && (
                                                <>
                                                    <div className="bc-vfp-seg-tools">
                                                        {seg.actionType !== ActionType.Full && (
                                                            <button
                                                                type="button"
                                                                className={
                                                                    "bc-vfp-preview-btn" +
                                                                    (isPreviewingSeg ? " is-active" : "")
                                                                }
                                                                style={{ marginRight: "auto", height: "24px", fontSize: "11px" }}
                                                                data-action="preview-segment-standalone"
                                                                data-bc-tip={segPreviewTip}
                                                                data-bc-tip-align="left"
                                                                aria-label={segPreviewTip}
                                                                onClick={() => callbacks.onToggleStandalonePreview(seg)}
                                                            >
                                                                {isPreviewingSeg ? (
                                                                    <svg viewBox="0 0 16 16" width="10" height="10" fill="currentColor" aria-hidden="true">
                                                                        <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
                                                                    </svg>
                                                                ) : (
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
                                                                        <polygon points="3,3.5 9.5,8 3,12.5" fill="currentColor" stroke="none" />
                                                                        <line x1="12.5" y1="3.5" x2="12.5" y2="12.5" />
                                                                    </svg>
                                                                )}
                                                                <span>
                                                                    {isPreviewingSeg
                                                                        ? t("bcFragmentPreviewStop", "Stop")
                                                                        : isSegPoi
                                                                          ? t("bcFragmentPreviewPoi", "Preview Jump +3s")
                                                                          : isSegMute
                                                                            ? t("bcFragmentPreviewMute", "Preview Mute ±3s")
                                                                            : t("bcFragmentPreviewStandalone", "Preview Skip ±3s")}
                                                                </span>
                                                            </button>
                                                        )}

                                                        <button
                                                            type="button"
                                                            className="bc-vfp-icon-btn"
                                                            disabled={isVoting}
                                                            data-bc-tip={t("upvote", "Upvote")}
                                                            data-bc-tip-align="right"
                                                            aria-label={t("upvote", "Upvote")}
                                                            onClick={() => void handleVote(1, seg.UUID)}
                                                        >
                                                            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                                <path d="M5.5 7.5V13.5H3.2A1.2 1.2 0 0 1 2 12.3V8.7A1.2 1.2 0 0 1 3.2 7.5H5.5ZM5.5 7.5L8.2 2.4A1.1 1.1 0 0 1 10.2 3.1V6H12.7A1.3 1.3 0 0 1 14 7.5L13.1 12.2A1.4 1.4 0 0 1 11.7 13.5H5.5" />
                                                            </svg>
                                                        </button>

                                                        <button
                                                            type="button"
                                                            className="bc-vfp-icon-btn is-danger"
                                                            disabled={isVoting}
                                                            data-bc-tip={t("downvote", "Downvote")}
                                                            data-bc-tip-align="right"
                                                            aria-label={t("downvote", "Downvote")}
                                                            onClick={() => void handleVote(0, seg.UUID)}
                                                        >
                                                            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                                <path d="M10.5 8.5V2.5H12.8A1.2 1.2 0 0 1 14 3.7V7.3A1.2 1.2 0 0 1 12.8 8.5H10.5ZM10.5 8.5L7.8 13.6A1.1 1.1 0 0 1 5.8 12.9V10H3.3A1.3 1.3 0 0 1 2 8.5L2.9 3.8A1.4 1.4 0 0 1 4.3 2.5H10.5" />
                                                            </svg>
                                                        </button>

                                                        <button
                                                            type="button"
                                                            className="bc-vfp-icon-btn"
                                                            data-bc-tip={t("copySegmentID", "Copy Segment ID")}
                                                            data-bc-tip-align="right"
                                                            aria-label={t("copySegmentID", "Copy Segment ID")}
                                                            onClick={() => callbacks.onCopyText(seg.UUID)}
                                                        >
                                                            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                                <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
                                                                <path d="M10.5 5.5V3.5A1.5 1.5 0 0 0 9 2H3.5A1.5 1.5 0 0 0 2 3.5V9A1.5 1.5 0 0 0 3.5 10.5H5.5" />
                                                            </svg>
                                                        </button>

                                                        {seg.actionType !== ActionType.Full && (
                                                            <button
                                                                type="button"
                                                                className={"bc-vfp-icon-btn" + (isHidden ? " is-active" : "")}
                                                                data-bc-tip={t("hideSegment", "Hide segment")}
                                                                data-bc-tip-align="right"
                                                                aria-label={t("hideSegment", "Hide segment")}
                                                                onClick={() => callbacks.onToggleHideSegment(seg)}
                                                            >
                                                                {isHidden ? (
                                                                    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                                        <path d="M2 2L14 14" />
                                                                        <path d="M6.4 6.5A2 2 0 0 0 9.5 9.6" />
                                                                        <path d="M4.2 4.4C2.8 5.4 1.8 6.8 1.5 8C2.5 10.6 5 12.2 8 12.2C9.2 12.2 10.3 11.9 11.3 11.4" />
                                                                        <path d="M7.2 3.8C7.5 3.8 7.7 3.8 8 3.8C11 3.8 13.5 5.4 14.5 8C14.1 8.9 13.6 9.8 12.9 10.4" />
                                                                    </svg>
                                                                ) : (
                                                                    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                                        <path d="M1.5 8C2.5 5.4 5 3.8 8 3.8C11 3.8 13.5 5.4 14.5 8C13.5 10.6 11 12.2 8 12.2C5 12.2 2.5 10.6 1.5 8Z" />
                                                                        <circle cx="8" cy="8" r="2" />
                                                                    </svg>
                                                                )}
                                                            </button>
                                                        )}

                                                        {canSkipSegment(seg) && (
                                                            <button
                                                                type="button"
                                                                className="bc-vfp-icon-btn"
                                                                data-bc-tip={t("skipSegment", "Skip segment")}
                                                                data-bc-tip-align="right"
                                                                aria-label={t("skipSegment", "Skip segment")}
                                                                onClick={() => callbacks.onSkipSegment(seg)}
                                                            >
                                                                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                                    <polygon points="3,3.5 10,8 3,12.5" fill="currentColor" stroke="none" />
                                                                    <line x1="12.5" y1="3.5" x2="12.5" y2="12.5" />
                                                                </svg>
                                                            </button>
                                                        )}
                                                    </div>

                                                    {isPreviewingSeg && snapshot.activePreview && (
                                                        <div className="bc-vfp-seg-preview-wrap">
                                                            <StandalonePreviewLiveBar
                                                                previewState={snapshot.activePreview}
                                                                accentColor={segAccent}
                                                            />
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                );
            }
            case "chapters":
                return (
                    <div className="bc-vfp-drawer" data-drawer="chapters">
                        <p className="bc-vfp-hint">
                            {t("builtinFragmentsHint", "Click a built-in chapter to add it as a draft segment.")}
                        </p>
                        <div className="bc-vfp-chapter-list" role="list">
                            {snapshot.builtinFragments.map((fragment, idx) => {
                                const marked = isBuiltinFragmentMarked(fragment, snapshot.sponsorTimesSubmitting);
                                const timeRange = `${getFormattedTime(fragment.start)} – ${getFormattedTime(fragment.end)}`;
                                return (
                                    <button
                                        key={`${fragment.start}-${fragment.end}-${idx}`}
                                        type="button"
                                        role="listitem"
                                        className={"bc-vfp-chapter-item" + (marked ? " is-marked" : "")}
                                        title={`${fragment.title} (${timeRange})`}
                                        onClick={() => callbacks.onMarkBuiltinFragment(fragment)}
                                    >
                                        <span className="bc-vfp-chapter-meta">
                                            <span className="bc-vfp-chapter-title">{fragment.title}</span>
                                            <span className="bc-vfp-chapter-time">{timeRange}</span>
                                        </span>
                                        <span className="bc-vfp-chapter-badge">
                                            {marked
                                                ? `\u2713 ${t("builtinFragmentMarked", "Marked")}`
                                                : t("builtinFragmentAdd", "Mark")}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                );
            case "import":
                return (
                    <div className="bc-vfp-drawer" data-drawer="import">
                        <div className="bc-vfp-import-box">
                            <textarea
                                className="bc-vfp-textarea"
                                rows={3}
                                value={importDraft}
                                placeholder={t("importSegments", "Import segments")}
                                aria-label={t("importSegments", "Import segments")}
                                onChange={(event) => setImportDraft(event.target.value)}
                                onKeyDown={(event) => event.stopPropagation()}
                            />
                            <div className="bc-vfp-import-actions">
                                <button
                                    type="button"
                                    className="bc-vfp-btn bc-vfp-btn-sm"
                                    onClick={() => {
                                        setImportDraft("");
                                        callbacks.onSelectDrawer("none");
                                    }}
                                >
                                    {t("cancel", "Cancel")}
                                </button>
                                <button
                                    type="button"
                                    className="bc-vfp-btn bc-vfp-btn-sm bc-vfp-btn-primary"
                                    disabled={!importDraft.trim()}
                                    onClick={handleImportSubmit}
                                >
                                    {t("Import", "Import")}
                                </button>
                            </div>
                        </div>
                    </div>
                );
            default:
                return assertNever(activeDrawer);
        }
    };

    const whitelistLabel = snapshot.channelWhitelisted
        ? t("removeFromWhitelist", "Remove channel from whitelist")
        : t("whitelistChannel", "Whitelist channel");
    const collapseLabel = collapsed
        ? t("bcFragmentExpand", "Expand panel")
        : t("bcFragmentCollapse", "Collapse panel");

    return (
        <div className="bc-vfp-root" data-theme={snapshot.effectiveTheme}>
            <section
                className="bc-vfp-card"
                aria-label={t("bcFragmentPanelTitle", "Video Fragments")}
            >
                <header className="bc-vfp-header">
                    <div className="bc-vfp-brand">
                        <h2 className="bc-vfp-title">
                            {t("bcFragmentPanelTitle", "Video Fragments")}
                        </h2>
                        <span
                            className="bc-vfp-status-pill"
                            data-bc-tip={
                                snapshot.loadingSegments
                                    ? t("Loading", "Loading...")
                                    : sortedSegments.length > 0
                                      ? t("sponsorFound", "This video has segments")
                                      : t("sponsor404", "No segments found")
                            }
                            data-bc-tip-pos="bottom"
                            data-bc-tip-align="left"
                        >
                            <span
                                className={`bc-vfp-status-dot ${getStatusDotClass(snapshot)}`}
                                aria-hidden="true"
                            />
                            <span>{sortedSegments.length}</span>
                        </span>
                    </div>

                    <div className="bc-vfp-header-tools">
                        <button
                            type="button"
                            className="bc-vfp-icon-btn"
                            data-action="refresh"
                            data-bc-tip={t("refreshSegments", "Refresh segments")}
                            data-bc-tip-pos="bottom"
                            data-bc-tip-align="right"
                            aria-label={t("refreshSegments", "Refresh segments")}
                            onClick={callbacks.onRefreshSegments}
                        >
                            <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className={snapshot.loadingSegments ? "bc-vfp-spin" : undefined}
                                aria-hidden="true"
                            >
                                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                                <polyline points="21 3 21 9 15 9" />
                            </svg>
                        </button>

                        <button
                            type="button"
                            className={"bc-vfp-icon-btn" + (snapshot.channelWhitelisted ? " is-active" : "")}
                            data-action="whitelist"
                            data-bc-tip={whitelistLabel}
                            data-bc-tip-pos="bottom"
                            data-bc-tip-align="right"
                            aria-label={whitelistLabel}
                            aria-pressed={snapshot.channelWhitelisted}
                            onClick={callbacks.onToggleWhitelist}
                        >
                            <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                {snapshot.channelWhitelisted ? (
                                    <>
                                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                        <polyline points="9 12 11 14 15 10" />
                                    </>
                                ) : (
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                )}
                            </svg>
                        </button>

                        <button
                            type="button"
                            className="bc-vfp-icon-btn"
                            data-action="collapse"
                            data-bc-tip={collapseLabel}
                            data-bc-tip-pos="bottom"
                            data-bc-tip-align="right"
                            aria-label={collapseLabel}
                            aria-expanded={!collapsed}
                            onClick={callbacks.onToggleCollapsed}
                        >
                            <svg
                                viewBox="0 0 16 16"
                                width="13"
                                height="13"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                style={{
                                    transform: collapsed ? "rotate(180deg)" : "rotate(0deg)",
                                    transition: "transform 0.16s ease",
                                }}
                                aria-hidden="true"
                            >
                                <polyline points="4 10 8 6 12 10" />
                            </svg>
                        </button>
                    </div>
                </header>

                {!collapsed && (
                    <>
                        <div className="bc-vfp-body">
                            {snapshot.fullVideoSegment && (
                                <div className="bc-vfp-full-banner" data-full-video={snapshot.fullVideoSegment.UUID}>
                                    <span className="bc-vfp-full-banner-info">
                                        <span
                                            className="bc-vfp-cat-dot"
                                            style={{ backgroundColor: getCategoryColor(snapshot.fullVideoSegment.category) }}
                                            aria-hidden="true"
                                        />
                                        <span className="bc-vfp-full-banner-tag">
                                            {t("full", "Full Video")}
                                        </span>
                                        <span className="bc-vfp-full-banner-name">
                                            {t(
                                                `category_${snapshot.fullVideoSegment.category}`,
                                                shortCategoryName(snapshot.fullVideoSegment.category)
                                            )}
                                        </span>
                                    </span>
                                    <span className="bc-vfp-full-banner-votes">
                                        <button
                                            type="button"
                                            className="bc-vfp-icon-btn"
                                            disabled={votingSegmentId === snapshot.fullVideoSegment.UUID}
                                            data-bc-tip={t("upvote", "Upvote")}
                                            data-bc-tip-align="right"
                                            aria-label={t("upvote", "Upvote")}
                                            onClick={() => void handleVote(1, snapshot.fullVideoSegment!.UUID)}
                                        >
                                            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <path d="M5.5 7.5V13.5H3.2A1.2 1.2 0 0 1 2 12.3V8.7A1.2 1.2 0 0 1 3.2 7.5H5.5ZM5.5 7.5L8.2 2.4A1.1 1.1 0 0 1 10.2 3.1V6H12.7A1.3 1.3 0 0 1 14 7.5L13.1 12.2A1.4 1.4 0 0 1 11.7 13.5H5.5" />
                                            </svg>
                                        </button>
                                        <button
                                            type="button"
                                            className="bc-vfp-icon-btn is-danger"
                                            disabled={votingSegmentId === snapshot.fullVideoSegment.UUID}
                                            data-bc-tip={t("downvote", "Downvote")}
                                            data-bc-tip-align="right"
                                            aria-label={t("downvote", "Downvote")}
                                            onClick={() => void handleVote(0, snapshot.fullVideoSegment!.UUID)}
                                        >
                                            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <path d="M10.5 8.5V2.5H12.8A1.2 1.2 0 0 1 14 3.7V7.3A1.2 1.2 0 0 1 12.8 8.5H10.5ZM10.5 8.5L7.8 13.6A1.1 1.1 0 0 1 5.8 12.9V10H3.3A1.3 1.3 0 0 1 2 8.5L2.9 3.8A1.4 1.4 0 0 1 4.3 2.5H10.5" />
                                            </svg>
                                        </button>
                                    </span>
                                </div>
                            )}

                            {submitState.isCapturing && showStartBtn && (
                                <div className="bc-vfp-recording-bar" data-recording="true">
                                    <span className="bc-vfp-recording-meta">
                                        <span className="bc-vfp-recording-dot" aria-hidden="true" />
                                        <span>{t("bcFragmentRecordingFrom", "Recording from")}</span>
                                    </span>
                                    <span className="bc-vfp-recording-right">
                                        <span className="bc-vfp-recording-time">
                                            {submitState.captureStartTime !== null
                                                ? formatCompactTimestamp(submitState.captureStartTime)
                                                : "0:00"}
                                        </span>
                                        <button
                                            type="button"
                                            className="bc-vfp-btn bc-vfp-btn-sm bc-vfp-btn-fixed"
                                            data-action="cancel-segment"
                                            title={t("sponsorCancel", "Cancel Creating Segment")}
                                            aria-label={t("sponsorCancel", "Cancel Creating Segment")}
                                            onClick={callbacks.onCancelSegment}
                                        >
                                            {t("cancel", "Cancel")}
                                        </button>
                                    </span>
                                </div>
                            )}

                            {showActionsRow && (
                                <div className="bc-vfp-actions">
                                    {showStartBtn && (
                                        <button
                                            type="button"
                                            className={
                                                "bc-vfp-btn bc-vfp-btn-grow " +
                                                (submitState.isCapturing ? "bc-vfp-btn-danger" : "bc-vfp-btn-primary")
                                            }
                                            data-action="start-segment"
                                            title={
                                                t(
                                                    submitState.isCapturing ? "sponsorEnd" : "sponsorStart",
                                                    submitState.isCapturing ? "End Segment Now" : "Start Segment Now"
                                                ) + (startKeyLabel ? ` (${startKeyLabel})` : "")
                                            }
                                            onClick={callbacks.onStartOrEndSegment}
                                        >
                                            {submitState.isCapturing ? (
                                                <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true">
                                                    <rect x="3.5" y="3.5" width="9" height="9" rx="1.6" />
                                                </svg>
                                            ) : (
                                                <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true">
                                                    <circle cx="8" cy="8" r="4.5" />
                                                </svg>
                                            )}
                                            <span className="bc-vfp-btn-label">
                                                {t(
                                                    submitState.isCapturing ? "sponsorEnd" : "sponsorStart",
                                                    submitState.isCapturing ? "End Segment Now" : "Start Segment Now"
                                                )}
                                            </span>
                                            {startKeyLabel && !showSubmitBtn && (
                                                <kbd className="bc-vfp-kbd">{startKeyLabel}</kbd>
                                            )}
                                        </button>
                                    )}

                                    {showSubmitBtn && (
                                        <button
                                            type="button"
                                            className={
                                                "bc-vfp-btn" +
                                                (snapshot.submitStatus === "failed"
                                                    ? " bc-vfp-btn-danger"
                                                    : activeDrawer === "drafts"
                                                      ? " bc-vfp-btn-primary"
                                                      : "") +
                                                (!showStartBtn
                                                    ? " bc-vfp-btn-grow bc-vfp-btn-primary"
                                                    : " bc-vfp-btn-fixed")
                                            }
                                            data-action="submit-segments"
                                            disabled={snapshot.submitStatus === "submitting"}
                                            aria-expanded={activeDrawer === "drafts"}
                                            title={
                                                t("OpenSubmissionMenu", "Open Submission Menu") +
                                                (submitKeyLabel ? ` (${submitKeyLabel})` : "")
                                            }
                                            onClick={callbacks.onOpenSubmissionMenu}
                                        >
                                            {snapshot.submitStatus === "submitting" ? (
                                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" className="bc-vfp-spin" aria-hidden="true">
                                                    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                                                </svg>
                                            ) : (
                                                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                    <path d="M8 11V3" />
                                                    <polyline points="4.5 6.5 8 3 11.5 6.5" />
                                                    <path d="M2.5 11.5V12.5A1.5 1.5 0 0 0 4 14H12A1.5 1.5 0 0 0 13.5 12.5V11.5" />
                                                </svg>
                                            )}
                                            <span className="bc-vfp-btn-label">
                                                {getSubmitButtonText(snapshot.submitStatus)}
                                            </span>
                                            <span className="bc-vfp-btn-count">{submitState.totalCount}</span>
                                        </button>
                                    )}

                                    {showClearBtn && (
                                        <button
                                            type="button"
                                            className="bc-vfp-btn bc-vfp-btn-square is-delete"
                                            data-action="clear-segments"
                                            data-bc-tip={t("clearTimes", "Clear Segments")}
                                            data-bc-tip-align="right"
                                            aria-label={t("clearTimes", "Clear Segments")}
                                            aria-expanded={confirmClear}
                                            onClick={() => setConfirmClear((prev) => !prev)}
                                        >
                                            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <polyline points="2.5 4.5 13.5 4.5" />
                                                <path d="M5.5 4.5V3A1 1 0 0 1 6.5 2H9.5A1 1 0 0 1 10.5 3V4.5" />
                                                <path d="M4 4.5L4.7 13A1 1 0 0 0 5.7 14H10.3A1 1 0 0 0 11.3 13L12 4.5" />
                                            </svg>
                                        </button>
                                    )}
                                </div>
                            )}

                            {confirmClear && showClearBtn && (
                                <div className="bc-vfp-confirm" data-confirm-clear="true">
                                    <span>{t("clearThis", "Clear all draft segments?")}</span>
                                    <div className="bc-vfp-confirm-actions">
                                        <button
                                            type="button"
                                            className="bc-vfp-btn bc-vfp-btn-sm bc-vfp-btn-danger"
                                            data-action="confirm-clear"
                                            onClick={() => {
                                                setConfirmClear(false);
                                                callbacks.onClearSegments();
                                            }}
                                        >
                                            {t("confirm", "Confirm")}
                                        </button>
                                        <button
                                            type="button"
                                            className="bc-vfp-btn bc-vfp-btn-sm"
                                            onClick={() => setConfirmClear(false)}
                                        >
                                            {t("cancel", "Cancel")}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {showHighlight && snapshot.highlightSegment && (
                                <button
                                    type="button"
                                    className="bc-vfp-highlight-btn"
                                    data-action="skip-highlight"
                                    onMouseEnter={() => callbacks.onSelectSegment(snapshot.highlightSegment!.UUID)}
                                    onMouseLeave={() => callbacks.onSelectSegment(null)}
                                    onClick={() => callbacks.onSkipHighlight(snapshot.highlightSegment!)}
                                >
                                    <span className="bc-vfp-highlight-left">
                                        <span
                                            className="bc-vfp-cat-dot"
                                            style={{
                                                backgroundColor: getCategoryColor(snapshot.highlightSegment.category),
                                            }}
                                            aria-hidden="true"
                                        />
                                        <span>{getSkippingText([snapshot.highlightSegment], false)}</span>
                                    </span>
                                    <span className="bc-vfp-highlight-right">
                                        <span className="bc-vfp-time-chip">
                                            {formatCompactTimestamp(snapshot.highlightSegment.segment[0])}
                                        </span>
                                        {highlightKeyLabel && <kbd className="bc-vfp-kbd">{highlightKeyLabel}</kbd>}
                                    </span>
                                </button>
                            )}

                            {showDrawerBar && (
                                <div className="bc-vfp-drawer-bar">
                                    <div className="bc-vfp-tabs">
                                        {showDraftsTab && (
                                            <button
                                                type="button"
                                                className={
                                                    "bc-vfp-tab" + (activeDrawer === "drafts" ? " is-active" : "")
                                                }
                                                data-tab="drafts"
                                                aria-expanded={activeDrawer === "drafts"}
                                                onClick={() => toggleDrawer("drafts")}
                                            >
                                                <span>{t("bcFragmentTabDrafts", "Drafts")}</span>
                                                <span className="bc-vfp-tab-count">{submitState.totalCount}</span>
                                                <svg
                                                    viewBox="0 0 12 12"
                                                    width="10"
                                                    height="10"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    strokeWidth="1.6"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    className="bc-vfp-tab-caret"
                                                    aria-hidden="true"
                                                >
                                                    <polyline points="2.5 4.5 6 8 9.5 4.5" />
                                                </svg>
                                            </button>
                                        )}

                                        {showSegmentsTab && (
                                            <button
                                                type="button"
                                                className={
                                                    "bc-vfp-tab" + (activeDrawer === "segments" ? " is-active" : "")
                                                }
                                                data-tab="segments"
                                                aria-expanded={activeDrawer === "segments"}
                                                onClick={() => toggleDrawer("segments")}
                                            >
                                                <span>{t("bcFragmentTabSegments", "Segments")}</span>
                                                <span className="bc-vfp-tab-count">{sortedSegments.length}</span>
                                                <svg
                                                    viewBox="0 0 12 12"
                                                    width="10"
                                                    height="10"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    strokeWidth="1.6"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    className="bc-vfp-tab-caret"
                                                    aria-hidden="true"
                                                >
                                                    <polyline points="2.5 4.5 6 8 9.5 4.5" />
                                                </svg>
                                            </button>
                                        )}

                                        {showChaptersTab && (
                                            <button
                                                type="button"
                                                className={
                                                    "bc-vfp-tab" + (activeDrawer === "chapters" ? " is-active" : "")
                                                }
                                                data-tab="chapters"
                                                aria-expanded={activeDrawer === "chapters"}
                                                onClick={() => toggleDrawer("chapters")}
                                            >
                                                <span>{t("bcFragmentTabChapters", "Chapters")}</span>
                                                <span className="bc-vfp-tab-count">
                                                    {snapshot.builtinFragments.length}
                                                </span>
                                                <svg
                                                    viewBox="0 0 12 12"
                                                    width="10"
                                                    height="10"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    strokeWidth="1.6"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    className="bc-vfp-tab-caret"
                                                    aria-hidden="true"
                                                >
                                                    <polyline points="2.5 4.5 6 8 9.5 4.5" />
                                                </svg>
                                            </button>
                                        )}
                                    </div>

                                    {showSegmentsTab && (
                                        <div className="bc-vfp-drawer-tools">
                                            <button
                                                type="button"
                                                className={
                                                    "bc-vfp-icon-btn" + (activeDrawer === "import" ? " is-active" : "")
                                                }
                                                data-action="import-toggle"
                                                data-bc-tip={t("importSegments", "Import segments")}
                                                data-bc-tip-align="right"
                                                aria-label={t("importSegments", "Import segments")}
                                                aria-expanded={activeDrawer === "import"}
                                                onClick={() => toggleDrawer("import")}
                                            >
                                                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                    <path d="M8 2.5V10" />
                                                    <polyline points="5 7 8 10 11 7" />
                                                    <path d="M2.5 11.5V12.5A1.5 1.5 0 0 0 4 14H12A1.5 1.5 0 0 0 13.5 12.5V11.5" />
                                                </svg>
                                            </button>
                                            {sortedSegments.length > 0 && (
                                                <button
                                                    type="button"
                                                    className="bc-vfp-icon-btn"
                                                    data-action="export"
                                                    data-bc-tip={t("exportSegments", "Export segments")}
                                                    data-bc-tip-align="right"
                                                    aria-label={t("exportSegments", "Export segments")}
                                                    onClick={callbacks.onExportSegments}
                                                >
                                                    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                        <path d="M8 10.5V3" />
                                                        <polyline points="5 6 8 3 11 6" />
                                                        <path d="M2.5 11.5V12.5A1.5 1.5 0 0 0 4 14H12A1.5 1.5 0 0 0 13.5 12.5V11.5" />
                                                    </svg>
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {renderDrawerContent()}
                    </>
                )}
            </section>
        </div>
    );
};

export const VideoFragmentPanelShadowView: React.FC<VideoFragmentPanelProps> = ({ snapshot, callbacks }) => (
    <>
        <style>{VIDEO_FRAGMENT_PANEL_STYLES}</style>
        <VideoFragmentPanelComponent snapshot={snapshot} callbacks={callbacks} />
    </>
);
