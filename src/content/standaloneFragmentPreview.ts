import { getContentApp } from "./app";
import { setStandalonePreviewActive } from "./skipScheduler";
import { contentState } from "./state";
import {
    computeStandalonePreviewWindow,
    getStandalonePreviewPhase,
    STANDALONE_PREVIEW_PADDING_SECONDS,
    StandalonePreviewMode,
    StandalonePreviewState,
} from "./videoFragmentPanelCore";
import { SponsorTime } from "../types";
import { getVideo } from "../utils/video";

export interface StandaloneFragmentPreviewOptions {
    onStateChange: (state: StandalonePreviewState | null) => void;
    paddingSeconds?: number;
}

/**
 * Plays a single video fragment standalonely with symmetric ±3s padding around it:
 * - "replay" mode suppresses automatic skip/mute/speed-up so the user can watch the
 *   lead-in (-3s), the full fragment, and the lead-out (+3s) uninterrupted, then pauses.
 * - "skip-test" mode lets the skip engine execute the skip starting from start - 3s,
 *   then auto-pauses cleanly at end + 3s.
 */
export class StandaloneFragmentPreviewController {
    private state: StandalonePreviewState | null = null;
    private video: HTMLVideoElement | null = null;
    private tickTimer: ReturnType<typeof setInterval> | null = null;
    private internalSeekUntil = 0;
    private readonly onStateChange: (state: StandalonePreviewState | null) => void;
    private readonly paddingSeconds: number;

    constructor(options: StandaloneFragmentPreviewOptions) {
        this.onStateChange = options.onStateChange;
        this.paddingSeconds = options.paddingSeconds ?? STANDALONE_PREVIEW_PADDING_SECONDS;
    }

    public getState(): StandalonePreviewState | null {
        return this.state;
    }

    public isPreviewingSegment(segmentId: string, mode?: StandalonePreviewMode): boolean {
        if (!this.state || this.state.segmentId !== segmentId) {
            return false;
        }
        if (mode !== undefined && this.state.mode !== mode) {
            return false;
        }
        return true;
    }

    public startReplay(segment: SponsorTime): boolean {
        return this.start(segment, "replay");
    }

    public startSkipTest(segment: SponsorTime): boolean {
        return this.start(segment, "skip-test");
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

    private start(segment: SponsorTime, mode: StandalonePreviewMode): boolean {
        this.stop(false);
        const video = getVideo();
        if (!video) {
            return false;
        }

        const previewWindow = computeStandalonePreviewWindow(segment, video.duration, this.paddingSeconds);
        if (!previewWindow) {
            return false;
        }

        contentState.previewedSegment = true;
        this.video = video;
        this.internalSeekUntil = Date.now() + 450;

        this.state = {
            segmentId: segment.UUID,
            mode,
            ...previewWindow,
            currentTime: previewWindow.previewStart,
            phase: getStandalonePreviewPhase(previewWindow.previewStart, previewWindow),
        };

        if (mode === "replay") {
            setStandalonePreviewActive(true);
            video.currentTime = previewWindow.previewStart;
            void video.play().catch(() => undefined);
        } else {
            setStandalonePreviewActive(false);
            void getContentApp().commands.execute("skip/previewTime", {
                time: previewWindow.previewStart,
                unpause: true,
                segmentId: segment.UUID,
            });
        }

        this.attachListeners(video);
        this.onStateChange({ ...this.state });
        return true;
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

        if (currentTime >= this.state.previewEnd - 0.02) {
            const endTarget = this.state.previewEnd;
            const targetVideo = this.video;
            this.stop(true);
            if (targetVideo && Number.isFinite(endTarget)) {
                targetVideo.currentTime = Math.min(endTarget, targetVideo.duration || endTarget);
            }
            return;
        }

        const nextPhase = getStandalonePreviewPhase(currentTime, this.state);
        const timeDelta = Math.abs(currentTime - this.state.currentTime);
        if (nextPhase !== this.state.phase || timeDelta >= 0.08) {
            this.state = {
                ...this.state,
                currentTime,
                phase: nextPhase,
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
        if (this.state.mode === "skip-test") {
            // Skip-test intentionally jumps from fragmentStart -> fragmentEnd inside the window
            if (currentTime >= this.state.previewStart - 0.75 && currentTime <= this.state.previewEnd + 0.75) {
                return;
            }
        } else if (currentTime >= this.state.previewStart - 0.5 && currentTime <= this.state.previewEnd + 0.5) {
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
