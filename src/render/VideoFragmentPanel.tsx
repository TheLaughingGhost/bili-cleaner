import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import CompileConfig from "../../config.json";
import {
    VideoFragmentPanelCallbacks,
    VideoFragmentPanelShadowView,
    VideoFragmentPanelSnapshot,
} from "../components/videoFragmentPanel/VideoFragmentPanelComponent";
import Config from "../config";
import { isCategoryEnabled } from "../config/categoryConfig";
import { getContentApp } from "../content/app";
import { CONTENT_EVENTS } from "../content/app/events";
import { seekFrameByKeyPressListener } from "../content/hotkeyHandler";
import { waitForPageReady } from "../content/pageReadiness";
import { getRuleRuntime, isRuleEngineEnabled } from "../content/skipRules/bridge";
import { setStandalonePreviewActive } from "../content/skipScheduler";
import { StandaloneFragmentPreviewController } from "../content/standaloneFragmentPreview";
import { contentState, syncContentStateStore } from "../content/state";
import {
    hasBilibiliDarkThemeStylesheet,
    nudgeSegmentBoundaryByFrames,
    nudgeSegmentBoundaryBySeconds,
    PanelDrawerTab,
    resolveEffectiveActiveDrawer,
    resolveEffectiveFrameRate,
    resolveNextActionType,
    resolveSidebarMountTarget,
    resolveSidebarPanelTheme,
    shouldShowVideoFragmentPanel,
    sortCommunitySegments,
    StandalonePreviewState,
    SubmitStatus,
    validateDraftSegmentsForSubmit,
    VIDEO_FRAGMENT_PANEL_ID,
} from "../content/videoFragmentPanelCore";
import { VoteResponse } from "../messageTypes";
import { hasCustomUsername, setUsername } from "../requests/user";
import { ActionType, Category, NewVideoID, PageType, SegmentUUID, SponsorHideType, SponsorTime } from "../types";
import Utils from "../utils";
import type { BuiltinFragment } from "../utils/builtinFragments";
import { DEFAULT_CATEGORY, toActionType } from "../utils/categoryUtils";
import { addCleanupListener } from "../utils/cleanup";
import { exportTimes, importTimes } from "../utils/exporter";
import { getErrorMessage } from "../utils/formating";
import { translate as t } from "../utils/i18n";
import { logUiLifecycle } from "../utils/logger";
import { getSystemPrefersDark, subscribeSystemTheme } from "../utils/theme";
import { getChannelIDInfo, getFrameRate, getPageType, getVideo, getVideoID, updateFrameRate } from "../utils/video";
import { showMessage } from "./MessageNotice";

const utils = new Utils();

export interface VideoFragmentPanelOptions {
    clearSponsorTimes: () => void;
    submitDraftSegments: (options?: { skipUsernameCheck?: boolean }) => Promise<boolean>;
}

function readCurrentChannelName(): string {
    const headerRoot = document.querySelector(
        "#v_upinfo, .up-info-container, .membersinfo-upcard, .up-detail, .up-panel-container"
    );
    const upEl = (headerRoot ?? document).querySelector(
        "#v_upinfo a.up-name, .up-info-container a.up-name, .membersinfo-upcard a.staff-name, a.up-name"
    );
    const name = upEl?.textContent?.trim();
    return name || t("whitelistUnknownUploader", "Unknown UP");
}

function readPageBackgroundColor(): string | null {
    if (typeof window === "undefined" || typeof document === "undefined") {
        return null;
    }
    try {
        if (document.body) {
            const bodyBg = window.getComputedStyle(document.body).backgroundColor;
            if (bodyBg && bodyBg !== "transparent" && bodyBg !== "rgba(0, 0, 0, 0)") {
                return bodyBg;
            }
        }
        if (document.documentElement) {
            return window.getComputedStyle(document.documentElement).backgroundColor;
        }
    } catch {
        // Ignore computed style failures in synthetic contexts
    }
    return null;
}

function isEmbedContext(): boolean {
    return window !== window.top || document.URL.includes("/embed/") || getPageType() === PageType.Embed;
}

function cloneSegmentBounds(segment: readonly number[]): [number, number] | [number] {
    if (segment.length >= 2) {
        return [segment[0], segment[1]];
    }
    return [segment[0]];
}

function cloneDrafts(segments: ReadonlyArray<SponsorTime>): SponsorTime[] {
    return segments.map((seg) => ({
        ...seg,
        segment: cloneSegmentBounds(seg.segment),
    }));
}

export class VideoFragmentPanel {
    private hostElement: HTMLDivElement | null = null;
    private root: Root | null = null;
    private pageReady = false;
    private disposed = false;
    private pageWait = new AbortController();
    private mutationObserver: MutationObserver | null = null;
    private headObserver: MutationObserver | null = null;
    private attachRafId: number | null = null;
    private unsubscribers: Array<() => void> = [];

    private collapsed = false;
    private activeDrawer: PanelDrawerTab = "none";
    private userCollapsedDrafts = false;
    private editingActive = false;
    private loadingSegments = false;
    private submitStatus: SubmitStatus = "idle";
    private highlightSegment: SponsorTime | null = null;
    private builtinFragments: BuiltinFragment[] = [];
    private loadedFragmentsVideoId: NewVideoID | null = null;
    private lastRenderedSecond = -1;
    private systemPrefersDark = getSystemPrefersDark();
    private activePreview: StandalonePreviewState | null = null;
    private validationMessage: string | null = null;
    private invalidDraftIds: string[] = [];
    private usernamePromptOpen = false;
    private savedBoundsByUuid = new Map<string, [number, number]>();

    private readonly previewController: StandaloneFragmentPreviewController;
    private readonly clearSponsorTimes: () => void;
    private readonly submitDraftSegments: (options?: { skipUsernameCheck?: boolean }) => Promise<boolean>;
    private readonly callbacks: VideoFragmentPanelCallbacks;

    constructor(options: VideoFragmentPanelOptions) {
        this.clearSponsorTimes = options.clearSponsorTimes;
        this.submitDraftSegments = options.submitDraftSegments;
        this.previewController = new StandaloneFragmentPreviewController({
            onStateChange: (state) => {
                this.activePreview = state;
                this.renderPanel();
            },
        });
        this.callbacks = this.createCallbacks();

        const existingHost = document.getElementById(VIDEO_FRAGMENT_PANEL_ID);
        if (existingHost) {
            existingHost.remove();
        }

        this.bindSubscriptions();
        addCleanupListener(() => this.dispose());
        void this.initializePageAttachment();
    }

    public sync(): void {
        if (this.disposed) {
            return;
        }
        const currentVideoId = getVideoID();
        if (currentVideoId && this.loadedFragmentsVideoId !== currentVideoId) {
            void this.loadBuiltinFragments(currentVideoId);
        }
        this.reconcileDrawerState();
        this.scheduleEnsureMounted();
        this.renderPanel();
    }

    public updateSegmentSubmitting(segments: SponsorTime[]): void {
        if (this.disposed) {
            return;
        }
        if (this.submitStatus === "failed" && segments.length === 0) {
            this.submitStatus = "idle";
        }
        if (segments.length === 0) {
            this.validationMessage = null;
            this.invalidDraftIds = [];
            this.usernamePromptOpen = false;
            this.userCollapsedDrafts = false;
        }
        this.reconcileDrawerState();
        this.scheduleEnsureMounted();
        this.renderPanel();
    }

    public setSubmitStatus(status: SubmitStatus): void {
        if (this.disposed) {
            return;
        }
        this.submitStatus = status;
        this.renderPanel();
    }

    public isSubmitDrawerOpen(): boolean {
        return !this.collapsed && this.activeDrawer === "drafts" && contentState.sponsorTimesSubmitting.length > 0;
    }

    public openSubmitDrawer(toggle = false): void {
        if (this.disposed) {
            return;
        }
        if (contentState.sponsorTimesSubmitting.length === 0) {
            this.closeSubmitDrawer(false);
            return;
        }
        if (toggle && this.activeDrawer === "drafts" && !this.collapsed) {
            this.closeSubmitDrawer(true);
            return;
        }
        this.collapsed = false;
        this.userCollapsedDrafts = false;
        this.activeDrawer = "drafts";
        this.syncEditingLifecycle();
        this.refreshFrameRate();
        this.scheduleEnsureMounted();
        this.renderPanel();
    }

    public closeSubmitDrawer(userInitiated = false): void {
        if (this.disposed) {
            return;
        }
        if (userInitiated && contentState.sponsorTimesSubmitting.length > 0) {
            this.userCollapsedDrafts = true;
        } else if (contentState.sponsorTimesSubmitting.length === 0) {
            this.userCollapsedDrafts = false;
        }
        if (this.activeDrawer === "drafts") {
            this.activeDrawer = "none";
        }
        this.validationMessage = null;
        this.invalidDraftIds = [];
        this.usernamePromptOpen = false;
        this.previewController.stop(false);
        this.syncEditingLifecycle();
        this.renderPanel();
    }

    public openUsernamePrompt(): void {
        if (this.disposed || contentState.sponsorTimesSubmitting.length === 0) {
            return;
        }
        this.collapsed = false;
        this.userCollapsedDrafts = false;
        this.activeDrawer = "drafts";
        this.usernamePromptOpen = true;
        this.syncEditingLifecycle();
        this.scheduleEnsureMounted();
        this.renderPanel();
    }

    public previewRecentDraft(): void {
        if (this.disposed || contentState.sponsorTimesSubmitting.length === 0) {
            return;
        }
        const drafts = contentState.sponsorTimesSubmitting;
        let target: SponsorTime | null = null;
        for (let i = drafts.length - 1; i >= 0; i--) {
            if (drafts[i].actionType !== ActionType.Full) {
                target = drafts[i];
                break;
            }
        }
        if (!target) {
            return;
        }
        this.openSubmitDrawer(false);
        this.previewController.startPreview(target, {
            isolateOtherSegments: !Config.config?.previewIncludeOtherSegments,
        });
    }

    public async submitDrafts(): Promise<void> {
        if (this.disposed || this.submitStatus === "submitting") {
            return;
        }
        const drafts = contentState.sponsorTimesSubmitting;
        if (drafts.length === 0) {
            return;
        }

        const validation = validateDraftSegmentsForSubmit(drafts);
        if (!validation.valid) {
            const invalidIds = [...new Set([...validation.missingCategoryIds, ...validation.incompleteIds])];
            this.invalidDraftIds = invalidIds;
            if (validation.incompleteIds.length > 0) {
                this.validationMessage = t(
                    "bcFragmentIncompleteDraft",
                    "Complete every segment's start and end times before submitting."
                );
            } else {
                this.validationMessage = t("youMustSelectACategory", "You must select a category for all segments.");
            }
            this.openSubmitDrawer(false);
            showMessage(this.validationMessage, "warning");
            return;
        }

        this.validationMessage = null;
        this.invalidDraftIds = [];

        if (contentState.videoInfo?.microformat?.playerMicroformatRenderer?.category === "Music") {
            const hasSponsor = drafts.some((seg) => seg.category === "sponsor");
            if (hasSponsor && !confirm(chrome.i18n.getMessage("nonMusicCategoryOnMusic"))) {
                return;
            }
        }

        if (!(await hasCustomUsername())) {
            this.openUsernamePrompt();
            return;
        }

        this.previewController.stop(false);
        const success = await this.submitDraftSegments({ skipUsernameCheck: true });
        if (success && !this.disposed) {
            this.closeSubmitDrawer(false);
        }
    }

    public dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        this.pageWait.abort();
        this.previewController.dispose();
        this.setEditingActive(false);
        if (this.attachRafId !== null) {
            window.cancelAnimationFrame(this.attachRafId);
            this.attachRafId = null;
        }
        this.mutationObserver?.disconnect();
        this.mutationObserver = null;
        this.headObserver?.disconnect();
        this.headObserver = null;
        for (const unsubscribe of this.unsubscribers) {
            unsubscribe();
        }
        this.unsubscribers = [];
        this.root?.unmount();
        this.root = null;
        this.hostElement?.remove();
        this.hostElement = null;
    }

    private refreshFrameRate(): void {
        void updateFrameRate()
            .then(() => {
                if (!this.disposed) {
                    this.renderPanel();
                }
            })
            .catch(() => undefined);
    }

    private setEditingActive(active: boolean): void {
        if (this.editingActive === active) {
            return;
        }
        this.editingActive = active;
        if (active) {
            document.addEventListener("keydown", seekFrameByKeyPressListener);
            getRuleRuntime()?.setEditing(true);
        } else {
            document.removeEventListener("keydown", seekFrameByKeyPressListener);
            getRuleRuntime()?.setEditing(false);
        }
    }

    private syncEditingLifecycle(): void {
        const shouldBeEditing =
            !this.disposed &&
            !this.collapsed &&
            this.activeDrawer === "drafts" &&
            contentState.sponsorTimesSubmitting.length > 0;
        this.setEditingActive(shouldBeEditing);
    }

    private reconcileDrawerState(): void {
        const prevDrawer = this.activeDrawer;
        const draftCount = contentState.sponsorTimesSubmitting.length;
        if (draftCount === 0) {
            this.userCollapsedDrafts = false;
        }
        this.activeDrawer = resolveEffectiveActiveDrawer({
            currentDrawer: this.activeDrawer,
            draftCount,
            userCollapsedDrafts: this.userCollapsedDrafts,
            hideUploadControls: Boolean(Config.config?.hideUploadButtonPlayerControls),
            hideInfoSection: Boolean(Config.config?.hideInfoButtonPlayerControls),
            chapterCount: this.builtinFragments.length,
        });
        if (prevDrawer !== "drafts" && this.activeDrawer === "drafts") {
            this.refreshFrameRate();
        }
        this.syncEditingLifecycle();
    }

    private bindSubscriptions(): void {
        const app = getContentApp();
        this.unsubscribers.push(
            app.bus.on(CONTENT_EVENTS.VIDEO_ID_CHANGED, ({ videoID }) => {
                this.submitStatus = "idle";
                this.highlightSegment = null;
                this.builtinFragments = [];
                this.loadedFragmentsVideoId = null;
                this.lastRenderedSecond = -1;
                this.loadingSegments = Boolean(videoID);
                this.validationMessage = null;
                this.invalidDraftIds = [];
                this.usernamePromptOpen = false;
                this.userCollapsedDrafts = false;
                this.savedBoundsByUuid.clear();
                this.previewController.stop(false);
                if (this.activeDrawer === "chapters" || this.activeDrawer === "import" || this.activeDrawer === "drafts") {
                    this.activeDrawer = "none";
                }
                this.reconcileDrawerState();
                if (videoID) {
                    void this.loadBuiltinFragments(videoID);
                }
                this.scheduleEnsureMounted();
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.VIDEO_RESET_REQUESTED, () => {
                this.submitStatus = "idle";
                this.highlightSegment = null;
                this.builtinFragments = [];
                this.loadedFragmentsVideoId = null;
                this.loadingSegments = false;
                this.lastRenderedSecond = -1;
                this.validationMessage = null;
                this.invalidDraftIds = [];
                this.usernamePromptOpen = false;
                this.userCollapsedDrafts = false;
                this.savedBoundsByUuid.clear();
                this.previewController.stop(false);
                if (this.activeDrawer === "drafts") {
                    this.activeDrawer = "none";
                }
                this.reconcileDrawerState();
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.SEGMENTS_LOADED, ({ videoID }) => {
                if (videoID !== getVideoID()) {
                    return;
                }
                this.loadingSegments = false;
                this.scheduleEnsureMounted();
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.SEGMENTS_SUBMITTING_CHANGED, ({ videoID }) => {
                if (videoID !== getVideoID()) {
                    return;
                }
                if (this.submitStatus === "failed") {
                    this.submitStatus = "idle";
                }
                if (contentState.sponsorTimesSubmitting.length === 0) {
                    this.validationMessage = null;
                    this.invalidDraftIds = [];
                    this.usernamePromptOpen = false;
                    this.userCollapsedDrafts = false;
                }
                this.reconcileDrawerState();
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.SEGMENT_UPDATED, ({ videoID }) => {
                if (videoID !== getVideoID()) {
                    return;
                }
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.CHANNEL_WHITELIST_CHANGED, ({ videoID }) => {
                if (videoID !== getVideoID()) {
                    return;
                }
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.SKIP_BUTTON_STATE_CHANGED, ({ enabled, segment }) => {
                this.highlightSegment = enabled && segment ? segment : null;
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.PLAYER_TIME_UPDATED, ({ time }) => {
                if (
                    !this.hostElement ||
                    this.collapsed ||
                    this.activeDrawer !== "segments" ||
                    contentState.sponsorTimes.length === 0
                ) {
                    return;
                }
                const wholeSecond = Math.floor(time);
                if (wholeSecond === this.lastRenderedSecond) {
                    return;
                }
                this.lastRenderedSecond = wholeSecond;
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.CONFIG_CHANGED, () => {
                this.reconcileDrawerState();
                this.scheduleEnsureMounted();
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.PAGE_CONTEXT_CHANGED, () => {
                this.scheduleEnsureMounted();
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.PLAYER_UI_READY, () => {
                this.scheduleEnsureMounted();
                this.renderPanel();
            }),
            app.bus.on(CONTENT_EVENTS.VIDEO_ELEMENT_CHANGED, () => {
                this.previewController.stop(false);
                this.scheduleEnsureMounted();
                this.renderPanel();
            }),
            subscribeSystemTheme((prefersDark) => {
                this.systemPrefersDark = prefersDark;
                this.renderPanel();
            })
        );
    }

    private async initializePageAttachment(): Promise<void> {
        if (isEmbedContext()) {
            return;
        }
        try {
            await waitForPageReady(undefined, this.pageWait.signal);
            if (this.disposed) {
                return;
            }
            this.pageReady = true;

            this.mutationObserver = new MutationObserver(() => {
                this.scheduleEnsureMounted();
            });
            const observeRoot = document.documentElement ?? document.body;
            if (observeRoot) {
                this.mutationObserver.observe(observeRoot, {
                    childList: true,
                    subtree: true,
                    attributes: true,
                    attributeFilter: ["data-screen", "class", "data-theme"],
                });
            }

            if (document.head) {
                this.headObserver = new MutationObserver(() => {
                    this.renderPanel();
                });
                this.headObserver.observe(document.head, {
                    childList: true,
                    subtree: true,
                    attributes: true,
                    attributeFilter: ["href"],
                });
            }

            const onPageLoad = () => {
                this.scheduleEnsureMounted();
                this.renderPanel();
            };
            if (document.readyState === "loading") {
                document.addEventListener("DOMContentLoaded", onPageLoad, { once: true });
                this.unsubscribers.push(() => document.removeEventListener("DOMContentLoaded", onPageLoad));
            }
            if (document.readyState !== "complete") {
                window.addEventListener("load", onPageLoad, { once: true });
                this.unsubscribers.push(() => window.removeEventListener("load", onPageLoad));
            }

            const currentVideoId = getVideoID();
            if (currentVideoId && this.loadedFragmentsVideoId !== currentVideoId) {
                void this.loadBuiltinFragments(currentVideoId);
            }

            this.scheduleEnsureMounted();
            this.renderPanel();
        } catch (error) {
            if (!this.disposed) {
                logUiLifecycle("videoFragmentPanel", "error", {
                    action: "attach",
                    error: String(error),
                });
            }
        }
    }

    private scheduleEnsureMounted(): void {
        if (this.disposed || !this.pageReady || this.attachRafId !== null) {
            return;
        }
        this.attachRafId = window.requestAnimationFrame(() => {
            this.attachRafId = null;
            if (this.disposed) {
                return;
            }
            this.ensureMounted();
        });
    }

    private shouldRenderVisible(): boolean {
        return shouldShowVideoFragmentPanel({
            hasVideoId: Boolean(getVideoID()),
            isEmbed: isEmbedContext(),
            disableSkipping: Boolean(Config.config?.disableSkipping),
            hideVideoPlayerControls: Boolean(Config.config?.hideVideoPlayerControls),
        });
    }

    private ensureMounted(): void {
        if (this.disposed || !this.pageReady || isEmbedContext()) {
            return;
        }

        const visible = this.shouldRenderVisible();
        if (!visible) {
            if (this.hostElement) {
                this.hostElement.style.display = "none";
            }
            return;
        }

        const target = resolveSidebarMountTarget(document);
        if (!target) {
            return;
        }

        let createdHost = false;
        if (!this.hostElement) {
            const host = document.createElement("div");
            host.id = VIDEO_FRAGMENT_PANEL_ID;
            host.setAttribute("data-bc-role", "video-fragment-panel");
            host.style.margin = "0 0 18px 0";
            host.style.pointerEvents = "auto";
            const shadowRoot = host.attachShadow({ mode: "open" });
            const mountNode = document.createElement("div");
            shadowRoot.appendChild(mountNode);
            this.hostElement = host;
            this.root = createRoot(mountNode);
            createdHost = true;
        }

        const wasHidden = this.hostElement.style.display === "none";
        this.hostElement.style.display = "block";
        this.hostElement.setAttribute("data-bc-layout-mode", target.mode);

        const alreadyAtTarget =
            this.hostElement.parentElement === target.container &&
            (this.hostElement.nextSibling === target.referenceNode ||
                this.hostElement.nextElementSibling === target.referenceNode);
        const alreadySameNodeRef =
            target.referenceNode === this.hostElement &&
            this.hostElement.parentElement === target.container;

        if (!alreadyAtTarget && !alreadySameNodeRef) {
            if (target.referenceNode && target.referenceNode.parentNode === target.container) {
                target.container.insertBefore(this.hostElement, target.referenceNode);
            } else {
                target.container.appendChild(this.hostElement);
            }
            logUiLifecycle("videoFragmentPanel", "attach", {
                action: "mount",
                mode: target.mode,
                container: target.container,
            });
            this.renderPanel();
        } else if (createdHost || wasHidden) {
            this.renderPanel();
        }
    }

    private getEffectiveFps(): number {
        return resolveEffectiveFrameRate(getFrameRate(), Config.config?.cleanerFrameStepFps);
    }

    private buildSnapshot(): VideoFragmentPanelSnapshot {
        const visible = this.shouldRenderVisible();
        const effectiveSegments = isRuleEngineEnabled()
            ? contentState.sponsorTimes.map((segment) =>
                  getRuleRuntime().isExcluded(segment.UUID)
                      ? { ...segment, hidden: SponsorHideType.Hidden }
                      : segment
              )
            : contentState.sponsorTimes;

        const fullVideoSegment =
            Config.config?.fullVideoSegments !== false
                ? effectiveSegments.find(
                      (seg) =>
                          seg.actionType === ActionType.Full &&
                          (seg.hidden === undefined || seg.hidden === SponsorHideType.Visible)
                  ) ?? null
                : null;

        return {
            visible,
            collapsed: this.collapsed,
            activeDrawer: this.activeDrawer,
            videoID: getVideoID(),
            effectiveTheme: resolveSidebarPanelTheme({
                themeMode: Config.config?.themeMode,
                darkMode: Config.config?.darkMode,
                pageBgColor: readPageBackgroundColor(),
                hasDarkThemeSheet: hasBilibiliDarkThemeStylesheet(document),
                systemPrefersDark: this.systemPrefersDark,
            }),
            sponsorTimes: effectiveSegments,
            sponsorTimesSubmitting: contentState.sponsorTimesSubmitting,
            fullVideoSegment,
            lockedCategories: contentState.lockedCategories ?? [],
            lastResponseStatus: contentState.lastResponseStatus ?? 0,
            loadingSegments: this.loadingSegments,
            currentTime: getVideo()?.currentTime ?? 0,
            channelWhitelisted: contentState.channelWhitelisted,
            highlightSegment: this.highlightSegment,
            builtinFragments: this.builtinFragments,
            submitStatus: this.submitStatus,
            activePreview: this.activePreview,
            previewOnlyThisSegment: !Config.config?.previewIncludeOtherSegments,
            allowScrollEdit: Config.config?.allowScrollingToEdit !== false,
            validationMessage: this.validationMessage,
            invalidDraftIds: this.invalidDraftIds,
            usernamePromptOpen: this.usernamePromptOpen,
            hideInfoSection: Boolean(Config.config?.hideInfoButtonPlayerControls),
            hideStartControls: Boolean(Config.config?.hideStartButtonPlayerControls),
            hideUploadControls: Boolean(Config.config?.hideUploadButtonPlayerControls),
            hideDeleteControls: Boolean(Config.config?.hideDeleteButtonPlayerControls),
            hideSkipHighlight: Boolean(Config.config?.hideSkipButtonPlayerControls),
            startKeybind: Config.config?.startSponsorKeybind ?? null,
            submitKeybind: Config.config?.submitKeybind ?? null,
            actuallySubmitKeybind: Config.config?.actuallySubmitKeybind ?? null,
            skipHighlightKeybind: Config.config?.skipToHighlightKeybind ?? null,
        };
    }

    private renderPanel(): void {
        if (this.disposed || !this.root) {
            return;
        }
        const snapshot = this.buildSnapshot();
        if (this.hostElement) {
            this.hostElement.style.display = snapshot.visible ? "block" : "none";
        }
        this.root.render(
            <VideoFragmentPanelShadowView snapshot={snapshot} callbacks={this.callbacks} />
        );
    }

    private async loadBuiltinFragments(videoID: NewVideoID): Promise<void> {
        this.loadedFragmentsVideoId = videoID;
        try {
            const fragments = await Promise.resolve(
                getContentApp().commands.execute("segment/getBuiltinFragments", undefined)
            );
            if (this.disposed || getVideoID() !== videoID) {
                return;
            }
            this.builtinFragments = Array.isArray(fragments) ? fragments : [];
            this.reconcileDrawerState();
            this.renderPanel();
        } catch {
            if (!this.disposed && getVideoID() === videoID) {
                this.builtinFragments = [];
                this.reconcileDrawerState();
                this.renderPanel();
            }
        }
    }

    private toggleChannelWhitelist(): void {
        const channelID = getChannelIDInfo()?.id ?? "";
        if (!channelID) {
            showMessage(t("channelDataNotFound", "Channel data not found"), "error");
            return;
        }

        const existing = Array.isArray(Config.config.whitelistedChannels)
            ? [...Config.config.whitelistedChannels]
            : [];
        const nextWhitelisted = !contentState.channelWhitelisted;

        if (nextWhitelisted) {
            if (!existing.some((ch) => ch.id === channelID)) {
                existing.push({ id: channelID, name: readCurrentChannelName() });
            }
        } else {
            const idx = existing.findIndex((ch) => ch.id === channelID);
            if (idx !== -1) {
                existing.splice(idx, 1);
            }
        }

        Config.config.whitelistedChannels = existing;
        contentState.channelWhitelisted = nextWhitelisted;
        syncContentStateStore("videoFragmentPanel.toggleChannelWhitelist");
        getContentApp().bus.emit(
            CONTENT_EVENTS.CHANNEL_WHITELIST_CHANGED,
            {
                videoID: getVideoID(),
                whitelisted: nextWhitelisted,
                reason: "popupToggle",
            },
            { source: "videoFragmentPanel.toggleChannelWhitelist" }
        );
        this.renderPanel();
    }

    private toggleHideSegment(segment: SponsorTime): void {
        const app = getContentApp();
        const target = utils.getSponsorTimeFromUUID(contentState.sponsorTimes, segment.UUID);
        if (!target) {
            return;
        }

        const isCurrentlyHidden = segment.hidden === SponsorHideType.Hidden;
        const nextType = isCurrentlyHidden ? SponsorHideType.Visible : SponsorHideType.Hidden;

        if (isRuleEngineEnabled() && target.hidden === undefined) {
            getRuleRuntime().action({
                kind: nextType === SponsorHideType.Hidden ? "dismiss" : "allow",
                id: target.UUID,
            });
            this.renderPanel();
            return;
        }

        target.hidden = nextType;
        void utils.addHiddenSegment(getVideoID(), target.UUID, nextType);
        syncContentStateStore("videoFragmentPanel.toggleHideSegment");
        app.bus.emit(
            CONTENT_EVENTS.SEGMENT_UPDATED,
            {
                videoID: getVideoID(),
                UUID: target.UUID,
                segment: target,
                reason: "popupHide",
            },
            { source: "videoFragmentPanel.toggleHideSegment" }
        );
    }

    private clearValidationForDraft(uuid: string): void {
        if (this.invalidDraftIds.length === 0) {
            return;
        }
        this.invalidDraftIds = this.invalidDraftIds.filter((id) => id !== uuid);
        if (this.invalidDraftIds.length === 0) {
            this.validationMessage = null;
        }
    }

    private applyActionTypeTransition(
        draft: SponsorTime,
        nextAction: ActionType,
        index: number,
        allDrafts: SponsorTime[]
    ): void {
        const prevAction = draft.actionType;
        if (prevAction !== ActionType.Full && prevAction !== ActionType.Poi && draft.segment.length === 2) {
            this.savedBoundsByUuid.set(draft.UUID, [draft.segment[0], draft.segment[1]]);
        }

        draft.actionType = nextAction;
        if (nextAction === ActionType.Full) {
            draft.segment = [0, 0];
            return;
        }

        if (nextAction === ActionType.Poi) {
            const point = Number.isFinite(draft.segment[0]) ? draft.segment[0] : getVideo()?.currentTime ?? 0;
            draft.segment = [point, point];
            if (allDrafts.some((seg, i) => i !== index && seg.category === draft.category)) {
                showMessage(t("poiOnlyOneSegment", "Only one highlight segment is allowed per video."), "warning");
            }
            return;
        }

        // Restoring range segment (Skip / Mute)
        const restored = this.savedBoundsByUuid.get(draft.UUID);
        if (restored && restored[1] > restored[0]) {
            draft.segment = [restored[0], restored[1]];
        } else if (draft.segment.length === 2 && draft.segment[1] <= draft.segment[0]) {
            const videoDuration = getVideo()?.duration ?? 0;
            const start = Number.isFinite(draft.segment[0]) ? draft.segment[0] : 0;
            const fallbackEnd =
                Number.isFinite(videoDuration) && videoDuration > 0
                    ? Math.min(videoDuration, start + 5)
                    : start + 5;
            draft.segment = [start, Math.max(start + 1 / this.getEffectiveFps(), fallbackEnd)];
        }
    }

    private updateDraftCategory(index: number, category: Category): void {
        const drafts = cloneDrafts(contentState.sponsorTimesSubmitting);
        const target = drafts[index];
        if (!target) {
            return;
        }

        if (
            category !== DEFAULT_CATEGORY &&
            !Config.config.categorySelections.some((item) => item.name === category && isCategoryEnabled(item))
        ) {
            const msg = chrome.i18n
                .getMessage("enableThisCategoryFirst")
                .replace("{0}", chrome.i18n.getMessage("category_" + category));
            if (confirm(msg)) {
                chrome.runtime.sendMessage({ message: "openConfig", hash: "behavior" });
            }
            this.renderPanel();
            return;
        }

        target.category = category;
        const nextAction = toActionType(
            resolveNextActionType(category, target.actionType, CompileConfig.categorySupport)
        );
        this.applyActionTypeTransition(target, nextAction, index, drafts);
        this.clearValidationForDraft(target.UUID);

        void getContentApp().commands.execute("segments/replaceSubmitting", {
            segments: drafts,
            source: "videoFragmentPanel.updateDraftCategory",
        });
    }

    private updateDraftActionType(index: number, actionType: ActionType): void {
        const drafts = cloneDrafts(contentState.sponsorTimesSubmitting);
        const target = drafts[index];
        if (!target) {
            return;
        }
        this.applyActionTypeTransition(target, actionType, index, drafts);
        this.clearValidationForDraft(target.UUID);
        void getContentApp().commands.execute("segments/replaceSubmitting", {
            segments: drafts,
            source: "videoFragmentPanel.updateDraftActionType",
        });
    }

    private applyNudgedDraftBoundary(
        drafts: SponsorTime[],
        target: SponsorTime,
        boundIndex: 0 | 1,
        nextSegment: [number, number] | [number],
        source: string
    ): void {
        target.segment = nextSegment;

        const seekTarget =
            target.actionType === ActionType.Poi || nextSegment.length === 1
                ? nextSegment[0]
                : nextSegment[boundIndex];

        this.previewController.seekAndPauseAt(seekTarget);
        this.clearValidationForDraft(target.UUID);

        void getContentApp().commands.execute("segments/replaceSubmitting", {
            segments: drafts,
            source,
        });
    }

    private nudgeDraftBoundary(index: number, boundIndex: 0 | 1, deltaFrames: number): void {
        const drafts = cloneDrafts(contentState.sponsorTimesSubmitting);
        const target = drafts[index];
        if (!target) {
            return;
        }

        const fps = this.getEffectiveFps();
        const duration = getVideo()?.duration ?? 0;
        const nextSegment = nudgeSegmentBoundaryByFrames(
            target.segment,
            boundIndex,
            deltaFrames,
            fps,
            duration,
            target.actionType
        );
        this.applyNudgedDraftBoundary(
            drafts,
            target,
            boundIndex,
            nextSegment,
            "videoFragmentPanel.nudgeDraftBoundary"
        );
    }

    private nudgeDraftBoundarySeconds(index: number, boundIndex: 0 | 1, deltaSeconds: number): void {
        const drafts = cloneDrafts(contentState.sponsorTimesSubmitting);
        const target = drafts[index];
        if (!target) {
            return;
        }

        const fps = this.getEffectiveFps();
        const duration = getVideo()?.duration ?? 0;
        const nextSegment = nudgeSegmentBoundaryBySeconds(
            target.segment,
            boundIndex,
            deltaSeconds,
            fps,
            duration,
            target.actionType
        );
        this.applyNudgedDraftBoundary(
            drafts,
            target,
            boundIndex,
            nextSegment,
            "videoFragmentPanel.nudgeDraftBoundarySeconds"
        );
    }

    private commitDraftBoundaryTime(index: number, boundIndex: 0 | 1, rawSeconds: number): void {
        if (!Number.isFinite(rawSeconds) || rawSeconds < 0) {
            return;
        }
        const drafts = cloneDrafts(contentState.sponsorTimesSubmitting);
        const target = drafts[index];
        if (!target) {
            return;
        }

        const duration = getVideo()?.duration ?? 0;
        const hasDuration = Number.isFinite(duration) && duration > 0;
        const rounded = Math.round((rawSeconds + Number.EPSILON) * 1000) / 1000;
        const clamped = hasDuration ? Math.max(0, Math.min(rounded, duration)) : Math.max(0, rounded);
        const minGap = Math.max(0.001, Math.round((1 / this.getEffectiveFps()) * 1000) / 1000);

        if (target.actionType === ActionType.Poi) {
            target.segment = [clamped, clamped];
        } else if (target.segment.length === 1) {
            if (boundIndex === 0) {
                target.segment = [clamped];
            } else {
                const start = Math.min(target.segment[0], clamped);
                const end = Math.max(target.segment[0], clamped);
                target.segment = [start, end > start ? end : Math.min(hasDuration ? duration : end + minGap, start + minGap)];
            }
        } else if (boundIndex === 0) {
            const end = target.segment[1];
            const nextStart = Math.min(clamped, Math.max(0, Math.round((end - minGap) * 1000) / 1000));
            target.segment = [nextStart, end];
        } else {
            const start = target.segment[0];
            const minEnd = Math.round((start + minGap) * 1000) / 1000;
            const nextEnd = hasDuration ? Math.min(duration, Math.max(clamped, minEnd)) : Math.max(clamped, minEnd);
            target.segment = [start, nextEnd];
        }

        const seekTarget =
            target.actionType === ActionType.Poi || target.segment.length === 1
                ? target.segment[0]
                : target.segment[boundIndex];
        this.previewController.seekAndPauseAt(seekTarget);
        this.clearValidationForDraft(target.UUID);

        void getContentApp().commands.execute("segments/replaceSubmitting", {
            segments: drafts,
            source: "videoFragmentPanel.commitDraftBoundaryTime",
        });
    }

    private createCallbacks(): VideoFragmentPanelCallbacks {
        const app = getContentApp();
        return {
            onToggleCollapsed: () => {
                this.collapsed = !this.collapsed;
                if (this.collapsed) {
                    this.previewController.stop(false);
                }
                this.syncEditingLifecycle();
                this.renderPanel();
            },
            onSelectDrawer: (drawer: PanelDrawerTab) => {
                if (this.activeDrawer === "drafts" && drawer === "none" && contentState.sponsorTimesSubmitting.length > 0) {
                    this.userCollapsedDrafts = true;
                } else if (drawer === "drafts") {
                    this.userCollapsedDrafts = false;
                    this.collapsed = false;
                    this.refreshFrameRate();
                }
                this.activeDrawer = drawer;
                this.syncEditingLifecycle();
                this.renderPanel();
            },
            onStartOrEndSegment: () => {
                void app.commands.execute("segment/toggleCapture", undefined);
            },
            onCancelSegment: () => {
                void app.commands.execute("segment/cancelCapture", undefined);
            },
            onClearSegments: () => {
                this.previewController.stop(false);
                this.clearSponsorTimes();
            },
            onOpenSubmissionMenu: () => {
                void app.commands.execute("segment/openSubmissionMenu", undefined);
            },
            onRefreshSegments: () => {
                this.loadingSegments = true;
                this.renderPanel();
                void Promise.resolve(
                    app.commands.execute("segments/lookup", {
                        keepOldSubmissions: false,
                        ignoreServerCache: true,
                    })
                ).finally(() => {
                    if (!this.disposed) {
                        this.loadingSegments = false;
                        this.renderPanel();
                    }
                });
            },
            onToggleWhitelist: () => {
                this.toggleChannelWhitelist();
            },
            onSkipHighlight: (segment: SponsorTime) => {
                void app.commands.execute("skip/execute", {
                    v: getVideo(),
                    skipTime: segment.segment,
                    skippingSegments: [segment],
                    openNotice: true,
                    forceAutoSkip: true,
                });
            },
            onSelectSegment: (UUID: SegmentUUID | null) => {
                void app.commands.execute("segments/select", { UUID });
            },
            onVoteSegment: async (type: number, UUID: SegmentUUID): Promise<VoteResponse | undefined> => {
                const response = await Promise.resolve(
                    app.commands.execute("segment/voteAsync", { type, UUID })
                );
                if (response !== undefined) {
                    if (response.successType === 1 || (response.successType === -1 && response.statusCode === 429)) {
                        showMessage(t("voted", "Voted!"), "success");
                    } else if (response.successType === -1) {
                        showMessage(getErrorMessage(response.statusCode, response.responseText), "error");
                    }
                }
                return response;
            },
            onToggleHideSegment: (segment: SponsorTime) => {
                this.toggleHideSegment(segment);
            },
            onSkipSegment: (segment: SponsorTime) => {
                this.previewController.stop(false);
                void app.commands.execute("skip/reskip", {
                    segment,
                    forceSeek: true,
                });
            },
            onCopyText: (text: string) => {
                void navigator.clipboard
                    .writeText(text)
                    .then(() => showMessage(t("CopiedExclamation", "Copied!"), "success"))
                    .catch(() => undefined);
            },
            onExportSegments: () => {
                const sorted = sortCommunitySegments(contentState.sponsorTimes);
                void navigator.clipboard
                    .writeText(exportTimes(sorted))
                    .then(() => showMessage(t("CopiedExclamation", "Copied!"), "success"))
                    .catch(() => undefined);
            },
            onImportSegments: (rawText: string) => {
                const video = getVideo();
                if (!video) {
                    return;
                }
                const importedSegments = importTimes(rawText, video.duration);
                void app.commands.execute("segments/import", { importedSegments });
            },
            onMarkBuiltinFragment: (fragment: BuiltinFragment) => {
                void app.commands.execute("segment/markBuiltinFragment", {
                    start: fragment.start,
                    end: fragment.end,
                    openMenu: true,
                });
            },
            onDraftCategoryChange: (index: number, category: Category) => {
                this.updateDraftCategory(index, category);
            },
            onDraftActionTypeChange: (index: number, actionType: ActionType) => {
                this.updateDraftActionType(index, actionType);
            },
            onDraftNudgeBoundary: (index: number, boundIndex: 0 | 1, deltaFrames: number) => {
                this.nudgeDraftBoundary(index, boundIndex, deltaFrames);
            },
            onDraftNudgeBoundarySeconds: (index: number, boundIndex: 0 | 1, deltaSeconds: number) => {
                this.nudgeDraftBoundarySeconds(index, boundIndex, deltaSeconds);
            },
            onDraftCommitBoundaryTime: (index: number, boundIndex: 0 | 1, seconds: number) => {
                this.commitDraftBoundaryTime(index, boundIndex, seconds);
            },
            onDraftSetBoundaryNow: (index: number, boundIndex: 0 | 1) => {
                const realTime = app.commands.execute("segment/getRealCurrentTime", undefined);
                if (typeof realTime === "number" && Number.isFinite(realTime)) {
                    this.commitDraftBoundaryTime(index, boundIndex, realTime);
                }
            },
            onSeekToFrame: (seconds: number) => {
                this.previewController.seekAndPauseAt(seconds);
            },
            onToggleStandalonePreview: (segment: SponsorTime) => {
                if (this.previewController.isPreviewingSegment(segment.UUID)) {
                    this.previewController.stop(true);
                } else {
                    this.previewController.startPreview(segment, {
                        isolateOtherSegments: !Config.config?.previewIncludeOtherSegments,
                    });
                }
            },
            onDeleteDraft: (index: number) => {
                const target = contentState.sponsorTimesSubmitting[index];
                if (target && this.previewController.isPreviewingSegment(target.UUID)) {
                    this.previewController.stop(false);
                }
                if (target) {
                    this.savedBoundsByUuid.delete(target.UUID);
                    this.clearValidationForDraft(target.UUID);
                }
                void app.commands.execute("segments/removeSubmitting", {
                    index,
                    source: "videoFragmentPanel.onDeleteDraft",
                });
            },
            onSortDrafts: () => {
                const sorted = sortCommunitySegments(cloneDrafts(contentState.sponsorTimesSubmitting));
                void app.commands.execute("segments/replaceSubmitting", {
                    segments: sorted,
                    source: "videoFragmentPanel.onSortDrafts",
                });
            },
            onTogglePreviewOnlyThisSegment: (checked: boolean) => {
                Config.config.previewIncludeOtherSegments = !checked;
                if (this.previewController.getState()) {
                    setStandalonePreviewActive(checked);
                }
                getRuleRuntime()?.observe();
                this.renderPanel();
            },
            onSubmitDraftsFinal: () => {
                void this.submitDrafts();
            },
            onSaveUsernameAndSubmit: (rawUsername: string) => {
                const trimmed = rawUsername.trim();
                if (!trimmed) {
                    showMessage(chrome.i18n.getMessage("usernameRequiredToSubmit"), "warning");
                    return;
                }
                this.setSubmitStatus("submitting");
                void setUsername(trimmed)
                    .then(async (saveResponse) => {
                        if (this.disposed) {
                            return;
                        }
                        if (!saveResponse.ok) {
                            this.setSubmitStatus("idle");
                            showMessage(getErrorMessage(saveResponse.status, saveResponse.responseText), "warning");
                            return;
                        }
                        this.usernamePromptOpen = false;
                        showMessage(chrome.i18n.getMessage("usernameSetSuccess"), "success");
                        this.setSubmitStatus("idle");
                        await this.submitDrafts();
                    })
                    .catch(() => {
                        if (!this.disposed) {
                            this.setSubmitStatus("idle");
                        }
                    });
            },
            onCancelUsernamePrompt: () => {
                this.usernamePromptOpen = false;
                this.renderPanel();
            },
        };
    }
}
