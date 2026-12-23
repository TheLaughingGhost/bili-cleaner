import * as React from "react";
import CompileConfig from "../../../config.json";
import Config from "../../config";
import { resolveCategoryBarColor } from "../../config/categoryColors";
import { keybindToString } from "../../config/config";
import { getContentApp } from "../../content/app";
import { CONTENT_EVENTS } from "../../content/app/events";
import { getRuleRuntime, isRuleEngineEnabled } from "../../content/skipRules/bridge";
import type { RuleCard } from "../../content/skipRules/types";
import {
    cancelSpeedUp,
    clearManuallyCancelled,
    getActiveSpeedUpInfo,
    getSpeedUpNoticeEnd,
    startSpeedUp,
} from "../../content/speedUpManager";
import { ContentContainer } from "../../ContentContainerTypes";
import { NoticeClock, secondsUntilSegment } from "../../notices/NoticeClock";
import { SegmentPlaybackState, initialPlayback, noticePresentation } from "../../notices/SkipNoticeModel";
import { upcomingSkipDecision } from "../../notices/UpcomingSkipDecision";
import { getPlayerSurface } from "../../player/PlayerSurface";
import { expandStackCard, registerStackCard, setStackCardExpanded } from "../../render/SkipNoticeStack";
import { ActionType, Category, SponsorSourceType, SponsorTime } from "../../types";
import Utils from "../../utils";
import { getAdvanceSkipText, getSkippingText, isCategory, isSegmentUUID } from "../../utils/categoryUtils";
import { getFormattedTime } from "../../utils/formating";
import { translate as t } from "../../utils/i18n";
import { downvoteButtonColor, noticeSegmentsIntersect, SkipNoticeAction } from "../../utils/noticeUtils";
import { generateUserID } from "../../utils/setup";
import { getCid, getVideo, getVideoID } from "../../utils/video";

const utils = new Utils();

export interface SkipNoticeVoteTarget {
    addVoteButtonInfo: (message: string) => void;
    resetVoteButtonInfo: () => void;
    setNoticeInfoMessage: (...messages: string[]) => void;
    afterVote: (segment: SponsorTime, type: number, category?: Category) => void;
}

export interface SkipNoticeProps {
    ruleCard?: RuleCard;
    noticeClock?: NoticeClock;
    segments: SponsorTime[];
    autoSkip: boolean;
    startReskip?: boolean;
    advanceSkipNotice?: boolean;
    contentContainer: ContentContainer;
    closeListener: () => void;
    onInteractionChange: () => void;
    showKeybindHint?: boolean;
    id: string;
    revision: number;
    unskipTime?: number;
}

export interface SkipNoticeState {
    compact: boolean;
    seconds: number;
    timerMode: "running" | "paused" | "stopped";
    messages: string[];
    messageOnClick: ((event: React.MouseEvent) => unknown) | null;
    maxCountdownTime: () => number;
    playback: SegmentPlaybackState[];
    showSkipButton: boolean[];
    editing: boolean;
    choosingCategory: boolean;
    thanksForVotingText: string | null;
    actionState: SkipNoticeAction;
    voted: SkipNoticeAction[];
    copied: SkipNoticeAction[];
    speedUpPaused: boolean;
}

function getValidCategoriesForSkip(): Category[] {
    const categories: Category[] = [];
    for (const rawCat of CompileConfig.categoryList) {
        const support = CompileConfig.categorySupport[rawCat];
        if (isCategory(rawCat) && Array.isArray(support) && support.includes(ActionType.Skip)) {
            categories.push(rawCat);
        }
    }
    return categories;
}

class SkipToastComponent extends React.Component<SkipNoticeProps, SkipNoticeState> implements SkipNoticeVoteTarget {
    private parentRef = React.createRef<HTMLDivElement>();
    private categoryOptionRef = React.createRef<HTMLSelectElement>();
    private localClock: NoticeClock;
    private interval?: ReturnType<typeof setInterval>;
    private unregisterStack?: () => void;
    private playerResizeObserver?: ResizeObserver;
    private video?: HTMLVideoElement | null;
    private stackPaused = false;
    private manuallyStopped = false;
    private closing = false;
    private configListener: ((changes: Record<string, unknown>) => void) | null = null;
    private readonly mediaEvents = ["timeupdate", "seeking", "seeked", "ratechange", "pause", "playing", "waiting"];

    private readonly idSuffix: string;
    private readonly selectedColor: string;
    private readonly unselectedColor: string;
    private readonly lockedColor: string;

    constructor(props: SkipNoticeProps) {
        super(props);
        this.idSuffix = props.id;
        this.selectedColor = Config.config.colorPalette.red;
        this.unselectedColor = Config.config.colorPalette.white;
        this.lockedColor = Config.config.colorPalette.locked;

        const isMuteSegment = this.segments[0].actionType === ActionType.Mute;
        const maxCountdownTime =
            isMuteSegment || !props.autoSkip
                ? this.getFullDurationCountdown(0)
                : () => Config.config.skipNoticeDuration;

        this.localClock = new NoticeClock(maxCountdownTime() * 1000);
        const playback = initialPlayback(props.autoSkip, props.startReskip, this.segments[0].actionType);

        this.state = {
            compact: false,
            seconds: Math.ceil(maxCountdownTime()),
            timerMode: "running",
            messages: [],
            messageOnClick: null,
            maxCountdownTime,
            playback,
            showSkipButton: [true, true],
            editing: false,
            choosingCategory: false,
            thanksForVotingText: null,
            actionState: SkipNoticeAction.None,
            voted: new Array(this.props.segments.length).fill(SkipNoticeAction.None),
            copied: new Array(this.props.segments.length).fill(SkipNoticeAction.None),
            speedUpPaused: props.ruleCard?.phase === "speed-paused",
        };
    }

    private get clock(): NoticeClock {
        return this.props.noticeClock ?? this.localClock;
    }

    get segments(): SponsorTime[] {
        return this.props.segments;
    }

    get contentContainer(): ContentContainer {
        return this.props.contentContainer;
    }

    private get upcomingStart(): number | undefined {
        return this.props.advanceSkipNotice ? this.segments[0].segment[0] : undefined;
    }

    private get playbackEnd(): number | undefined {
        if (this.props.ruleCard) {
            return this.props.ruleCard.clock.kind === "media" ? this.props.ruleCard.clock.deadline : undefined;
        }
        return this.props.autoSkip ? undefined : getSpeedUpNoticeEnd(this.segments);
    }

    private readonly expirePending = (event: Event): void => {
        if (
            this.props.ruleCard ||
            this.props.autoSkip ||
            this.isSpeedUpForCurrentSegment() ||
            this.props.advanceSkipNotice ||
            this.state.playback[0] !== SegmentPlaybackState.Pending ||
            !this.video
        ) {
            return;
        }
        const currentTime = this.video.currentTime;
        const allExpired = this.segments.every(
            (segment) =>
                segment.actionType === ActionType.Skip &&
                ((event.type === "seeking" && currentTime < segment.segment[0]) || currentTime >= segment.segment[1])
        );
        if (allExpired) {
            this.closeListener();
        }
    };

    private readonly tick = (): void => {
        if (this.closing) {
            return;
        }
        const video = getVideo();
        if (video !== this.video) {
            if (this.video) {
                this.video.removeEventListener("timeupdate", this.expirePending);
                this.video.removeEventListener("seeking", this.expirePending);
                for (const eventName of this.mediaEvents) {
                    this.video.removeEventListener(eventName, this.tick);
                }
            }
            this.video = video;
            if (this.video) {
                this.video.addEventListener("timeupdate", this.expirePending);
                this.video.addEventListener("seeking", this.expirePending);
                for (const eventName of this.mediaEvents) {
                    this.video.addEventListener(eventName, this.tick);
                }
            }
        }

        const upcoming = this.upcomingStart !== undefined;
        const deadline = this.upcomingStart ?? this.playbackEnd;
        const remaining = deadline !== undefined ? 0 : this.clock.read(this.state.maxCountdownTime() * 1000);
        if (deadline === undefined && remaining <= 0) {
            this.closeCard();
            return;
        }
        const seconds =
            deadline !== undefined
                ? secondsUntilSegment(this.video ?? undefined, deadline)
                : Math.ceil(remaining / 1000);
        const timerMode: "running" | "paused" | "stopped" = upcoming
            ? "running"
            : this.manuallyStopped
              ? "stopped"
              : this.stackPaused ||
                  this.state.speedUpPaused ||
                  (this.playbackEnd !== undefined && Boolean(this.video?.paused))
                ? "paused"
                : "running";

        if (seconds !== this.state.seconds || timerMode !== this.state.timerMode) {
            this.setState({ seconds, timerMode });
        }
    };

    private syncClockPause(): void {
        this.clock.setPaused(
            this.stackPaused ||
                this.manuallyStopped ||
                this.state.speedUpPaused ||
                this.playbackEnd !== undefined
        );
    }

    public resetCountdown(): void {
        this.manuallyStopped = false;
        if (!this.props.noticeClock) {
            this.clock.reset(this.state.maxCountdownTime() * 1000);
        }
        this.syncClockPause();
        this.tick();
    }

    private toggleManualPause(): void {
        this.manuallyStopped = !this.manuallyStopped;
        this.syncClockPause();
        this.tick();
    }

    private closeCard(): void {
        if (this.closing) {
            return;
        }
        this.closing = true;
        if (this.interval) {
            clearInterval(this.interval);
        }
        this.clock.setPaused(false);
        this.closeListener();
    }

    private readonly handleStackMouseDown = (event: React.MouseEvent<HTMLDivElement>): void => {
        const target = event.target;
        if (event.button === 0 && target instanceof Element && target.closest("button")) {
            event.preventDefault();
        }
    };

    public componentDidMount(): void {
        this.configListener = (changes) => {
            if ("noticeVisibilityMode" in changes) {
                this.forceUpdate();
                if (this.parentRef.current) {
                    setStackCardExpanded(this.parentRef.current, !this.isSmallNotice());
                }
            }
            if ("barTypes" in changes) {
                this.forceUpdate();
            }
        };
        Config.configSyncListeners.push(this.configListener);

        if (this.parentRef.current) {
            this.unregisterStack = registerStackCard({
                element: this.parentRef.current,
                expanded: !this.isSmallNotice(),
                animateArrival: true,
                setPaused: (paused) => {
                    this.stackPaused = paused;
                    this.syncClockPause();
                    this.tick();
                },
                close: () => this.closeCard(),
            });

            const player = this.parentRef.current.closest(".bpx-player-video-area");
            if (player instanceof HTMLElement) {
                const updateLayout = () => {
                    const { width, height } = player.getBoundingClientRect();
                    if (width <= 0 || height <= 0) {
                        return;
                    }
                    const { compact } = getPlayerSurface(player).noticeLayout(player);
                    if (compact !== this.state.compact) {
                        this.setState({ compact });
                    }
                };
                updateLayout();
                this.playerResizeObserver = new ResizeObserver(updateLayout);
                this.playerResizeObserver.observe(player);
            }
        }

        getContentApp().bus.on(CONTENT_EVENTS.SPEEDUP_STATE_CHANGED, this.onSpeedUpStateChanged);
        this.interval = setInterval(this.tick, 100);
        this.tick();
    }

    public componentDidUpdate(previousProps: SkipNoticeProps, previousState: SkipNoticeState): void {
        if (previousProps.revision !== this.props.revision) {
            const mute = this.segments[0].actionType === ActionType.Mute;
            this.setState(
                {
                    playback: initialPlayback(this.props.autoSkip, this.props.startReskip, this.segments[0].actionType),
                    speedUpPaused: this.props.ruleCard?.phase === "speed-paused",
                    showSkipButton: [true, true],
                    maxCountdownTime:
                        mute || !this.props.autoSkip
                            ? this.getFullDurationCountdown(0)
                            : () => Config.config.skipNoticeDuration,
                    voted: this.segments.map(
                        (segment) =>
                            previousState.voted[previousProps.segments.findIndex((old) => old.UUID === segment.UUID)] ??
                            SkipNoticeAction.None
                    ),
                    copied: this.segments.map(
                        (segment) =>
                            previousState.copied[previousProps.segments.findIndex((old) => old.UUID === segment.UUID)] ??
                            SkipNoticeAction.None
                    ),
                },
                () => this.resetCountdown()
            );
        }

        if (
            previousProps.noticeClock !== this.props.noticeClock ||
            previousState.speedUpPaused !== this.state.speedUpPaused ||
            previousProps.ruleCard !== this.props.ruleCard ||
            previousProps.autoSkip !== this.props.autoSkip
        ) {
            this.syncClockPause();
            this.tick();
        }

        if (previousProps.advanceSkipNotice !== this.props.advanceSkipNotice) {
            this.resetCountdown();
        }

        if (
            this.parentRef.current &&
            (previousState.playback !== this.state.playback ||
                previousProps.advanceSkipNotice !== this.props.advanceSkipNotice)
        ) {
            setStackCardExpanded(this.parentRef.current, !this.isSmallNotice());
        }

        if (
            this.parentRef.current &&
            ((this.state.editing && !previousState.editing) ||
                (this.state.actionState !== SkipNoticeAction.None &&
                    this.state.actionState !== previousState.actionState) ||
                this.state.messages !== previousState.messages ||
                this.state.thanksForVotingText !== previousState.thanksForVotingText)
        ) {
            expandStackCard(this.parentRef.current);
        }
    }

    public componentWillUnmount(): void {
        this.closing = true;
        if (this.interval) {
            clearInterval(this.interval);
        }
        this.playerResizeObserver?.disconnect();
        if (this.video) {
            this.video.removeEventListener("timeupdate", this.expirePending);
            this.video.removeEventListener("seeking", this.expirePending);
            for (const eventName of this.mediaEvents) {
                this.video.removeEventListener(eventName, this.tick);
            }
        }
        this.unregisterStack?.();
        this.clearConfigListener();
        getContentApp().bus.off(CONTENT_EVENTS.SPEEDUP_STATE_CHANGED, this.onSpeedUpStateChanged);
    }

    private readonly onSpeedUpStateChanged = (): void => {
        if (this.props.ruleCard) {
            return;
        }
        if (this.state.speedUpPaused && !this.isSpeedUpForCurrentSegment() && !getActiveSpeedUpInfo()) {
            this.setState({ speedUpPaused: false });
            return;
        }
        this.forceUpdate();
    };

    private hasSkipped(): boolean {
        return !this.props.advanceSkipNotice && this.state.playback[0] === SegmentPlaybackState.Skipped;
    }

    private isSmallNotice(): boolean {
        return noticePresentation(
            Config.config.noticeVisibilityMode,
            Boolean(this.props.advanceSkipNotice),
            this.state.playback[0]
        ).small;
    }

    private isFadedNotice(): boolean {
        return noticePresentation(
            Config.config.noticeVisibilityMode,
            Boolean(this.props.advanceSkipNotice),
            this.state.playback[0]
        ).faded;
    }

    private isSpeedUpForCurrentSegment(): boolean {
        if (this.props.ruleCard) {
            return this.props.ruleCard.phase === "speeding";
        }
        const activeInfo = getActiveSpeedUpInfo();
        return !this.props.autoSkip && Boolean(activeInfo) && noticeSegmentsIntersect(activeInfo.segments, this.segments);
    }

    private pauseSpeedUp(): void {
        if (isRuleEngineEnabled()) {
            getRuleRuntime().action({ kind: "pause-speed", id: this.segments[0].UUID });
            return;
        }
        void cancelSpeedUp(true, true);
        this.setState({ speedUpPaused: true });
    }

    private async resumeSpeedUp(): Promise<void> {
        if (isRuleEngineEnabled()) {
            getRuleRuntime().action({ kind: "resume-speed", id: this.segments[0].UUID });
            return;
        }
        for (const seg of this.segments) {
            clearManuallyCancelled(seg);
        }
        const skipTime: [number, number] = [
            this.segments[0].segment[0],
            this.segments[this.segments.length - 1].segment[1],
        ];
        const resumed = await startSpeedUp(this.segments, skipTime);
        if (!resumed) {
            return;
        }
        this.setState({ speedUpPaused: false });
    }

    public prepAction(action: SkipNoticeAction): void {
        if (this.segments.length === 1) {
            this.performAction(0, action);
            return;
        }

        if (this.parentRef.current) {
            expandStackCard(this.parentRef.current);
        }
        this.resetCountdown();

        switch (action ?? this.state.actionState) {
            case SkipNoticeAction.None:
                this.resetStateToStart();
                break;
            case SkipNoticeAction.Upvote:
                this.resetStateToStart(SkipNoticeAction.Upvote);
                break;
            case SkipNoticeAction.Downvote:
                this.resetStateToStart(SkipNoticeAction.Downvote);
                break;
            case SkipNoticeAction.CategoryVote:
                this.resetStateToStart(SkipNoticeAction.CategoryVote, true, true);
                break;
            case SkipNoticeAction.CopyDownvote:
                this.resetStateToStart(SkipNoticeAction.CopyDownvote, true);
                break;
            case SkipNoticeAction.Unskip0:
                this.resetStateToStart(SkipNoticeAction.Unskip0);
                break;
            case SkipNoticeAction.Unskip1:
                this.resetStateToStart(SkipNoticeAction.Unskip1);
                break;
            default:
                this.resetStateToStart();
                break;
        }
    }

    private performAction(index: number, action?: SkipNoticeAction): void {
        switch (action ?? this.state.actionState) {
            case SkipNoticeAction.None:
                this.noAction(index);
                break;
            case SkipNoticeAction.Upvote:
                this.upvote(index);
                break;
            case SkipNoticeAction.Downvote:
                this.downvote(index);
                break;
            case SkipNoticeAction.CategoryVote:
                this.categoryVote(index);
                break;
            case SkipNoticeAction.CopyDownvote:
                this.copyDownvote(index);
                break;
            case SkipNoticeAction.Unskip0:
                this.unskipAction(0, index, false);
                break;
            case SkipNoticeAction.Unskip1:
                this.unskipAction(1, index, true);
                break;
            default:
                this.resetStateToStart();
                break;
        }
    }

    private noAction(index: number): void {
        const voted = [...this.state.voted];
        voted[index] = SkipNoticeAction.None;
        this.setState({ voted });
    }

    private upvote(index: number): void {
        if (this.segments.length === 1) {
            this.resetStateToStart();
        }
        this.contentContainer().vote(1, this.segments[index].UUID, undefined, this);
    }

    private downvote(index: number): void {
        if (this.segments.length === 1) {
            this.resetStateToStart();
        }
        this.contentContainer().vote(0, this.segments[index].UUID, undefined, this);
    }

    private categoryVote(index: number): void {
        const chosen = this.categoryOptionRef.current?.value;
        if (!chosen) {
            return;
        }
        const matched = getValidCategoriesForSkip().find((cat) => cat === chosen);
        if (!matched) {
            return;
        }
        this.contentContainer().vote(undefined, this.segments[index].UUID, matched, this);
    }

    private copyDownvote(index: number): void {
        const source = this.segments[index];
        const newUuid = generateUserID();
        if (!isSegmentUUID(newUuid)) {
            return;
        }
        const draft: SponsorTime = {
            cid: getCid(),
            segment: [source.segment[0], source.segment[1]],
            UUID: newUuid,
            category: source.category,
            actionType: source.actionType,
            source: SponsorSourceType.Local,
        };

        this.props.contentContainer().addSubmittingSegment(draft);
        void getContentApp().commands.execute("segment/openSubmissionMenu", undefined);
        this.contentContainer().vote(0, source.UUID, undefined, this);

        const copied = [...this.state.copied];
        copied[index] = SkipNoticeAction.CopyDownvote;
        this.setState({ copied });
    }

    private unskipAction(buttonIndex: number, index: number, forceSeek: boolean): void {
        if (isRuleEngineEnabled()) {
            getRuleRuntime().toggleSkip(this.segments[index].UUID, forceSeek);
            return;
        }
        if (this.state.playback[buttonIndex] === SegmentPlaybackState.Skipped) {
            this.unskip(buttonIndex, index, forceSeek);
        } else {
            this.reskip(buttonIndex, index, forceSeek);
        }
    }

    private unskip(buttonIndex: number, index: number, forceSeek: boolean): void {
        const video = getVideo();
        if (this.props.advanceSkipNotice && video && video.currentTime < this.segments[0].segment[0]) {
            upcomingSkipDecision.set(
                `${getVideoID()}:${getCid()}`,
                this.segments.map((segment) => segment.UUID),
                false
            );
        } else {
            this.contentContainer().unskipSponsorTime(this.segments[index], this.props.unskipTime, forceSeek);
        }
        this.unskippedMode(buttonIndex, index, SegmentPlaybackState.Undone);
    }

    private reskip(buttonIndex: number, index: number, forceSeek: boolean): void {
        const video = getVideo();
        if (this.props.advanceSkipNotice && video && video.currentTime < this.segments[0].segment[0]) {
            upcomingSkipDecision.set(
                `${getVideoID()}:${getCid()}`,
                this.segments.map((segment) => segment.UUID),
                true
            );
        } else {
            this.contentContainer().reskipSponsorTime(this.segments[index], forceSeek);
        }

        const playback = [...this.state.playback];
        playback[buttonIndex] = SegmentPlaybackState.Skipped;

        this.setState(
            {
                playback,
                speedUpPaused: false,
                maxCountdownTime: () => Config.config.skipNoticeDuration,
            },
            () => this.resetCountdown()
        );
    }

    private unskippedMode(buttonIndex: number, index: number, playbackState: SegmentPlaybackState): void {
        const changeCountdown = this.segments[index].actionType !== ActionType.Poi;
        const maxCountdownTime = changeCountdown ? this.getFullDurationCountdown(index) : this.state.maxCountdownTime;
        const playback = [...this.state.playback];
        playback[buttonIndex] = playbackState;
        if (buttonIndex === 1) {
            playback[0] = SegmentPlaybackState.Undone;
        }
        this.setState(
            {
                playback,
                speedUpPaused: false,
                maxCountdownTime,
                showSkipButton: buttonIndex === 1 ? [true, true] : this.state.showSkipButton,
            },
            () => this.resetCountdown()
        );
    }

    private getFullDurationCountdown(index: number): () => number {
        return () => {
            const sponsorTime = this.segments[index];
            const video = getVideo();
            if (!video) {
                return Config.config.skipNoticeDuration;
            }
            const duration = Math.round((sponsorTime.segment[1] - video.currentTime) * (1 / video.playbackRate));
            return Math.max(duration, Config.config.skipNoticeDuration);
        };
    }

    public afterVote(segment: SponsorTime, type: number, category?: Category): void {
        const index = utils.getSponsorIndexFromUUID(this.segments, segment.UUID);
        const wikiLinkText = CompileConfig.wikiLinks[segment.category];
        const voted = [...this.state.voted];

        switch (type) {
            case 0:
                this.clearConfigListener();
                if (wikiLinkText) {
                    this.setState({
                        messages: [chrome.i18n.getMessage("OpenCategoryWikiPage")],
                        messageOnClick: () => window.open(wikiLinkText),
                    });
                }
                if (index >= 0) {
                    voted[index] = SkipNoticeAction.Downvote;
                }
                break;
            case 1:
                if (index >= 0) {
                    voted[index] = SkipNoticeAction.Upvote;
                }
                break;
            case 20:
                if (index >= 0) {
                    voted[index] = SkipNoticeAction.None;
                }
                break;
            default:
                break;
        }

        this.setState({ voted });
        this.addVoteButtonInfo(chrome.i18n.getMessage("voted"));

        if (segment && category && index >= 0) {
            this.segments[index].category = category;
        }
    }

    public setNoticeInfoMessage(...messages: string[]): void {
        this.setState({ messages, messageOnClick: null });
    }

    public addVoteButtonInfo(message: string): void {
        this.setState({ thanksForVotingText: message });
    }

    public resetVoteButtonInfo(): void {
        this.setState({ thanksForVotingText: null });
    }

    private closeListener(): void {
        this.clearConfigListener();
        this.props.closeListener();
    }

    private clearConfigListener(): void {
        if (this.configListener) {
            const idx = Config.configSyncListeners.indexOf(this.configListener);
            if (idx >= 0) {
                Config.configSyncListeners.splice(idx, 1);
            }
            this.configListener = null;
        }
    }

    public unmutedListener(time: number): void {
        if (
            this.state.showSkipButton[0] &&
            this.props.segments.length === 1 &&
            this.props.segments[0].actionType === ActionType.Mute &&
            time >= this.props.segments[0].segment[1]
        ) {
            this.setState({ showSkipButton: [false, true] }, this.props.onInteractionChange);
        }
    }

    private resetStateToStart(
        actionState: SkipNoticeAction = SkipNoticeAction.None,
        editing = false,
        choosingCategory = false
    ): void {
        this.setState({
            actionState,
            editing,
            choosingCategory,
            thanksForVotingText: null,
            messages: [],
            messageOnClick: null,
        });
    }

    private getSkipButtonText(buttonIndex: number, forceType?: ActionType): string {
        const actionType = forceType || this.segments[0].actionType;
        switch (this.state.playback[buttonIndex]) {
            case SegmentPlaybackState.Skipped:
                return actionType === ActionType.Mute
                    ? chrome.i18n.getMessage("unmute")
                    : chrome.i18n.getMessage("unskip");
            case SegmentPlaybackState.Undone:
                return actionType === ActionType.Mute
                    ? chrome.i18n.getMessage("mute")
                    : chrome.i18n.getMessage("reskip");
            case SegmentPlaybackState.Pending:
            default:
                return actionType === ActionType.Mute
                    ? chrome.i18n.getMessage("mute")
                    : chrome.i18n.getMessage("skip");
        }
    }

    private renderSkipButton(buttonIndex: number): React.ReactElement | null {
        if (
            !this.state.showSkipButton[buttonIndex] ||
            !(this.segments.length > 1 || this.segments[0].actionType !== ActionType.Poi || this.props.unskipTime)
        ) {
            return null;
        }
        const forceSeek = buttonIndex === 1 && this.segments[0].actionType === ActionType.Mute;
        const isActive =
            this.state.actionState === SkipNoticeAction.Unskip0 || this.state.actionState === SkipNoticeAction.Unskip1;
        const label =
            this.getSkipButtonText(buttonIndex, forceSeek ? ActionType.Skip : undefined) +
            (!this.state.compact && !forceSeek && this.props.showKeybindHint
                ? ` (${keybindToString(Config.config.skipKeybind)})`
                : "");

        return (
            <button
                type="button"
                id={`sponsorSkipUnskipButton${this.idSuffix}-${buttonIndex}`}
                className={"bc-skip-toast-pill" + (isActive ? " is-selected" : "")}
                onClick={() => this.prepAction(buttonIndex === 1 ? SkipNoticeAction.Unskip1 : SkipNoticeAction.Unskip0)}
            >
                {label}
            </button>
        );
    }

    private renderTimerContent(): React.ReactElement {
        if (this.state.timerMode === "paused") {
            return (
                <svg
                    id={`skipNoticeTimerPaused${this.idSuffix}`}
                    viewBox="0 0 16 16"
                    width="12"
                    height="12"
                    fill="currentColor"
                    aria-label={chrome.i18n.getMessage("paused")}
                >
                    <rect x="4" y="3" width="3" height="10" rx="1" />
                    <rect x="9" y="3" width="3" height="10" rx="1" />
                </svg>
            );
        }
        if (this.state.timerMode === "stopped") {
            return (
                <svg
                    id={`skipNoticeTimerStopped${this.idSuffix}`}
                    viewBox="0 0 16 16"
                    width="12"
                    height="12"
                    fill="currentColor"
                    aria-label={chrome.i18n.getMessage("manualPaused")}
                >
                    <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
                </svg>
            );
        }
        return (
            <span id={`skipNoticeTimerText${this.idSuffix}`}>
                {chrome.i18n
                    .getMessage("NoticeTimeAfterSkip")
                    .replace("{seconds}", this.state.seconds.toString())}
            </span>
        );
    }

    public render(): React.ReactElement {
        const accentColor = resolveCategoryBarColor(
            Config.config.barTypes,
            Config.syncDefaults.barTypes,
            this.segments[0]?.category
        );
        const noticeTitle = this.props.advanceSkipNotice
            ? getAdvanceSkipText(this.segments, this.state.playback[0] === SegmentPlaybackState.Skipped)
            : getSkippingText(this.segments, this.hasSkipped());

        const categories = getValidCategoriesForSkip();
        const showSpeedControl = this.isSpeedUpForCurrentSegment() || this.state.speedUpPaused;
        const downvoteColor = downvoteButtonColor(this.segments, this.state.actionState, SkipNoticeAction.Downvote);

        const cardStyle: React.CSSProperties & { "--bc-toast-accent": string } = {
            "--bc-toast-accent": accentColor,
        };

        return (
            <div
                ref={this.parentRef}
                id={`sponsorSkipNotice${this.idSuffix}`}
                style={cardStyle}
                onMouseDownCapture={this.handleStackMouseDown}
                onPointerEnter={this.props.onInteractionChange}
                onPointerLeave={this.props.onInteractionChange}
                onFocusCapture={this.props.onInteractionChange}
                onBlurCapture={() => queueMicrotask(this.props.onInteractionChange)}
                className={
                    "sponsorSkipObject sponsorSkipNoticeParent sponsorSkipStackCard bc-skip-toast" +
                    (this.state.compact ? " sponsorSkipNoticeCompact" : "") +
                    (this.upcomingStart !== undefined ? " sponsorSkipUpcomingNotice" : "")
                }
            >
                <div
                    className={
                        "sponsorSkipNoticeTableContainer bc-skip-toast-shell" +
                        (this.isFadedNotice() ? " sponsorSkipNoticeFaded" : "")
                    }
                >
                    <div className="sponsorSkipStackHeader bc-skip-toast-header">
                        <span className="bc-skip-toast-dot" aria-hidden="true" />
                        <span
                            id={`sponsorSkipMessage${this.idSuffix}`}
                            className="sponsorSkipMessage bc-skip-toast-title"
                            title={noticeTitle}
                        >
                            {noticeTitle}
                        </span>

                        <div className="bc-skip-toast-primary-actions">
                            {this.renderSkipButton(0)}
                            {showSpeedControl && (
                                <button
                                    type="button"
                                    id={`sponsorSkipPauseSpeedUpButton${this.idSuffix}`}
                                    className="bc-skip-toast-pill"
                                    onClick={() =>
                                        this.state.speedUpPaused ? void this.resumeSpeedUp() : this.pauseSpeedUp()
                                    }
                                >
                                    {chrome.i18n.getMessage(
                                        this.state.speedUpPaused ? "resumeSpeedUp" : "pauseSpeedUp"
                                    )}
                                </button>
                            )}
                        </div>

                        <button
                            type="button"
                            className="sponsorSkipStackCount bc-skip-toast-count"
                            hidden
                            data-bc-tip={chrome.i18n.getMessage("expandSkipNotices") || "Expand notices"}
                            aria-label={chrome.i18n.getMessage("expandSkipNotices") || "Expand notices"}
                        />

                        <button
                            type="button"
                            id={`sponsorSkipNoticeTimeLeft${this.idSuffix}`}
                            className="sponsorSkipNoticeTimeLeft bc-skip-toast-timer"
                            disabled={this.upcomingStart !== undefined}
                            data-bc-tip={
                                this.upcomingStart === undefined
                                    ? this.state.timerMode === "stopped"
                                        ? chrome.i18n.getMessage("bcSkipToastResumeTimer") || "Resume auto-close"
                                        : chrome.i18n.getMessage("bcSkipToastPauseTimer") || "Pause auto-close"
                                    : undefined
                            }
                            aria-label={
                                this.state.timerMode === "stopped"
                                    ? chrome.i18n.getMessage("bcSkipToastResumeTimer") || "Resume auto-close"
                                    : chrome.i18n.getMessage("bcSkipToastPauseTimer") || "Pause auto-close"
                            }
                            onClick={() => this.toggleManualPause()}
                        >
                            {this.renderTimerContent()}
                        </button>

                        <button
                            type="button"
                            className="sponsorSkipNoticeCloseButton bc-skip-toast-icon-btn"
                            data-bc-tip={chrome.i18n.getMessage("close") || "Close"}
                            data-bc-tip-align="right"
                            aria-label={chrome.i18n.getMessage("close") || "Close"}
                            onClick={() => {
                                if (isRuleEngineEnabled()) {
                                    getRuleRuntime().action({ kind: "dismiss", id: this.segments[0].UUID });
                                }
                                this.closeCard();
                            }}
                        >
                            <svg
                                viewBox="0 0 16 16"
                                width="12"
                                height="12"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                aria-hidden="true"
                            >
                                <path d="M4 4L12 12" />
                                <path d="M12 4L4 12" />
                            </svg>
                        </button>
                    </div>

                    <div className="sponsorSkipStackDetail">
                        <div className="sponsorSkipStackDetailInner bc-skip-toast-detail">
                            {this.state.messages.length > 0 && (
                                <div className="bc-skip-toast-messages">
                                    {this.state.messages.map((message, idx) => (
                                        <button
                                            type="button"
                                            key={idx}
                                            className={
                                                "bc-skip-toast-msg" + (this.state.messageOnClick ? " is-clickable" : "")
                                            }
                                            onClick={(event) => {
                                                this.state.messageOnClick?.(event);
                                            }}
                                        >
                                            {message}
                                        </button>
                                    ))}
                                </div>
                            )}

                            <div
                                id={`sponsorSkipNoticeSecondRow${this.idSuffix}`}
                                className="bc-skip-toast-row"
                            >
                                {!this.state.thanksForVotingText ? (
                                    <div
                                        id={`sponsorTimesVoteButtonsContainer${this.idSuffix}`}
                                        className="bc-skip-toast-vote-group"
                                    >
                                        <button
                                            type="button"
                                            id={`sponsorTimesDownvoteButtonsContainerUpvote${this.idSuffix}`}
                                            className="voteButton bc-skip-toast-icon-btn"
                                            data-bc-tip={chrome.i18n.getMessage("upvoteButtonInfo") || "Upvote"}
                                            data-bc-tip-align="left"
                                            aria-label={chrome.i18n.getMessage("upvoteButtonInfo") || "Upvote"}
                                            style={{
                                                color:
                                                    this.state.actionState === SkipNoticeAction.Upvote
                                                        ? this.selectedColor
                                                        : undefined,
                                            }}
                                            onClick={() => this.prepAction(SkipNoticeAction.Upvote)}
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
                                                <path d="M5.5 7.5V13.5H3.2A1.2 1.2 0 0 1 2 12.3V8.7A1.2 1.2 0 0 1 3.2 7.5H5.5ZM5.5 7.5L8.2 2.4A1.1 1.1 0 0 1 10.2 3.1V6H12.7A1.3 1.3 0 0 1 14 7.5L13.1 12.2A1.4 1.4 0 0 1 11.7 13.5H5.5" />
                                            </svg>
                                        </button>

                                        <button
                                            type="button"
                                            id={`sponsorTimesDownvoteButtonsContainerDownvote${this.idSuffix}`}
                                            className="voteButton bc-skip-toast-icon-btn"
                                            data-bc-tip={chrome.i18n.getMessage("reportButtonInfo") || "Downvote"}
                                            aria-label={chrome.i18n.getMessage("reportButtonInfo") || "Downvote"}
                                            style={{
                                                color:
                                                    downvoteColor !== this.unselectedColor ? downvoteColor : undefined,
                                            }}
                                            onClick={() => this.prepAction(SkipNoticeAction.Downvote)}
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
                                                <path d="M10.5 8.5V2.5H12.8A1.2 1.2 0 0 1 14 3.7V7.3A1.2 1.2 0 0 1 12.8 8.5H10.5ZM10.5 8.5L7.8 13.6A1.1 1.1 0 0 1 5.8 12.9V10H3.3A1.3 1.3 0 0 1 2 8.5L2.9 3.8A1.4 1.4 0 0 1 4.3 2.5H10.5" />
                                            </svg>
                                        </button>

                                        <button
                                            type="button"
                                            id={`sponsorTimesDownvoteButtonsContainerCopyDownvote${this.idSuffix}`}
                                            className="voteButton bc-skip-toast-icon-btn"
                                            data-bc-tip={chrome.i18n.getMessage("edit") || "Edit"}
                                            aria-label={chrome.i18n.getMessage("edit") || "Edit"}
                                            style={{
                                                color:
                                                    this.state.editing ||
                                                    this.state.actionState === SkipNoticeAction.CopyDownvote ||
                                                    this.state.choosingCategory
                                                        ? this.selectedColor
                                                        : undefined,
                                            }}
                                            onClick={() => this.resetStateToStart(undefined, true)}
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
                                                <path d="M11.3 2.5L13.5 4.7L5.6 12.6L2.5 13.5L3.4 10.4L11.3 2.5Z" />
                                            </svg>
                                        </button>
                                    </div>
                                ) : (
                                    <div
                                        id={`sponsorTimesVoteButtonInfoMessage${this.idSuffix}`}
                                        className="bc-skip-toast-vote-status"
                                    >
                                        <span>{this.state.thanksForVotingText}</span>
                                        <button
                                            type="button"
                                            id={`sponsorTimesContinueVotingContainer${this.idSuffix}`}
                                            className="bc-skip-toast-pill"
                                            onClick={() =>
                                                this.setState({
                                                    thanksForVotingText: null,
                                                    messages: [],
                                                    messageOnClick: null,
                                                })
                                            }
                                        >
                                            {chrome.i18n.getMessage("ContinueVoting")}
                                        </button>
                                    </div>
                                )}

                                {this.segments[0].actionType === ActionType.Mute && this.renderSkipButton(1)}

                                {this.props.autoSkip && !this.props.startReskip && (
                                    <button
                                        type="button"
                                        className="bc-skip-toast-ghost-btn"
                                        onClick={this.contentContainer().dontShowNoticeAgain}
                                    >
                                        {chrome.i18n.getMessage("Hide")}
                                    </button>
                                )}
                            </div>

                            {this.state.editing &&
                                !this.state.thanksForVotingText &&
                                !(this.state.choosingCategory || this.state.actionState === SkipNoticeAction.CopyDownvote) && (
                                    <div
                                        id={`sponsorSkipNoticeEditSegmentsRow${this.idSuffix}`}
                                        className="bc-skip-toast-row"
                                    >
                                        <button
                                            type="button"
                                            className="bc-skip-toast-pill"
                                            title={chrome.i18n.getMessage("CopyDownvoteButtonInfo")}
                                            onClick={() => this.prepAction(SkipNoticeAction.CopyDownvote)}
                                        >
                                            {chrome.i18n.getMessage("CopyAndDownvote")}
                                        </button>
                                        <button
                                            type="button"
                                            className="bc-skip-toast-pill"
                                            title={chrome.i18n.getMessage("ChangeCategoryTooltip")}
                                            onClick={() =>
                                                this.resetStateToStart(SkipNoticeAction.CategoryVote, true, true)
                                            }
                                        >
                                            {chrome.i18n.getMessage("incorrectCategory")}
                                        </button>
                                    </div>
                                )}

                            {this.state.choosingCategory && !this.state.thanksForVotingText && (
                                <div
                                    id={`sponsorSkipNoticeCategoryChooserRow${this.idSuffix}`}
                                    className="bc-skip-toast-row"
                                >
                                    <select
                                        id={`sponsorTimeCategories${this.idSuffix}`}
                                        className="bc-skip-toast-select"
                                        defaultValue={this.segments[0].category}
                                        onMouseDown={(event) => event.stopPropagation()}
                                        ref={this.categoryOptionRef}
                                    >
                                        {categories.map((category) => (
                                            <option
                                                value={category}
                                                key={category}
                                                className={
                                                    this.props.contentContainer().lockedCategories.includes(category)
                                                        ? "sponsorBlockLockedColor"
                                                        : ""
                                                }
                                            >
                                                {chrome.i18n.getMessage("category_" + category)}
                                            </option>
                                        ))}
                                    </select>
                                    {this.segments.length === 1 && (
                                        <button
                                            type="button"
                                            className="bc-skip-toast-pill is-accent"
                                            onClick={() => this.prepAction(SkipNoticeAction.CategoryVote)}
                                        >
                                            {t("submit", "Submit")}
                                        </button>
                                    )}
                                </div>
                            )}

                            {this.state.actionState !== SkipNoticeAction.None &&
                                this.segments.length > 1 &&
                                !this.state.thanksForVotingText && (
                                    <div
                                        id={`sponsorSkipNoticeSubmissionOptionsRow${this.idSuffix}`}
                                        className="bc-skip-toast-row"
                                    >
                                        {this.segments.map((seg, idx) => {
                                            const isDownvote =
                                                this.state.actionState === SkipNoticeAction.Downvote ||
                                                this.state.actionState === SkipNoticeAction.CopyDownvote;
                                            const lockedWarn = Config.config.isVip && isDownvote && seg.locked === 1;
                                            const alreadyUsed =
                                                (this.state.actionState === SkipNoticeAction.Upvote &&
                                                    this.state.voted[idx] === SkipNoticeAction.Upvote) ||
                                                (this.state.actionState === SkipNoticeAction.Downvote &&
                                                    this.state.voted[idx] === SkipNoticeAction.Downvote) ||
                                                (this.state.actionState === SkipNoticeAction.CopyDownvote &&
                                                    this.state.copied[idx] === SkipNoticeAction.CopyDownvote);

                                            return (
                                                <button
                                                    type="button"
                                                    className="bc-skip-toast-pill"
                                                    style={{
                                                        opacity: alreadyUsed ? 0.45 : 1,
                                                        color: lockedWarn ? this.lockedColor : undefined,
                                                    }}
                                                    onClick={() => this.performAction(idx)}
                                                    key={`submission-${idx}-${seg.UUID}`}
                                                >
                                                    {`${idx + 1}. ${chrome.i18n.getMessage("category_" + seg.category)} (${getFormattedTime(seg.segment[0])})`}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                        </div>
                    </div>
                </div>
            </div>
        );
    }
}

export default SkipToastComponent;
