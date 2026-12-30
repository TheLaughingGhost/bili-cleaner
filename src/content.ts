import {
    registerVideoCleanerHiddenItemsProvider,
    scheduleHiddenCountUpdate,
    setupUiCleaner,
} from "./content/uiCleaner";
import { getRuleRuntime, isRuleEngineEnabled } from "./content/skipRules/bridge";
import { registerSkipRules } from "./content/skipRules/runtime";
import { recordSkippedSegments } from "./content/skipScheduler";
import Config from "./config";
import { createContentApp } from "./content/app";
import { CONTENT_EVENTS } from "./content/app/events";
import {
    assertNever,
    formatVideoSegmentTimeRange,
    HiddenPageItem,
    VideoSegmentAction,
} from "./content/cleanerCore";
import { registerPlayerUiLifecycle } from "./content/playerUi";
import { setupPageLoadingListener } from "./content/pageReadiness";
import {
    getPreviewBar,
    registerPreviewBarManager,
    removeDurationAfterSkip,
} from "./content/previewBarManager";
import {
    registerSegmentSubmission,
    resetSubmissionState,
    getSkipButtonControlBar,
} from "./content/segmentSubmission";
import { registerSkipUIManager } from "./content/skipUIManager";
import {
    contentState,
    getPageLoaded,
    syncContentStateStore,
} from "./content/state";
import {
    registerSkipScheduler,
    resetSchedulerState,
    resetSponsorSkipped,
} from "./content/skipScheduler";
import { registerSpeedUpManager, resetSpeedUpState } from "./content/speedUpManager";
import { resetDanmakuSkipState } from "./content/danmakuSkip";
import { setupMessageListener } from "./content/messageHandler";
import { addHotkeyListener } from "./content/hotkeyHandler";
import { registerVideoListeners } from "./content/videoListeners";
import { DynamicListener, CommentListener } from "./render/DynamicAndCommentSponsorBlock";
import { setMessageNotice } from "./render/MessageNotice";
import { checkPageForNewThumbnails, setupThumbnailListener } from "./thumbnail-utils/thumbnailManagement";
import {
    ActionType,
    CategorySkipOption,
    ChannelIDInfo,
    ChannelIDStatus,
    PageType,
    SponsorHideType,
} from "./types";
import { addCleanupListener, cleanPage } from "./utils/cleanup";
import { getPlayerSurfaces, observePlayerSurfaces } from "./player/PlayerSurface";
import contentStyles from "../public/content.css?raw";
import sharedStyles from "../public/shared.css?raw";
import { GenericUtils } from "./utils/genericUtils";
import { applyLanguagePreference } from "./utils/i18n";
import { logDebug, logUiLifecycle } from "./utils/logger";
import { injectScript } from "./utils/scriptInjector";
import {
    detectPageType,
    getPageType,
    getVideoID,
    setupVideoModule,
} from "./utils/video";

setupUiCleaner();

const app = createContentApp();
let lifecycleRegistered = false;

const VIDEO_CLEANER_BADGE_CONFIG_KEYS = new Set<string>([
    "disableSkipping",
    "categorySelections",
    "muteSegments",
    "fullVideoSegments",
]);

function resolveVideoSegmentAction(
    actionType: ActionType,
    skipOption: CategorySkipOption,
    allowMute: boolean
): VideoSegmentAction | null {
    if (skipOption === CategorySkipOption.Disabled) return null;
    switch (actionType) {
        case ActionType.Full:
            return "full";
        case ActionType.Poi:
            switch (skipOption) {
                case CategorySkipOption.AutoSkip:
                    return "poi-auto";
                case CategorySkipOption.ManualSkip:
                    return "poi-manual";
                case CategorySkipOption.ShowOverlay:
                    return "overlay";
                default:
                    return assertNever(skipOption);
            }
        case ActionType.Mute:
            return allowMute ? "mute" : "overlay";
        case ActionType.Skip:
            switch (skipOption) {
                case CategorySkipOption.AutoSkip:
                    return "auto-skip";
                case CategorySkipOption.ManualSkip:
                    return "manual-skip";
                case CategorySkipOption.ShowOverlay:
                    return "overlay";
                default:
                    return assertNever(skipOption);
            }
        default:
            return assertNever(actionType);
    }
}

function collectActiveVideoCleanerItems(): HiddenPageItem[] {
    const cfg = Config.config;
    if (!cfg || cfg.disableSkipping || contentState.channelWhitelisted || !getVideoID()) {
        return [];
    }
    const rawSegments = contentState.sponsorTimes;
    if (!Array.isArray(rawSegments) || rawSegments.length === 0) {
        return [];
    }

    const ruleEngineOn = isRuleEngineEnabled();
    const selections = Array.isArray(cfg.categorySelections) ? cfg.categorySelections : [];
    const allowMute = cfg.muteSegments !== false;
    const allowFull = cfg.fullVideoSegments !== false;

    const active = rawSegments
        .filter((seg) => {
            if (seg.hidden !== SponsorHideType.Visible) return false;
            if (ruleEngineOn && getRuleRuntime().isExcluded(seg.UUID)) return false;
            if (seg.actionType === ActionType.Full && !allowFull) return false;
            return true;
        })
        .slice()
        .sort((a, b) => (a.segment[0] ?? 0) - (b.segment[0] ?? 0));

    const items: HiddenPageItem[] = [];
    for (let i = 0; i < active.length; i++) {
        const seg = active[i];
        const selection = selections.find((entry) => entry.name === seg.category);
        if (!selection) continue;
        const segmentAction = resolveVideoSegmentAction(seg.actionType, selection.option, allowMute);
        if (!segmentAction) continue;
        const segmentTimeRange = formatVideoSegmentTimeRange(seg.segment, segmentAction);
        const item: HiddenPageItem = {
            id: `segment-${seg.UUID || i}`,
            kind: "segment",
            reason: "video-segment",
            label: segmentTimeRange,
            segmentCategory: seg.category,
            segmentAction,
        };
        if (segmentTimeRange) {
            item.segmentTimeRange = segmentTimeRange;
        }
        items.push(item);
    }
    return items;
}

setupPageLoadingListener();
contentState.pageType = detectPageType();
contentState.pageUrl = document.URL;
syncContentStateStore("content.bootstrap");

if (getPageType() === PageType.Unsupported || getPageType() === PageType.Live) {
    logDebug(`Skipping content initialization on unsupported page: ${window.location.href}`);
} else {
    if (chrome.runtime.getManifest().manifest_version === 2) {
        injectScript(chrome.runtime.getURL("js/document.js"));
    }
    void Config.ready
        .then(async () => {
            await applyLanguagePreference(Config.config?.language);
            Config.configSyncListeners.push((changes) => {
                if ("language" in changes) {
                    void applyLanguagePreference(Config.config?.language);
                }
            });
            init();
        })
        .catch(error => console.error("[SponsorBlock] Content initialization failed", error));
}



function init(): void {
    cleanPage();
    addCleanupListener(observePlayerSurfaces(surface => surface.mountStyles(contentStyles + "\n" + sharedStyles)));
    registerVideoCleanerHiddenItemsProvider(collectActiveVideoCleanerItems);
    addCleanupListener(() => registerVideoCleanerHiddenItemsProvider(null));
    logUiLifecycle("content", "state", {
        action: "init",
        pageType: getPageType(),
        pageLoaded: getPageLoaded(),
        controls: document.querySelector(".bpx-player-control-bottom-right"),
        progress: document.querySelector(".bpx-player-progress-schedule"),
    });

    if (!lifecycleRegistered) {
        lifecycleRegistered = true;
        app.bus.on(CONTENT_EVENTS.VIDEO_RESET_REQUESTED, () => {
            resetValues();
            scheduleHiddenCountUpdate();
        });
        app.bus.on(CONTENT_EVENTS.VIDEO_ID_CHANGED, () => {
            void videoIDChange();
            scheduleHiddenCountUpdate();
        });
        app.bus.on(CONTENT_EVENTS.SEGMENTS_LOADED, () => {
            scheduleHiddenCountUpdate();
        });
        app.bus.on(CONTENT_EVENTS.SEGMENT_UPDATED, () => {
            scheduleHiddenCountUpdate();
        });
        app.bus.on(CONTENT_EVENTS.CONFIG_CHANGED, ({ changes }) => {
            if (Object.keys(changes).some((key) => VIDEO_CLEANER_BADGE_CONFIG_KEYS.has(key))) {
                scheduleHiddenCountUpdate();
            }
        });
        app.bus.on(CONTENT_EVENTS.PAGE_CONTEXT_CHANGED, ({ pageType, url }) => {
            contentState.pageType = pageType;
            contentState.pageUrl = url;
            checkPageForNewThumbnails();
        });
        app.bus.on(CONTENT_EVENTS.VIDEO_CHANNEL_RESOLVED, ({ channelIDInfo }) => {
            void channelIDChange(channelIDInfo);
        });
        app.bus.on(CONTENT_EVENTS.CHANNEL_WHITELIST_CHANGED, ({ videoID, whitelisted, reason }) => {
            scheduleHiddenCountUpdate();
            if (videoID !== getVideoID()) {
                return;
            }

            if (reason === "popupToggle") {
                void app.commands.execute("segments/lookup", {});
                return;
            }

            if (reason === "channelResolved" && whitelisted && Config.config.forceChannelCheck && contentState.sponsorTimes?.length > 0) {
                void app.commands.execute("skip/checkStartSponsors", undefined);
            }
        });

    }

    registerPreviewBarManager();
    registerSegmentSubmission();
    registerSkipUIManager();
    registerSkipRules({
        stopLegacy: () => { resetSchedulerState(true); resetSpeedUpState(); },
        startLegacy: () => { void app.commands.execute("skip/startSchedule", { includeIntersectingSegments: true }); },
        record: (segments, saved) => recordSkippedSegments(segments, () => saved, true),
    });
    registerSkipScheduler();
    registerSpeedUpManager();
    app.commands.register("config/applyCategoryColors", () => setCategoryColorCSSVariables());

    setCategoryColorCSSVariables();

    if (
        [PageType.Dynamic, PageType.Channel].includes(detectPageType()) &&
        (Config.config.dynamicAndCommentSponsorBlocker && Config.config.dynamicSponsorBlock)
    ) {
        DynamicListener();
    }

    if (
        [PageType.Video, PageType.List, PageType.Dynamic, PageType.Channel, PageType.Opus, PageType.Festival].includes(getPageType()) &&
        (Config.config.dynamicAndCommentSponsorBlocker && Config.config.commentSponsorBlock)
    ) {
        CommentListener();
    }

    registerVideoListeners();
    registerPlayerUiLifecycle();

    setupVideoModule();

    setupThumbnailListener();

    void setMessageNotice().catch(() => undefined);

    addHotkeyListener();
    setupMessageListener();
}

function resetValues() {
    resetSchedulerState(true);
    resetSpeedUpState();
    resetSubmissionState();
    resetDanmakuSkipState();

    contentState.previewedSegment = false;
    contentState.sponsorTimes = [];
    contentState.rawSegments = undefined;
    contentState.sponsorTimesSubmitting = [];
    resetSponsorSkipped();
    contentState.lastResponseStatus = 0;
    contentState.shownSegmentFailedToFetchWarning = false;

    contentState.videoInfo = null;
    contentState.channelWhitelisted = false;
    contentState.lockedCategories = [];

    if (getPreviewBar() !== null) {
        getPreviewBar().clear();
    }

    removeDurationAfterSkip();
    contentState.sponsorDataFound = false;

    if (contentState.switchingVideos === null) {
        contentState.switchingVideos = false;
    } else {
        contentState.switchingVideos = true;
        logDebug("Setting switching videos to true (reset data)");
    }

    app.ui.patchState({
        selectedSegment: null,
        lastPreviewBarUpdate: null,
    });

    getSkipButtonControlBar()?.disable();

    void app.commands.execute("skip/closeNotices", { includeAdvance: true });

    contentState.activeSkipKeybindElement = null;

    syncContentStateStore("content.resetValues");
}

async function videoIDChange(): Promise<void> {
    logUiLifecycle("content", "wait", {
        action: "videoIDChange",
        videoID: getVideoID(),
        previewBarPresent: getPreviewBar() !== null,
        controls: document.querySelector(".bpx-player-control-bottom-right"),
        progress: document.querySelector(".bpx-player-progress-schedule"),
    });

    chrome.runtime.sendMessage({
        message: "videoChanged",
        videoID: getVideoID(),
        whitelisted: contentState.channelWhitelisted,
    });

    void app.commands.execute("segments/lookup", { keepOldSubmissions: false });
    checkPageForNewThumbnails();

    void app.commands.execute("segments/updateSubmitting", { getFromConfig: true });

    if (
        [PageType.Video, PageType.List, PageType.Dynamic, PageType.Channel, PageType.Opus, PageType.Festival].includes(getPageType()) &&
        (Config.config.dynamicAndCommentSponsorBlocker && Config.config.commentSponsorBlock)
    ) {
        CommentListener();
    }
}

async function channelIDChange(channelIDInfo: ChannelIDInfo) {
    const whitelistedChannels = Config.config.whitelistedChannels;

    if (
        whitelistedChannels != undefined &&
        channelIDInfo.status === ChannelIDStatus.Found &&
        whitelistedChannels.some((ch) => ch.id === channelIDInfo.id)
    ) {
        contentState.channelWhitelisted = true;
        syncContentStateStore("content.channelIDChange");
        app.bus.emit(
            CONTENT_EVENTS.CHANNEL_WHITELIST_CHANGED,
            {
                videoID: getVideoID(),
                whitelisted: true,
                reason: "channelResolved",
            },
            { source: "content.channelIDChange" }
        );
    }
}

function setCategoryColorCSSVariables() {
    let css = ":root {";
    const entries = Object.entries(Config.config.barTypes ?? {}).concat(
        Object.entries(Config.config.dynamicSponsorTypes ?? {})
    );
    for (const [category, config] of entries) {
        if (!config || typeof config.color !== "string") continue;
        css += `--sb-category-${category}: ${config.color};`;
        css += `--darkreader-bg--sb-category-${category}: ${config.color};`;

        const luminance = GenericUtils.getLuminance(config.color);
        css += `--sb-category-text-${category}: ${luminance > 128 ? "black" : "white"};`;
        css += `--darkreader-text--sb-category-text-${category}: ${luminance > 128 ? "black" : "white"};`;
    }
    css += "}";

    for (const surface of getPlayerSurfaces()) {
        const doc = surface.document;
        let style = doc.getElementById("sbCategoryColorStyle");
        if (!style) {
            style = doc.createElement("style");
            style.id = "sbCategoryColorStyle";
            (doc.head || doc.documentElement).appendChild(style);
        }
        style.textContent = css;
    }
}
