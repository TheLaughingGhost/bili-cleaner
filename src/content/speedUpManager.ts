import { getRuleRuntime, isRuleEngineEnabled } from "./skipRules/bridge";
import Config from "../config";
import { ActionType, SponsorHideType, SponsorTime } from "../types";
import { getVideo } from "../utils/video";
import { logDebug } from "../utils/logger";
import { getContentApp } from "./app";
import { CONTENT_EVENTS } from "./app/events";
import { contentState, skipBuffer } from "./state";

/** : ( startSpeedUp ,  rate). */
interface SpeedUpContext {
    segments: SponsorTime[];
    start: number;
    end: number;
    originalRate: number;
}

/** :  +  + /,  deactivate . */
interface SpeedUpSession extends SpeedUpContext {
    // /,  VIDEO_ELEMENT_CHANGED  getVideo() , 
    video: HTMLVideoElement;
    rate: number;
    checkInterval: ReturnType<typeof setInterval> | null;
    completionTimeout: ReturnType<typeof setTimeout> | null;
    timeUpdateHandler: (() => void) | null;
    noticeStates: Map<string, boolean>;
    showNotices: boolean;
}

let session: SpeedUpSession | null = null;
/** PAUSE , PLAY () */
let pausedSession: SpeedUpContext | null = null;
/**  Mute : (),  */
const muteState: {
    muted: boolean;
    timers: ReturnType<typeof setTimeout>[];
    windows: Array<{ entryAt: number; exitAt: number }>;
} = { muted: false, timers: [], windows: [] };
const manuallyCancelledMap = new Map<string, { range: [number, number]; expiresAt: number }>();
/** :  ratechange,  PLAY/PLAYING  */
const lastEventAt = { programmaticRate: -Infinity, resumeAttempt: -Infinity };

/** (): " epsilon",  */
const COMPLETION_EPSILON = 0.05;

function safeCommand(callback: () => unknown, label: string): void {
    try {
        Promise.resolve(callback()).catch((error) => logDebug(`[SB SpeedUp] ${label} error: ` + String(error)));
    } catch (error) {
        logDebug(`[SB SpeedUp] ${label} error: ` + String(error));
    }
}

/** : ,  ratechange. */
function setProgrammaticRate(video: HTMLVideoElement, rate: number): void {
    lastEventAt.programmaticRate = performance.now();
    try {
        if (video.playbackRate !== rate) video.playbackRate = rate;
    } catch (error) {
        logDebug("[SB SpeedUp] error: " + String(error));
    }
}

/** :  ratechange (). */
export function isRecentProgrammaticRateChange(): boolean {
    // 100ms :  ratechange , 
    return performance.now() - lastEventAt.programmaticRate < 100;
}

export function isManuallyCancelled(segment: SponsorTime): boolean {
    if (!segment?.UUID) return false;
    const entry = manuallyCancelledMap.get(segment.UUID);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
        manuallyCancelledMap.delete(segment.UUID);
        return false;
    }
    const current = getVideo()?.currentTime ?? -1;
    // ( 0.3s / 0.5s )
    const [start, end] = entry.range;
    if (current >= start - 0.3 && current < end + 0.5) return true;
    manuallyCancelledMap.delete(segment.UUID);
    return false;
}

export function clearManuallyCancelled(segment: SponsorTime): void {
    if (!segment?.UUID) return;
    manuallyCancelledMap.delete(segment.UUID);
}

function clampSpeedUpRate(rate: number): number {
    return Math.min(16, Math.max(1.1, rate));
}

function parseSpeedUpRate(): number {
    const raw = Config.config.speedUpPlaybackRate;
    const rate = typeof raw === "string" ? parseFloat(raw) : raw;
    if (isNaN(rate) || !isFinite(rate)) return 2;
    return clampSpeedUpRate(rate);
}

/**
 * : ( 2x,  2x → 4x, 
 * ""), .
 *  0.05 , .
 */
function computeSpeedUpRate(configuredRate: number, currentRate: number): number {
    if (Math.abs(currentRate - configuredRate) <= 0.05) {
        return clampSpeedUpRate(currentRate + configuredRate);
    }
    return clampSpeedUpRate(Math.max(configuredRate, currentRate));
}

export function isSpeedUpActive(): boolean {
    return session !== null;
}

/**
 * ().
 * , , 
 *  delayTime .
 */
export function getSpeedUpOriginalRate(): number {
    if (isRuleEngineEnabled()) return getRuleRuntime().originalRate();
    return session ? session.originalRate : 1;
}

export function getActiveSpeedUpInfo(): { segments: SponsorTime[]; start: number; end: number; rate: number } | null {
    if (isRuleEngineEnabled()) return getRuleRuntime().speedInfo();
    if (!session) return null;
    return { segments: [...session.segments], start: session.start, end: session.end, rate: session.rate };
}

/** Read-only deadline for the notice, including a video-paused speed-up session. */
export function getSpeedUpNoticeEnd(segments: SponsorTime[]): number | undefined {
    if (isRuleEngineEnabled()) return getRuleRuntime().deadline(segments);
    const context = session ?? pausedSession;
    return context && context.segments.some(member => segments.some(segment => segment.UUID === member.UUID))
        ? Math.max(...segments.map(segment => segment.segment[1])) : undefined;
}

/** " epsilon": startSpeedUp , skipToTime . */
export function isNearSpeedUpEnd(currentTime: number, endTime: number): boolean {
    return currentTime >= endTime - COMPLETION_EPSILON;
}

/** ( 3ms ,  seek ). */
function isInsideSegment(segment: SponsorTime, time: number): boolean {
    return segment.segment[0] - skipBuffer <= time && time < segment.segment[1];
}

export function shouldUseSpeedUp(segment: SponsorTime, ignoreManualCancel = false): boolean {
    if (!segment) return false;
    if (Config.config.disableSkipping) return false;
    if (!Config.config.enableSpeedUp) return false;
    if (contentState.channelWhitelisted) return false;
    if (segment.actionType !== ActionType.Skip) return false;
    if (segment.source === 3) { // SponsorSourceType.Danmaku
        if (!Config.config.enableAutoSkipDanmakuSkip) return false;
    }
    // If user manually cancelled this UUID, don't speed up again while still inside segment
    // (ignoreManualCancel " seek ": )
    if (!ignoreManualCancel && isManuallyCancelled(segment)) {
        return false;
    }
    // Don't speed up very short segments (<0.5s) - not worth it, fallback to skip
    const duration = segment.segment[1] - segment.segment[0];
    if (duration < 0.5) return false;
    return true;
}

/** : ,  video (). */
function releaseSession(active: SpeedUpSession): void {
    if (active.checkInterval) clearInterval(active.checkInterval);
    if (active.completionTimeout) clearTimeout(active.completionTimeout);
    if (active.timeUpdateHandler) {
        active.video.removeEventListener("timeupdate", active.timeUpdateHandler);
        active.video.removeEventListener("seeked", active.timeUpdateHandler);
    }
}

/**
 * : .
 * setTimeout ,  epsilon; 
 * /,  checkCompletion .
 * 100ms  1.6s+ , .
 */
function scheduleCompletionCheck(): void {
    const active = session;
    if (!active) return;
    if (active.completionTimeout) {
        clearTimeout(active.completionTimeout);
        active.completionTimeout = null;
    }
    const nextBoundary = Math.min(active.end - COMPLETION_EPSILON, ...active.segments
        .flatMap(segment => segment.segment)
        .filter(time => time > active.video.currentTime));
    const remainingVideoTime = nextBoundary - active.video.currentTime;
    //  8ms:  0ms , 
    const delay = Math.max(8, (remainingVideoTime * 1000) / active.rate);
    active.completionTimeout = setTimeout(() => {
        active.completionTimeout = null;
        void checkCompletion();
    }, delay);
}

function findNestedMuteSegments(start: number, end: number): SponsorTime[] {
    const all = [...contentState.sponsorTimes, ...contentState.sponsorTimesSubmitting];
    return all.filter(
        (s) =>
            s.actionType === ActionType.Mute &&
            (s.hidden === undefined || s.hidden === SponsorHideType.Visible) &&
            s.segment[0] < end &&
            s.segment[1] > start
    );
}

/**  Mute (20ms ). */
function isMuteSegmentAt(time: number): boolean {
    return findNestedMuteSegments(time, time + 0.02).length > 0;
}

function applySpeedUpMute(video: HTMLVideoElement): void {
    if (muteState.muted || video.muted) return;
    video.muted = true;
    muteState.muted = true;
}

function clearSpeedUpMute(video: HTMLVideoElement): void {
    if (!muteState.muted) return;
    video.muted = false;
    muteState.muted = false;
}

function isMuteWindowActive(at: number = performance.now()): boolean {
    return muteState.windows.some((w) => at >= w.entryAt && at < w.exitAt);
}

/** :  Mute , (). */
function restoreSpeedUpMute(video: HTMLVideoElement): void {
    if (muteState.muted && !isMuteSegmentAt(video.currentTime)) clearSpeedUpMute(video);
    muteState.muted = false;
}

function clearMuteTimers(): void {
    for (const timer of muteState.timers) clearTimeout(timer);
    muteState.timers = [];
    muteState.windows = [];
}

/**
 *  Mute /.
 * (100ms ≈ 1.6s @16x), 
 * ; 
 * checkCompletion /().
 */
function scheduleMuteTimers(): void {
    clearMuteTimers();
    const active = session;
    if (!active) return;
    const current = active.video.currentTime;
    const now = performance.now();
    const msUntil = (videoTime: number) => Math.max(0, ((videoTime - current) * 1000) / active.rate);
    muteState.windows = findNestedMuteSegments(current, active.end).map((m) => ({
        entryAt: now + msUntil(m.segment[0]),
        exitAt: now + msUntil(m.segment[1]),
    }));
    for (const w of muteState.windows) {
        muteState.timers.push(setTimeout(() => {
            if (session) applySpeedUpMute(session.video);
        }, Math.max(0, w.entryAt - performance.now())));
        muteState.timers.push(setTimeout(() => {
            if (session && !isMuteWindowActive()) clearSpeedUpMute(session.video);
        }, Math.max(0, w.exitAt - performance.now())));
    }
}

/** Playback may merge ranges, but each segment owns its card and completion countdown. */
function updateSegmentNotices(active: SpeedUpSession, completed = false): void {
    if (!active.showNotices) return;
    for (const segment of active.segments) {
        if (!completed && active.video.currentTime < segment.segment[0]) continue;
        const done = completed || active.video.currentTime >= segment.segment[1];
        if (active.noticeStates.get(segment.UUID) === done) continue;
        active.noticeStates.set(segment.UUID, done);
        safeCommand(() => getContentApp().bus.emit(CONTENT_EVENTS.SKIP_NOTICE_REQUESTED, {
            noticeKind: "skip", skippingSegments: [segment], autoSkip: done,
            startReskip: false, updateOnly: done,
        }, { source: "speedUpManager.segmentNotice" }), "segment notice");
    }
}

async function checkCompletion(): Promise<void> {
    const active = session;
    if (!active) return;
    const { video } = active;
    const current = video.currentTime;

    //  Mute: , ; 
    if (isMuteSegmentAt(current)) {
        applySpeedUpMute(video);
    } else if (!isMuteWindowActive()) {
        clearSpeedUpMute(video);
    }

    updateSegmentNotices(active, current >= active.end - COMPLETION_EPSILON);

    // Completed: reached or passed end
    if (current >= active.end - COMPLETION_EPSILON) {
        logDebug(`[SB SpeedUp] completed segment ${active.start} -> ${active.end} at ${current}`);
        const completedSegments = [...active.segments];
        const completedRate = active.rate;
        const completedEnd = active.end;

        deactivate(true);

        safeCommand(() => getContentApp().commands.execute("skip/recordSkipped", {
            segments: completedSegments,
            rate: completedRate,
        }), "recordSkipped");

        // Emit completion events for UI (reuse skip executed semantics but as speedUp)
        safeCommand(() => getContentApp().bus.emit(CONTENT_EVENTS.SKIP_EXECUTED, {
            skipTime: [completedSegments[0].segment[0], completedEnd] as [number, number],
            skippingSegments: completedSegments,
            autoSkip: true,
            openNotice: false,
        }, { source: "speedUpManager.checkCompletion" }), "emit SKIP_EXECUTED");

        // :  notice .
        // ,  notice.
        safeCommand(() => getContentApp().commands.execute("skip/markRangeExecuted", {
            start: completedSegments[0].segment[0],
            end: completedEnd,
        }), "markRangeExecuted");

        //  completedEnd :  currentTime 
        // completedEnd , .
        safeCommand(() => getContentApp().commands.execute("skip/startSchedule", { currentTime: completedEnd }), "startSchedule");
        return;
    }

    //  0.3s ,  1s , : .
    // ( timeupdate ).
    const leftSegment = current < active.start - 0.3
        || current > active.end + 1
        || (video.loop && current < 0.2 && active.start > 1);
    if (leftSegment) {
        logDebug(`[SB SpeedUp] cancel - current ${current} outside ${active.start} -> ${active.end}`);
        await cancelSpeedUp(true, true);
        return;
    }

    //  seek/stall , 
    if (session === active && active.completionTimeout === null) {
        scheduleCompletionCheck();
    }
}

/**
 * : , , , , .
 * @param restoreRate ( false)
 * @param manualSegments 
 */
function deactivate(restoreRate: boolean, manualSegments?: SponsorTime[]): void {
    const finished = session;
    //  session :  ratechange ""
    session = null;
    clearMuteTimers();
    if (finished) releaseSession(finished);
    if (finished && restoreRate) {
        // ,  getVideo()
        setProgrammaticRate(finished.video, finished.originalRate);
        restoreSpeedUpMute(finished.video);
    } else {
        muteState.muted = false;
    }
    if (manualSegments?.length) scheduleManualCancelCooldown(manualSegments);
    notifySpeedUpStateChange();
}
/** (/) UI(notice ). */
function notifySpeedUpStateChange(): void {
    safeCommand(() => getContentApp().bus.emit(CONTENT_EVENTS.SPEEDUP_STATE_CHANGED, {
        active: session !== null,
        pausedContext: pausedSession !== null,
    }, { source: "speedUpManager" }), "emit SPEEDUP_STATE_CHANGED");
}

export async function startSpeedUp(skippingSegments: SponsorTime[], skipTime: number[], forcedOriginalRate?: number, showNotices = true): Promise<boolean> {
    if (isRuleEngineEnabled()) {
        skippingSegments.forEach(segment => getRuleRuntime().action({ kind: "resume-speed", id: segment.UUID }));
        return !!getRuleRuntime().speedInfo();
    }
    if (!skippingSegments?.length || !skipTime?.length) return false;
    const primary = skippingSegments[0];
    if (!shouldUseSpeedUp(primary)) return false;

    const video = getVideo();
    if (!video) return false;

    const configuredRate = parseSpeedUpRate();
    //  video.playbackRate , , 
    const currentRate = typeof forcedOriginalRate === "number" && isFinite(forcedOriginalRate) && forcedOriginalRate > 0
        ? forcedOriginalRate
        : session?.originalRate ?? video.playbackRate;
    const rate = computeSpeedUpRate(configuredRate, currentRate);

    // If already active for same primary UUID, just update end if needed
    if (session && session.segments[0]?.UUID === primary.UUID) {
        // Update end if merged duration extended
        if (skipTime[1] > session.end) {
            session.end = skipTime[1];
            session.segments = skippingSegments;
            scheduleCompletionCheck();
            scheduleMuteTimers();
        }
        return true;
    }

    // If active for different segment, cancel previous first (await restore)
    if (session) {
        await cancelSpeedUp(true, false, false);
    }

    //  epsilon (isNearSpeedUpEnd), 
    if (isNearSpeedUpEnd(video.currentTime, skipTime[1])) {
        logDebug(`[SB SpeedUp] abort start - already past end ${video.currentTime} >= ${skipTime[1]}`);
        return false;
    }

    // (currentRate )
    session = {
        video,
        segments: skippingSegments,
        start: skipTime[0],
        end: skipTime[1],
        rate,
        originalRate: currentRate,
        checkInterval: null,
        completionTimeout: null,
        timeUpdateHandler: null,
        noticeStates: new Map(),
        showNotices,
    };
    const active = session;

    logDebug(`[SB SpeedUp] start ${active.start} -> ${active.end} rate=${rate} original=${currentRate}`);

    //  video ,  timeupdate 
    setProgrammaticRate(video, rate);
    //  Mute 
    if (isMuteSegmentAt(video.currentTime)) applySpeedUpMute(video);

    // 100ms  + timeupdate/seeked (, )
    active.checkInterval = setInterval(() => void checkCompletion(), 100);
    active.timeUpdateHandler = () => void checkCompletion();
    video.addEventListener("timeupdate", active.timeUpdateHandler);
    video.addEventListener("seeked", active.timeUpdateHandler);
    scheduleMuteTimers();
    scheduleCompletionCheck();
    notifySpeedUpStateChange();

    void checkCompletion();

    return true;
}

export async function cancelSpeedUp(restoreRate = true, isManual = false, reschedule = true): Promise<void> {
    if (isRuleEngineEnabled()) {
        getRuleRuntime().speedInfo()?.segments.forEach(segment => getRuleRuntime().action({ kind: "pause-speed", id: segment.UUID }));
        return;
    }
    if (!session) return;
    const cancelledSegments = [...session.segments];
    logDebug(`[SB SpeedUp] cancel restore=${restoreRate} manual=${isManual}`);
    deactivate(restoreRate, isManual ? cancelledSegments : undefined);
    // / reschedule=false , 
    if (reschedule) {
        if (isManual) {
            setTimeout(() => safeCommand(() => getContentApp().commands.execute("skip/startSchedule", {
                includeIntersectingSegments: false,
                currentTime: getVideo()?.currentTime,
                includeNonIntersectingSegments: true,
            }), "manual reschedule"), 200);
        } else {
            setTimeout(() => safeCommand(() => getContentApp().commands.execute("skip/startSchedule", {}), "reschedule"), 150);
        }
    }
}

export function resetSpeedUpState(): void {
    deactivate(session !== null);
    pausedSession = null;
    manuallyCancelledMap.clear();
    lastEventAt.resumeAttempt = -Infinity;
}

/**  skipScheduler  seek ( seek ). */
export function tryResumeSpeedUpAt(time: number): boolean {
    const video = getVideo();
    if (!video || video.paused) return false;
    const candidates = [...contentState.sponsorTimes, ...contentState.sponsorTimesSubmitting];
    const seg = candidates.find((s) => s.actionType === ActionType.Skip && isInsideSegment(s, time));
    if (!seg) return false;
    // ,  manual-cancel 
    if (!shouldUseSpeedUp(seg, true)) return false;
    clearManuallyCancelled(seg);
    void startSpeedUp([seg], [seg.segment[0], seg.segment[1]]);
    return session !== null;
}

export function registerSpeedUpManager(): void {
    const app = getContentApp();

    // Seeking during speedUp: seek (), 
    // . manual-cancel .
    app.bus.on(CONTENT_EVENTS.PLAYER_SEEKING, ({ video }) => {
        if (isRuleEngineEnabled()) return;
        const active = session;
        if (!active) return;
        const t = video.currentTime;
        if (active.segments.some((s) => isInsideSegment(s, t))) {
            logDebug(`[SB SpeedUp] seek inside segment, keep rate at ${t}`);
            scheduleCompletionCheck();
            scheduleMuteTimers();
            return;
        }
        void cancelSpeedUp(true, true);
    });

    app.bus.on(CONTENT_EVENTS.PLAYER_PAUSE, () => {
        if (isRuleEngineEnabled()) return;
        const active = session;
        if (!active) return;
        // ; PLAY ().
        // :  150ms , .
        const { segments, start, end, originalRate } = active;
        pausedSession = { segments: [...segments], start, end, originalRate };
        notifySpeedUpStateChange();
        void cancelSpeedUp(true, false, false);
    });

    const resumeAfterPause = ({ video }: { video: HTMLVideoElement }) => {
        if (isRuleEngineEnabled()) return;
        const saved = pausedSession;
        if (session || !saved) return;
        // PLAY  PLAYING , 200ms , 
        if (performance.now() - lastEventAt.resumeAttempt < 200) return;
        lastEventAt.resumeAttempt = performance.now();
        pausedSession = null;
        const t = video.currentTime;
        //  end(): 
        const stillInside = saved.segments.some((s) => s.segment[0] - skipBuffer <= t && t < saved.end);
        if (!stillInside || video.paused) return;
        const primary = saved.segments[0];
        if (!shouldUseSpeedUp(primary)) return;
        clearManuallyCancelled(primary);
        void startSpeedUp(saved.segments, [saved.start, saved.end], saved.originalRate);
    };
    app.bus.on(CONTENT_EVENTS.PLAYER_PLAY, resumeAfterPause);
    app.bus.on(CONTENT_EVENTS.PLAYER_PLAYING, resumeAfterPause);

    app.bus.on(CONTENT_EVENTS.PLAYER_RATE_CHANGED, ({ playbackRate }) => {
        if (isRuleEngineEnabled()) return;
        const active = session;
        if (!active) return;
        // If rate changed externally and not equal to our target, user manually changed rate
        //  0.12 (B  0.25, )
        if (Math.abs(playbackRate - active.rate) > 0.12) {
            logDebug(`[SB SpeedUp] external rate change ${playbackRate} != ${active.rate} -> cancel without restore`);
            // User changed rate manually; cancel but don't restore (keep user's choice).
            // ;  video.playbackRate()
            deactivate(false, [...active.segments]);
        }
    });

    app.bus.on(CONTENT_EVENTS.VIDEO_RESET_REQUESTED, () => {
        if (isRuleEngineEnabled()) return;
        resetSpeedUpState();
    });

    app.bus.on(CONTENT_EVENTS.VIDEO_ELEMENT_CHANGED, () => {
        if (isRuleEngineEnabled()) return;
        resetSpeedUpState();
    });

    app.bus.on(CONTENT_EVENTS.CONFIG_CHANGED, ({ changes }) => {
        if (isRuleEngineEnabled()) return;
        const c = changes as unknown as Record<string, unknown>;
        const active = session;
        if (!active) return;
        if (c["enableSpeedUp"] !== undefined && !Config.config.enableSpeedUp) return void cancelSpeedUp(true, false);
        if (c["disableSkipping"] !== undefined && Config.config.disableSkipping) return void cancelSpeedUp(true, false);
        if (c["speedUpPlaybackRate"] === undefined) return;
        const newRate = computeSpeedUpRate(parseSpeedUpRate(), active.originalRate);
        if (Math.abs(newRate - active.rate) <= 0.05) return;
        active.rate = newRate;
        setProgrammaticRate(active.video, newRate);
        scheduleCompletionCheck();
        scheduleMuteTimers();
    });

    app.bus.on(CONTENT_EVENTS.CHANNEL_WHITELIST_CHANGED, ({ whitelisted }) => {
        if (isRuleEngineEnabled()) return;
        if (whitelisted && session) {
            void cancelSpeedUp(true, false);
        }
    });
}

/**  UUID ;  isManuallyCancelled , . */
function scheduleManualCancelCooldown(segments: SponsorTime[]): void {
    for (const seg of segments) {
        manuallyCancelledMap.set(seg.UUID, {
            range: [...seg.segment] as [number, number],
            // 5s : , 
            expiresAt: Date.now() + 5000,
        });
    }
}
