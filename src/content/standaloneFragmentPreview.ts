import { setStandalonePreviewActive } from "./skipScheduler";
import { contentState } from "./state";
import {
    computeStandalonePreviewWindow,
    evaluateStandalonePreviewTick,
    getStandalonePreviewPhase,
    normalizeFragmentActionKind,
    STANDALONE_PREVIEW_PADDING_SECONDS,
    StandalonePreviewState,
} from "./videoFragmentPanelCore";
import { SponsorTime } from "../types";
import { getVideo } from "../utils/video";

export interface StandaloneFragmentPreviewOptions {
    onStateChange: (state: StandalonePreviewState | null) => void;
    paddingSeconds?: number;
}

/**
 * Tests a single video fragment standalonely with ±3s padding around it:
 * - "skip": plays 3s before fragmentStart, skips directly to fragmentEnd, plays 3s after, then pauses.
 * - "mute": plays 3s unmuted before, mutes across [fragmentStart, fragmentEnd], plays 3s unmuted after, then pauses.
 * - "poi": jumps directly to the highlight point, plays 3s, then pauses.
 * Other segments and category skip settings are suppressed during standalone preview so each draft is tested in isolation.
 */
export class StandaloneFragmentPreviewController {
    private state: StandalonePreviewState | null = null;
    private video: HTMLVideoElement | null = null;
    private tickTimer: ReturnType<typeof setInterval> | null = null;
    private internalSeekUntil = 0;
    private muteOverrideActive = false;
    private previousMuted = false;
    private readonly onStateChange: (state: StandalonePreviewState | null) => void;
    private readonly paddingSeconds: number;

    constructor(options: StandaloneFragmentPreviewOptions) {
        this.onStateChange = options.onStateChange;
        this.paddingSeconds = options.paddingSeconds ?? STANDALONE_PREVIEW_PADDING_SECONDS;
    }

    public getState(): StandalonePreviewState | null {
        return this.state;
    }

    public isPreviewingSegment(segmentId: string): boolean {
        return Boolean(this.state && this.state.segmentId === segmentId);
    }

    public startPreview(segment: SponsorTime, options?: { isolateOtherSegments?: boolean }): boolean {
        this.stop(false);
        const video = getVideo();
        if (!video) {
            return false;
        }

        const action = normalizeFragmentActionKind(segment.actionType);
        const previewWindow = computeStandalonePreviewWindow(segment, video.duration, this.paddingSeconds);
        if (!previewWindow) {
            return false;
        }

        contentState.previewedSegment = true;
        this.video = video;
        this.internalSeekUntil = Date.now() + 450;

        let initialTime = previewWindow.previewStart;
        let hasSkipped = false;
        if (action === "skip" && previewWindow.previewStart >= previewWindow.fragmentStart - 0.03) {
            // Fragment starts at the beginning of the video; jump straight past it to preview the landing cut.
            initialTime = previewWindow.fragmentEnd;
            hasSkipped = true;
        }

        if (initialTime >= previewWindow.previewEnd - 0.02) {
            const clampedEnd =
                Number.isFinite(video.duration) && video.duration > 0
                    ? Math.min(previewWindow.previewEnd, video.duration)
                    : previewWindow.previewEnd;
            if (!video.paused) {
                video.pause();
            }
            video.currentTime = clampedEnd;
            this.video = null;
            return true;
        }

        const initialPhase =
            action === "poi" || hasSkipped
                ? "lead-out"
                : getStandalonePreviewPhase(initialTime, previewWindow);

        this.state = {
            segmentId: segment.UUID,
            action,
            hasSkipped,
            ...previewWindow,
            currentTime: initialTime,
            phase: initialPhase,
        };

        setStandalonePreviewActive(options?.isolateOtherSegments !== false);
        if (action === "mute" && initialPhase === "inside") {
            this.applyMuteOverride(video, true);
        }
        video.currentTime = initialTime;
        void video.play().catch(() => undefined);

        this.attachListeners(video);
        this.onStateChange({ ...this.state });
        return true;
    }

    public seekAndPauseAt(seconds: number): void {
        this.stop(false);
        const video = getVideo();
        if (!video) {
            return;
        }
        const hasDuration = Number.isFinite(video.duration) && video.duration > 0;
        const clamped = hasDuration
            ? Math.max(0, Math.min(seconds, video.duration))
            : Math.max(0, seconds);
        if (!video.paused) {
            video.pause();
        }
        video.currentTime = clamped;
    }

    public stop(pauseVideo = false): void {
        const hadState = this.state !== null;
        const targetVideo = this.video;
        this.detachListeners();
        if (targetVideo && this.muteOverrideActive) {
            targetVideo.muted = this.previousMuted;
        }
        this.muteOverrideActive = false;
        this.state = null;
        this.video = null;
        setStandalonePreviewActive(false);

        if (pauseVideo && targetVideo && !targetVideo.paused) {
            targetVideo.pause();
        }
        if (hadState) {
            this.onStateChange(null);
        }
    }

    public dispose(): void {
        this.stop(false);
    }

    private applyMuteOverride(video: HTMLVideoElement, shouldMute: boolean): void {
        if (shouldMute) {
            if (!this.muteOverrideActive) {
                this.previousMuted = video.muted;
                this.muteOverrideActive = true;
            }
            if (!video.muted) {
                video.muted = true;
            }
        } else if (this.muteOverrideActive) {
            video.muted = this.previousMuted;
            this.muteOverrideActive = false;
        }
    }

    private attachListeners(video: HTMLVideoElement): void {
        video.addEventListener("timeupdate", this.handleProgress);
        video.addEventListener("seeking", this.handleSeeking);
        video.addEventListener("pause", this.handlePause);
        video.addEventListener("ended", this.handleEnded);
        this.tickTimer = setInterval(this.handleProgress, 50);
    }

    private detachListeners(): void {
        if (this.tickTimer !== null) {
            clearInterval(this.tickTimer);
            this.tickTimer = null;
        }
        if (this.video) {
            this.video.removeEventListener("timeupdate", this.handleProgress);
            this.video.removeEventListener("seeking", this.handleSeeking);
            this.video.removeEventListener("pause", this.handlePause);
            this.video.removeEventListener("ended", this.handleEnded);
        }
    }

    private readonly handleProgress = (): void => {
        if (!this.state || !this.video) {
            return;
        }
        const currentTime = this.video.currentTime;
        if (!Number.isFinite(currentTime)) {
            return;
        }

        const decision = evaluateStandalonePreviewTick(currentTime, this.state);
        if (decision.kind === "stop") {
            const targetVideo = this.video;
            const endTarget = decision.stopTime;
            this.stop(true);
            if (targetVideo && Number.isFinite(endTarget)) {
                const hasDuration = Number.isFinite(targetVideo.duration) && targetVideo.duration > 0;
                targetVideo.currentTime = hasDuration ? Math.min(endTarget, targetVideo.duration) : endTarget;
            }
            return;
        }

        if (decision.kind === "jump") {
            this.internalSeekUntil = Date.now() + 450;
            this.video.currentTime = decision.targetTime;
            this.state = {
                ...this.state,
                hasSkipped: true,
                currentTime: decision.targetTime,
                phase: "lead-out",
            };
            this.onStateChange({ ...this.state });
            return;
        }

        if (this.state.action === "mute") {
            this.applyMuteOverride(this.video, decision.muted);
        }

        const timeDelta = Math.abs(currentTime - this.state.currentTime);
        if (decision.phase !== this.state.phase || timeDelta >= 0.08) {
            this.state = {
                ...this.state,
                currentTime,
                phase: decision.phase,
            };
            this.onStateChange({ ...this.state });
        }
    };

    private readonly handleSeeking = (): void => {
        if (!this.state || !this.video) {
            return;
        }
        if (Date.now() <= this.internalSeekUntil) {
            return;
        }
        const currentTime = this.video.currentTime;
        if (currentTime >= this.state.previewStart - 0.75 && currentTime <= this.state.previewEnd + 0.75) {
            return;
        }
        this.stop(false);
    };

    private readonly handlePause = (): void => {
        if (!this.state) {
            return;
        }
        if (Date.now() <= this.internalSeekUntil) {
            return;
        }
        this.stop(false);
    };

    private readonly handleEnded = (): void => {
        if (!this.state) {
            return;
        }
        this.stop(false);
    };
}
