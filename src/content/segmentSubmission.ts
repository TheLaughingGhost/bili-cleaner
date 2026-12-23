import type { SkipNoticeVoteTarget } from "../components/skipToast/SkipToastComponent";
import Config from "../config";
import { refreshMinimumDuration } from "./segmentVisibility";
import { keybindToString } from "../config/config";
import { VoteResponse } from "../messageTypes";
import { showMessage } from "../render/MessageNotice";
import { VideoFragmentPanel } from "../render/VideoFragmentPanel";
import { getPlayerSurfaces, observePlayerSurfaces } from "../player/PlayerSurface";
import { addCleanupListener } from "../utils/cleanup";
import { asyncRequestToServer } from "../requests/requests";
import { getSegmentsByVideoID } from "../requests/segments";
import { hasCustomUsername } from "../requests/user";
import { getVideoLabel } from "../requests/videoLabels";
import {
    ActionType,
    BVID,
    Category,
    NewVideoID,
    SegmentUUID,
    SponsorHideType,
    SponsorSourceType,
    SponsorTime,
} from "../types";
import Utils from "../utils";
import { BuiltinFragment, fetchBuiltinFragments, isBuiltinFragmentMarked } from "../utils/builtinFragments";
import { checkCidReplacement } from "./cidReplacement";
import { removePageCidMap } from "../utils/exporter";
import { getErrorMessage, getFormattedTime } from "../utils/formating";
import { getHash, getVideoIDHash, HashedValue } from "../utils/hash";
import { getCidMapFromWindow } from "../utils/injectedScriptMessageUtils";
import { logUiLifecycle } from "../utils/logger";
import { getHashParams } from "../utils/pageUtils";
import { generateUserID } from "../utils/setup";
import { getBvID, getCid, getVideo, getVideoID, waitForVideo } from "../utils/video";
import { parseBvidAndCidFromVideoId } from "../utils/videoIdUtils";
import { openWarningDialog } from "../utils/warnings";
import { getContentApp } from "./app";
import { CONTENT_EVENTS } from "./app/events";
import { isSponsorCounted, unmarkSponsorCounted } from "./skipScheduler";
import { contentState, syncContentStateStore } from "./state";

const utils = new Utils();

let lookupWaiting = false;
let loadedPreloadedSegment = false;
function getUIState() {
    return getContentApp().ui.getState();
}

function patchUIState(patch: Partial<ReturnType<typeof getUIState>>): void {
    getContentApp().ui.patchState(patch);
}

function getVideoFragmentPanel(): VideoFragmentPanel {
    const app = getContentApp();
    const existingPanel = app.ui.getState().videoFragmentPanel;
    if (existingPanel) {
        return existingPanel;
    }

    const videoFragmentPanel = new VideoFragmentPanel({
        clearSponsorTimes,
        submitDraftSegments: (options) => sendSubmitMessage(options),
    });
    app.ui.patchState({ videoFragmentPanel });
    return videoFragmentPanel;
}

function emitSubmittingChanged(getFromConfig: boolean, source: string): void {
    syncContentStateStore(source);
    getContentApp().bus.emit(
        CONTENT_EVENTS.SEGMENTS_SUBMITTING_CHANGED,
        {
            sponsorTimesSubmitting: contentState.sponsorTimesSubmitting,
            getFromConfig,
            videoID: getVideoID(),
        },
        { source }
    );
}

interface CommitSubmittingSegmentsOptions {
    source: string;
    getFromConfig?: boolean;
    persist?: boolean;
    videoID?: NewVideoID | null;
}

function cloneSubmittingSegment(segment: SponsorTime): SponsorTime {
    const clonedBounds: SponsorTime["segment"] =
        segment.segment.length === 2 ? [segment.segment[0], segment.segment[1]] : [segment.segment[0]];
    return {
        ...segment,
        segment: clonedBounds,
    };
}

function persistSubmittingSegments(videoID: NewVideoID | null, segments: SponsorTime[]): void {
    if (!videoID) {
        return;
    }

    if (segments.length > 0) {
        void storePageCidMap(getBvID()!);
        Config.local.unsubmittedSegments[videoID] = segments.map(cloneSubmittingSegment);
    } else {
        delete Config.local.unsubmittedSegments[videoID];
        removePageCidMap(videoID);
    }

    Config.forceLocalUpdate("unsubmittedSegments");
}

function commitSubmittingSegments(nextSegments: SponsorTime[], options: CommitSubmittingSegmentsOptions): void {
    const videoID = options.videoID ?? getVideoID();
    const segments = nextSegments.map(cloneSubmittingSegment);

    if (options.persist) {
        persistSubmittingSegments(videoID, segments);
    }

    contentState.sponsorTimesSubmitting = segments;

    if (options.getFromConfig && segments.length > 0) {
        contentState.previewedSegment = true;
    }

    emitSubmittingChanged(Boolean(options.getFromConfig), options.source);
}

function loadSubmittingSegmentsFromConfig(videoID: NewVideoID | null = getVideoID()): SponsorTime[] {
    const segmentTimes = videoID ? Config.local.unsubmittedSegments[videoID] : undefined;
    if (segmentTimes === undefined) {
        return [];
    }

    return segmentTimes.map((segmentTime) => ({
        ...cloneSubmittingSegment(segmentTime),
        cid: getCid(),
    }));
}

function addSubmittingSegment(segment: SponsorTime, source = "segmentSubmission.addSubmittingSegment"): void {
    commitSubmittingSegments([...contentState.sponsorTimesSubmitting, segment], {
        source,
        persist: true,
    });
}

function replaceSubmittingSegments(
    segments: SponsorTime[],
    source = "segmentSubmission.replaceSubmittingSegments",
    getFromConfig = false
): void {
    commitSubmittingSegments(segments, {
        source,
        getFromConfig,
        persist: true,
    });
}

function removeSubmittingSegment(index: number, source = "segmentSubmission.removeSubmittingSegment"): void {
    if (index < 0 || index >= contentState.sponsorTimesSubmitting.length) {
        return;
    }

    replaceSubmittingSegments(
        contentState.sponsorTimesSubmitting.filter((_, i) => i !== index),
        source
    );
}

function clearSubmittingSegments(source = "segmentSubmission.clearSubmittingSegments", resetNotice = false): void {
    const videoID = getVideoID();
    const hasConfigSegments = Boolean(videoID && Config.local.unsubmittedSegments[videoID]?.length > 0);
    const hasStateSegments = contentState.sponsorTimesSubmitting.length > 0;

    if (!hasConfigSegments && !hasStateSegments) {
        return;
    }

    if (resetNotice) {
        closeSubmissionMenu();
    }

    commitSubmittingSegments([], {
        source,
        persist: true,
        videoID,
    });
}

function emitSegmentsLoaded(source: string): void {
    syncContentStateStore(source);
    getContentApp().bus.emit(
        CONTENT_EVENTS.SEGMENTS_LOADED,
        {
            sponsorTimes: contentState.sponsorTimes,
            status: contentState.lastResponseStatus,
            videoID: getVideoID(),
        },
        { source }
    );
}

function emitSegmentUpdated(
    segment: SponsorTime,
    reason: "popupHide" | "voteDown" | "voteUp" | "categoryVote",
    source: string
): void {
    syncContentStateStore(source);
    getContentApp().bus.emit(
        CONTENT_EVENTS.SEGMENT_UPDATED,
        {
            videoID: getVideoID(),
            UUID: segment.UUID,
            segment,
            reason,
        },
        { source }
    );
}

function disableSkipButtonIfNoVisiblePoi(source: string): void {
    if (
        getUIState().skipButtonControlBar?.isEnabled() &&
        contentState.sponsorTimesSubmitting.every(
            (s) => s.hidden !== SponsorHideType.Visible || s.actionType !== ActionType.Poi
        )
    ) {
        getContentApp().bus.emit(
            CONTENT_EVENTS.SKIP_BUTTON_STATE_CHANGED,
            {
                enabled: false,
                segment: null,
            },
            { source }
        );
    }
}

function sendInfoUpdatedMessage(): void {
    chrome.runtime.sendMessage({
        message: "infoUpdated",
        found: contentState.sponsorDataFound,
        status: contentState.lastResponseStatus,
        sponsorTimes: contentState.sponsorTimes,
        time: getVideo()?.currentTime ?? 0,
    });
}

async function storePageCidMap(bvid: BVID): Promise<void> {
    const mapData = Config.local!.videoPageCidMap ?? {};
    const cidMap = await getCidMapFromWindow(bvid);
    if (cidMap && cidMap.size > 0) {
        mapData[bvid] = Object.fromEntries(cidMap);
        Config.local!.videoPageCidMap = mapData;
        Config.forceLocalUpdate("videoPageCidMap");
    }
}

export function getSkipButtonControlBar() {
    return getUIState().skipButtonControlBar;
}

export function resetSubmissionState(): void {
    loadedPreloadedSegment = false;
    lookupWaiting = false;
    getUIState().videoFragmentPanel?.closeSubmitDrawer();
    patchUIState({
        skipButtonControlBar: null,
    });
}

export function registerSegmentSubmission(): void {
    const app = getContentApp();
    getVideoFragmentPanel();
    addCleanupListener(
        observePlayerSurfaces((surface) => {
            if (!surface.supportsSubmission && getUIState().videoFragmentPanel?.isSubmitDrawerOpen()) {
                closeSubmissionMenu();
                showSubmissionUnavailableMessage();
            }
            return () => undefined;
        })
    );

    app.commands.register("segment/toggleCapture", () => startOrEndTimingNewSegment());
    app.commands.register("segment/cancelCapture", () => cancelCreatingSegment());
    app.commands.register("segment/submit", () => submitSegments());
    app.commands.register("segment/openSubmissionMenu", () => openSubmissionMenu());
    app.commands.register("segment/getBuiltinFragments", () => getBuiltinFragmentsForCurrentVideo());
    app.commands.register("segment/markBuiltinFragment", ({ start, end, openMenu }) =>
        markBuiltinFragment(start, end, openMenu)
    );
    app.commands.register("segment/previewRecent", () => previewRecentSegment());
    app.commands.register("segment/isCreationInProgress", () => isSegmentCreationInProgress());
    app.commands.register("segment/getRealCurrentTime", () => getRealCurrentTime());
    app.commands.register("segment/vote", ({ type, UUID, category, skipNotice }) =>
        vote(type, UUID, category, skipNotice)
    );
    app.commands.register("segment/voteAsync", ({ type, UUID, category }) => voteAsync(type, UUID, category));
    app.commands.register("segments/lookup", ({ keepOldSubmissions, ignoreServerCache, forceUpdatePreviewBar }) =>
        sponsorsLookup(keepOldSubmissions, ignoreServerCache, forceUpdatePreviewBar)
    );
    app.commands.register("segments/updateSubmitting", ({ getFromConfig }) =>
        updateSponsorTimesSubmitting(getFromConfig)
    );
    app.commands.register("segments/addSubmitting", ({ segment, source }) => addSubmittingSegment(segment, source));
    app.commands.register("segments/replaceSubmitting", ({ segments, source, getFromConfig }) =>
        replaceSubmittingSegments(segments, source, getFromConfig)
    );
    app.commands.register("segments/removeSubmitting", ({ index, source }) => removeSubmittingSegment(index, source));
    app.commands.register("segments/clearSubmitting", ({ source, resetNotice }) =>
        clearSubmittingSegments(source, resetNotice)
    );
    app.commands.register("segments/import", ({ importedSegments }) => importSegments(importedSegments));
    app.commands.register("ui/updatePlayerButtons", () => updateVisibilityOfPlayerControlsButton());

    app.bus.on(CONTENT_EVENTS.PLAYER_UI_READY, () => {
        void updateVisibilityOfPlayerControlsButton();
    });

    app.bus.on(CONTENT_EVENTS.SEGMENTS_LOADED, ({ videoID }) => {
        if (videoID !== getVideoID()) {
            return;
        }

        void updateVisibilityOfPlayerControlsButton();
        sendInfoUpdatedMessage();

        if (Config.config.isVip) {
            void lockedCategoriesLookup();
        }
    });
    app.bus.on(CONTENT_EVENTS.SEGMENTS_SUBMITTING_CHANGED, ({ videoID }) => {
        if (videoID !== getVideoID()) {
            return;
        }

        void updateVisibilityOfPlayerControlsButton();
    });
    app.bus.on(CONTENT_EVENTS.SEGMENT_UPDATED, ({ videoID }) => {
        if (videoID !== getVideoID()) {
            return;
        }

        disableSkipButtonIfNoVisiblePoi("segmentSubmission.segmentUpdated");
    });
}

export async function sponsorsLookup(keepOldSubmissions = true, ignoreServerCache = false, forceUpdatePreviewBar = false): Promise<void> {
    const videoID = getVideoID();
    const { cid } = parseBvidAndCidFromVideoId(videoID);
    void forceUpdatePreviewBar;
    if (!videoID) {
        console.error("[SponsorBlock] Attempted to fetch segments with a null/undefined videoID.");
        return;
    }
    if (lookupWaiting) return;

    if (!getVideo()) {
        await waitForVideo();

        lookupWaiting = true;
        setTimeout(() => {
            lookupWaiting = false;
            sponsorsLookup(keepOldSubmissions, ignoreServerCache, forceUpdatePreviewBar);
        }, 100);
        return;
    }

    const hashPrefix = (await getVideoIDHash(videoID)).slice(0, 4) as BVID & HashedValue;
    const segmentResponse = await getSegmentsByVideoID(videoID, ignoreServerCache);

    if (videoID !== getVideoID()) return;

    contentState.lastResponseStatus = segmentResponse?.status;

    if (segmentResponse.status === 200) {
        let receivedSegments: SponsorTime[] = segmentResponse.segments?.filter(segment => segment.cid === cid);
        const raw = (segmentResponse.rawSegments ?? segmentResponse.segments ?? []).filter(segment => segment.cid === cid);

        if (receivedSegments) {
            const rawById = new Map(raw.map(segment => [segment.UUID, segment]));
            receivedSegments = receivedSegments.map(segment => rawById.get(segment.UUID) ?? segment);

            if (contentState.sponsorTimes !== null && keepOldSubmissions) {
                for (let i = 0; i < contentState.sponsorTimes.length; i++) {
                    if (contentState.sponsorTimes[i].source === SponsorSourceType.Local) {
                        receivedSegments.push(contentState.sponsorTimes[i]);
                    }
                }
            }

            const oldSegments = new Map([...(contentState.rawSegments ?? []), ...(contentState.sponsorTimes ?? [])].map(segment => [segment.UUID, segment]));
            const candidates = new Map([...raw, ...receivedSegments].map(segment => [segment.UUID, segment]));

            if (keepOldSubmissions) {
                for (const segment of candidates.values()) {
                    const previous = oldSegments.get(segment.UUID);
                    if (previous) {
                        segment.hidden = previous.hidden;
                        segment.category = previous.category;
                    }
                }
            }

            const downvotedData = Config.local.downvotedSegments[hashPrefix];
            if (downvotedData) {
                for (const segment of candidates.values()) {
                    const hashedUUID = await getHash(segment.UUID, 1);
                    const segmentDownvoteData = downvotedData.segments.find((downvote) => downvote.uuid === hashedUUID);
                    if (segmentDownvoteData) {
                        segment.hidden = segmentDownvoteData.hidden;
                    }
                }
            }
            refreshMinimumDuration(receivedSegments, Config.config.minDuration);
            if (videoID !== getVideoID()) return;
            // Publish only after all candidates have inherited user exclusions.
            contentState.rawSegments = raw;
            contentState.sponsorTimes = receivedSegments;
            contentState.sponsorDataFound = receivedSegments.length > 0;
        }
    }
    emitSegmentsLoaded("segmentSubmission.sponsorsLookup");
    if (segmentResponse.status === 200 && videoID === getVideoID()) {
        void checkCidReplacement(videoID, segmentResponse.rawSegments ?? segmentResponse.segments ?? [],
            () => sponsorsLookup(true, true, true)).catch(() => { /* Best effort; retain current playback. */ });
    }
}

export async function lockedCategoriesLookup(): Promise<void> {
    const hashPrefix = (await getHash(getVideoID(), 1)).slice(0, 4);
    const response = await asyncRequestToServer("GET", "/api/lockCategories/" + hashPrefix);

    if (response.ok) {
        try {
            const categoriesResponse = JSON.parse(response.responseText).filter(
                (lockInfo) => lockInfo.videoID === getVideoID()
            )[0]?.categories;
            if (Array.isArray(categoriesResponse)) {
                contentState.lockedCategories = categoriesResponse;
                syncContentStateStore("segmentSubmission.lockedCategoriesLookup");
            }
        } catch (e) { } //eslint-disable-line no-empty
    }
}

/** Synchronizes the right-sidebar video fragment management panel with current state. */
export async function updateVisibilityOfPlayerControlsButton(): Promise<void> {
    if (!getVideoID()) return;

    const panel = getVideoFragmentPanel();
    panel.sync();
    logUiLifecycle("videoFragmentPanel", "state", {
        action: "updateVisibility",
        videoID: getVideoID(),
    });

    updateSegmentSubmitting();
}

/** Updates the right-sidebar fragment panel with current unsubmitted segments. */
export function updateSegmentSubmitting(): void {
    if (!getVideoID()) return;
    getVideoFragmentPanel().updateSegmentSubmitting(contentState.sponsorTimesSubmitting);
}

/**
 * Used for submitting. This will use the HTML displayed number when required as the video's
 * current time is out of date while scrubbing or at the end of the getVideo(). This is not needed
 * for sponsor skipping as the video is not playing during these times.
 */
export function getRealCurrentTime(): number {
    const endingDataSelect = document.querySelector(".bpx-player-ending-wrap")?.getAttribute("data-select");

    if (endingDataSelect === "1") {
        return getVideo()?.duration;
    } else {
        return getVideo().currentTime;
    }
}

export function startOrEndTimingNewSegment(): void {
    const roundedTime = Math.round((getRealCurrentTime() + Number.EPSILON) * 1000) / 1000;
    const nextSegments = contentState.sponsorTimesSubmitting.map(cloneSubmittingSegment);

    if (!isSegmentCreationInProgress()) {
        nextSegments.push({
            cid: getCid(),
            segment: [roundedTime],
            UUID: generateUserID() as SegmentUUID,
            category: Config.config.defaultCategory,
            actionType: ActionType.Skip,
            source: SponsorSourceType.Local,
        });
    } else {
        const existingSegment = nextSegments[nextSegments.length - 1];
        const existingTime = existingSegment.segment[0];
        const currentTime = roundedTime;

        existingSegment.segment = [Math.min(existingTime, currentTime), Math.max(existingTime, currentTime)];
    }

    replaceSubmittingSegments(nextSegments, "segmentSubmission.startOrEndTimingNewSegment");
    sponsorsLookup(true, true);

    if (
        contentState.lastResponseStatus !== 200 &&
        contentState.lastResponseStatus !== 404 &&
        !contentState.shownSegmentFailedToFetchWarning &&
        Config.config.showSegmentFailedToFetchWarning
    ) {
        showMessage(chrome.i18n.getMessage("segmentFetchFailureWarning"), "warning");

        contentState.shownSegmentFailedToFetchWarning = true;
    }
}

export function getIncompleteSegment(): SponsorTime {
    return contentState.sponsorTimesSubmitting[contentState.sponsorTimesSubmitting.length - 1];
}

/** Is the latest submitting segment incomplete */
export function isSegmentCreationInProgress(): boolean {
    const segment = getIncompleteSegment();
    return segment && segment?.segment?.length !== 2;
}

export function cancelCreatingSegment(): void {
    if (isSegmentCreationInProgress()) {
        if (contentState.sponsorTimesSubmitting.length > 1) {
            removeSubmittingSegment(
                contentState.sponsorTimesSubmitting.length - 1,
                "segmentSubmission.cancelCreatingSegment"
            );
        } else {
            clearSubmittingSegments("segmentSubmission.cancelCreatingSegment", true);
        }
    }
}

export function updateSponsorTimesSubmitting(getFromConfig = true): void {
    if (getFromConfig) {
        const preloaded = getSubmittingSegmentsWithPreloaded(loadSubmittingSegmentsFromConfig());
        commitSubmittingSegments(preloaded.segments, {
            source: "segmentSubmission.updateSponsorTimesSubmitting",
            getFromConfig,
            persist: preloaded.pushed,
        });

        return;
    }

    commitSubmittingSegments(contentState.sponsorTimesSubmitting, {
        source: "segmentSubmission.updateSponsorTimesSubmitting",
        getFromConfig,
        persist: false,
    });
}

export function clearSponsorTimes(): void {
    clearSubmittingSegments("segmentSubmission.clearSponsorTimes", true);
}

export function importSegments(importedSegments: SponsorTime[]): void {
    let addedSegments = false;
    const nextSegments = contentState.sponsorTimesSubmitting.map(cloneSubmittingSegment);

    for (const segment of importedSegments) {
        if (
            !nextSegments.some(
                (s) =>
                    Math.abs(s.segment[0] - segment.segment[0]) < 1 &&
                    Math.abs(s.segment[1] - segment.segment[1]) < 1
            )
        ) {
            nextSegments.push(segment);
            addedSegments = true;
        }
    }

    if (!addedSegments) {
        return;
    }

    replaceSubmittingSegments(nextSegments, "segmentSubmission.importSegments");
    openSubmissionMenu();
}

export async function getBuiltinFragmentsForCurrentVideo(): Promise<BuiltinFragment[]> {
    const bvid = getBvID();
    const cid = getCid();
    if (!bvid || !cid) {
        return [];
    }

    const duration = getVideo()?.duration;
    return fetchBuiltinFragments(bvid, cid, duration);
}

export function markBuiltinFragment(
    start: number,
    end: number,
    openMenu = true
): { added: boolean; segments: SponsorTime[] } {
    if (!getVideoID() || !Number.isFinite(start) || !Number.isFinite(end)) {
        return {
            added: false,
            segments: contentState.sponsorTimesSubmitting.map(cloneSubmittingSegment),
        };
    }

    const videoDuration = getVideo()?.duration;
    const hasValidDuration = typeof videoDuration === "number" && Number.isFinite(videoDuration) && videoDuration > 0;
    const normalizedStart = Math.max(0, Math.round((start + Number.EPSILON) * 1000) / 1000);
    const clampedEnd = hasValidDuration ? Math.min(end, videoDuration) : end;
    const normalizedEnd = Math.round((clampedEnd + Number.EPSILON) * 1000) / 1000;

    if (normalizedEnd <= normalizedStart) {
        return {
            added: false,
            segments: contentState.sponsorTimesSubmitting.map(cloneSubmittingSegment),
        };
    }

    const nextSegments = contentState.sponsorTimesSubmitting.map(cloneSubmittingSegment);
    let added = false;

    if (!isBuiltinFragmentMarked({ start: normalizedStart, end: normalizedEnd }, nextSegments)) {
        const newSegment: SponsorTime = {
            cid: getCid(),
            segment: [normalizedStart, normalizedEnd],
            UUID: generateUserID() as SegmentUUID,
            category: Config.config.defaultCategory,
            actionType: ActionType.Skip,
            source: SponsorSourceType.Local,
        };

        const lastSegment = nextSegments[nextSegments.length - 1];
        if (lastSegment && lastSegment.segment?.length !== 2) {
            nextSegments.splice(nextSegments.length - 1, 0, newSegment);
        } else {
            nextSegments.push(newSegment);
        }

        contentState.previewedSegment = true;
        replaceSubmittingSegments(nextSegments, "segmentSubmission.markBuiltinFragment");
        void sponsorsLookup(true, true);
        added = true;
    }

    if (openMenu) {
        ensureSubmissionMenuOpen();
    }

    return {
        added,
        segments: contentState.sponsorTimesSubmitting.map(cloneSubmittingSegment),
    };
}

export async function vote(
    type: number,
    UUID: SegmentUUID,
    category?: Category,
    skipNotice?: SkipNoticeVoteTarget
): Promise<VoteResponse> {
    if (skipNotice !== null && skipNotice !== undefined) {
        skipNotice.addVoteButtonInfo(chrome.i18n.getMessage("Loading"));
        skipNotice.setNoticeInfoMessage();
    }

    const response = await voteAsync(type, UUID, category);
    if (response !== undefined && skipNotice !== null && skipNotice !== undefined) {
        if (response.successType === 1 || (response.successType === -1 && response.statusCode === 429)) {
            const target = utils.getSponsorTimeFromUUID(contentState.sponsorTimes, UUID);
            if (target) {
                skipNotice.afterVote(target, type, category);
            }
        } else if (response.successType === -1) {
            if (
                response.statusCode === 403 &&
                response.responseText.startsWith("Vote rejected due to a tip from a moderator.")
            ) {
                void openWarningDialog();
            } else {
                skipNotice.setNoticeInfoMessage(getErrorMessage(response.statusCode, response.responseText));
            }
            skipNotice.resetVoteButtonInfo();
        }
    }

    return response;
}

export async function voteAsync(type: number, UUID: SegmentUUID, category?: Category): Promise<VoteResponse | undefined> {
    const sponsorIndex = utils.getSponsorIndexFromUUID(contentState.sponsorTimes, UUID);

    if (sponsorIndex === -1 || contentState.sponsorTimes[sponsorIndex].source !== SponsorSourceType.Server) {
        return Promise.resolve(undefined);
    }

    const counted = isSponsorCounted(UUID);
    if ((type === 0 && counted) || (type === 1 && !counted)) {
        let factor = 1;
        if (type === 0) {
            factor = -1;

            unmarkSponsorCounted(UUID);
        }

        Config.config.minutesSaved =
            Config.config.minutesSaved +
            (factor * (contentState.sponsorTimes[sponsorIndex].segment[1] - contentState.sponsorTimes[sponsorIndex].segment[0])) / 60;

        Config.config.skipCount = Config.config.skipCount + factor;
    }

    return new Promise((resolve) => {
        chrome.runtime.sendMessage(
            {
                message: "submitVote",
                type: type,
                UUID: UUID,
                category: category,
            },
            (response) => {
                if (response.successType === 1) {
                    const segment = utils.getSponsorTimeFromUUID(contentState.sponsorTimes, UUID);
                    if (segment) {
                        let reason: "voteDown" | "voteUp" | "categoryVote" | null = null;
                        if (type === 0) {
                            segment.hidden = SponsorHideType.Downvoted;
                            reason = "voteDown";
                        } else if (category) {
                            segment.category = category;
                            reason = "categoryVote";
                        } else if (type === 1) {
                            segment.hidden = SponsorHideType.Visible;
                            reason = "voteUp";
                        }

                        if (!category && !Config.config.isVip) {
                            utils.addHiddenSegment(getVideoID(), segment.UUID, segment.hidden);
                        }

                        if (reason) {
                            emitSegmentUpdated(segment, reason, "segmentSubmission.voteAsync");
                        }
                    }
                }

                resolve(response);
            }
        );
    });
}

export function closeSubmissionMenu(): void {
    getUIState().videoFragmentPanel?.closeSubmitDrawer();
}

function showSubmissionUnavailableMessage(): void {
    showMessage(chrome.i18n.getMessage("submissionUnavailableInPip"), "warning");
}

function canOpenSubmission(): boolean {
    if (getPlayerSurfaces().every((surface) => surface.supportsSubmission)) {
        return true;
    }
    showSubmissionUnavailableMessage();
    return false;
}

export function openSubmissionMenu(): void {
    if (!canOpenSubmission()) {
        return;
    }
    if (contentState.sponsorTimesSubmitting !== undefined && contentState.sponsorTimesSubmitting.length > 0) {
        getVideoFragmentPanel().openSubmitDrawer(true);
    }
}

export function ensureSubmissionMenuOpen(): void {
    if (!canOpenSubmission()) {
        return;
    }
    if (contentState.sponsorTimesSubmitting !== undefined && contentState.sponsorTimesSubmitting.length > 0) {
        getVideoFragmentPanel().openSubmitDrawer(false);
    }
}

export function previewRecentSegment(): void {
    if (contentState.sponsorTimesSubmitting !== undefined && contentState.sponsorTimesSubmitting.length > 0) {
        getVideoFragmentPanel().previewRecentDraft();
    }
}

export function submitSegments(): void {
    if (!canOpenSubmission()) {
        return;
    }
    const panel = getUIState().videoFragmentPanel;
    if (
        contentState.sponsorTimesSubmitting !== undefined &&
        contentState.sponsorTimesSubmitting.length > 0 &&
        panel?.isSubmitDrawerOpen()
    ) {
        void panel.submitDrafts();
    }
}

export async function sendSubmitMessage(options?: { skipUsernameCheck?: boolean }): Promise<boolean> {
    if (!canOpenSubmission()) {
        return false;
    }

    if (!options?.skipUsernameCheck && !(await hasCustomUsername())) {
        getVideoFragmentPanel().openUsernamePrompt();
        return false;
    }

    if (
        !contentState.previewedSegment &&
        !contentState.sponsorTimesSubmitting.every(
            (segment) =>
                [ActionType.Full, ActionType.Poi].includes(segment.actionType) ||
                segment.segment[1] >= getVideo()?.duration ||
                segment.segment[0] === 0
        )
    ) {
        showMessage(
            `${chrome.i18n.getMessage("previewSegmentRequired")} ${keybindToString(Config.config.previewKeybind)}`,
            "warning"
        );
        return false;
    }

    let adjustedSegmentDuration = false;
    const normalizedSegments = contentState.sponsorTimesSubmitting.map((segment) => {
        const nextSegment = cloneSubmittingSegment(segment);
        const videoDuration = getVideo()?.duration;
        if (typeof videoDuration === "number" && Number.isFinite(videoDuration) && nextSegment.segment[1] > videoDuration) {
            nextSegment.segment[1] = videoDuration;
            adjustedSegmentDuration = true;
        }

        return nextSegment;
    });

    if (adjustedSegmentDuration) {
        replaceSubmittingSegments(normalizedSegments, "segmentSubmission.sendSubmitMessage.normalizeDuration");
    }

    if (Config.config.minDuration > 0) {
        for (let i = 0; i < contentState.sponsorTimesSubmitting.length; i++) {
            const duration = contentState.sponsorTimesSubmitting[i].segment[1] - contentState.sponsorTimesSubmitting[i].segment[0];
            if (duration > 0 && duration < Config.config.minDuration) {
                const confirmShort =
                    chrome.i18n.getMessage("shortCheck") + "\n\n" + getSegmentsMessage(contentState.sponsorTimesSubmitting);

                if (!confirm(confirmShort)) {
                    return false;
                }
            }
        }
    }

    const panel = getVideoFragmentPanel();
    panel.setSubmitStatus("submitting");

    if (!Config.config.userID) {
        Config.config.userID = generateUserID();
    }
    const response = await asyncRequestToServer("POST", "/api/skipSegments", {
        videoID: getBvID(),
        cid: getCid(),
        userID: Config.config.userID,
        publicUserID: await getHash(Config.config.userID),
        segments: contentState.sponsorTimesSubmitting,
        videoDuration: getVideo()?.duration,
        userAgent: `${chrome.runtime.id}/v${chrome.runtime.getManifest().version}`,
    });

    if (response.status === 200) {
        panel.setSubmitStatus("idle");

        const newSegments = contentState.sponsorTimesSubmitting.map(cloneSubmittingSegment);
        try {
            const receivedNewSegments = JSON.parse(response.responseText);
            if (receivedNewSegments?.length === newSegments.length) {
                for (let i = 0; i < receivedNewSegments.length; i++) {
                    newSegments[i].UUID = receivedNewSegments[i].UUID;
                    newSegments[i].source = SponsorSourceType.Server;
                }
            }
        } catch (e) { } // eslint-disable-line no-empty

        contentState.sponsorTimes = (contentState.sponsorTimes || []).concat(newSegments).sort((a, b) => a.segment[0] - b.segment[0]);

        Config.config.sponsorTimesContributed = Config.config.sponsorTimesContributed + newSegments.length;

        Config.config.submissionCountSinceCategories = Config.config.submissionCountSinceCategories + 1;

        clearSubmittingSegments("segmentSubmission.sendSubmitMessage.success");

        emitSegmentsLoaded("segmentSubmission.sendSubmitMessage.success");

        const fullVideoSegment = contentState.sponsorTimes.filter((time) => time.actionType === ActionType.Full)[0];
        if (fullVideoSegment) {
            getVideoLabel(getVideoID(), true);
        }

        return true;
    } else {
        panel.setSubmitStatus("failed");

        if (response.status === 403 && response.responseText.includes("USERNAME_REQUIRED")) {
            Config.config.usernameSet = false;
            panel.openUsernamePrompt();
            showMessage(chrome.i18n.getMessage("usernameRequiredToSubmit"), "warning");
        } else if (
            response.status === 403 &&
            response.responseText.startsWith("Submission rejected due to a tip from a moderator.")
        ) {
            void openWarningDialog();
        } else {
            showMessage(getErrorMessage(response.status, response.responseText), "warning");
        }
    }

    return false;
}

export function getSegmentsMessage(sponsorTimes: SponsorTime[]): string {
    let sponsorTimesMessage = "";

    for (let i = 0; i < sponsorTimes.length; i++) {
        for (let s = 0; s < sponsorTimes[i].segment.length; s++) {
            let timeMessage = getFormattedTime(sponsorTimes[i].segment[s]);
            if (s == 1) {
                timeMessage = " " + chrome.i18n.getMessage("to") + " " + timeMessage;
            } else if (i > 0) {
                timeMessage = ", " + timeMessage;
            }

            sponsorTimesMessage += timeMessage;
        }
    }

    return sponsorTimesMessage;
}

function getSubmittingSegmentsWithPreloaded(baseSegments: SponsorTime[]): { segments: SponsorTime[]; pushed: boolean } {
    if (loadedPreloadedSegment) {
        return {
            segments: baseSegments.map(cloneSubmittingSegment),
            pushed: false,
        };
    }

    loadedPreloadedSegment = true;
    const hashParams = getHashParams();

    let pushed = false;
    const nextSegments = baseSegments.map(cloneSubmittingSegment);
    const segments = hashParams.segments;
    if (Array.isArray(segments)) {
        for (const segment of segments) {
            if (Array.isArray(segment.segment)) {
                if (
                    !nextSegments.some(
                        (s) => s.segment[0] === segment.segment[0] && s.segment[1] === segment.segment[1]
                    )
                ) {
                    nextSegments.push({
                        cid: getCid(),
                        segment: segment.segment,
                        UUID: generateUserID() as SegmentUUID,
                        category: segment.category ? segment.category : Config.config.defaultCategory,
                        actionType: segment.actionType ? segment.actionType : ActionType.Skip,
                        source: SponsorSourceType.Local,
                    });

                    pushed = true;
                }
            }
        }
    }

    return {
        segments: nextSegments,
        pushed,
    };
}

export function checkForPreloadedSegment(): void {
    const preloaded = getSubmittingSegmentsWithPreloaded(contentState.sponsorTimesSubmitting);

    if (preloaded.pushed) {
        replaceSubmittingSegments(preloaded.segments, "segmentSubmission.checkForPreloadedSegment");
    }
}
