import { isCommunityStats } from "./contributions/communityModel";
import { contributionValidator } from "./contributions/model";
import Config from "./config";
import { reportCidReplacement } from "./requests/background/cidReplacement";
import { checkSponsorRegexConfigUpdate } from "./requests/background/sponsorRegexConfigUpdate";
import { callAPI, serverRouter } from "./requests/background-request-proxy";
import { clearAllCacheBackground, segmentsCache, videoLabelCache } from "./requests/background/backgroundCache";
import { getSegmentsBackground } from "./requests/background/segmentRequest";
import {
    getCreatorTypesByIdsBackground,
    submitCreatorTypesBackground,
    voteCreatorTypeBackground,
} from "./requests/background/creatorTypeRequest";
import { getVideoLabelBackground } from "./requests/background/videoLabelRequest";
import { submitVote } from "./requests/background/voteRequest";
import { CacheStats, NewVideoID } from "./types";
import { applyTabHiddenCountBadge, normalizeHiddenCount } from "./utils/badge";
import { chromeP } from "./utils/browserApi";
import { getHash } from "./utils/hash";
import { generateUserID } from "./utils/setup";
import { setupTabUpdates } from "./utils/tab-updates";
import { syncPaidChargingUpsBackground } from "./utils/paidChargingSync";
import { shouldTriggerWhatsNew } from "./utils/whatsNewCore";
import { createMainWorldScriptEnsurer } from "./utils/mainWorldScript";

const popupPort: Record<string, chrome.runtime.Port> = {};

setupBackgroundRequestProxy();
setupTabUpdates(Config);

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === "loading") {
        applyTabHiddenCountBadge(tabId, 0);
    }
});

void Config.ready
    .then(() => {
        void checkSponsorRegexConfigUpdate().catch((error) => console.warn("[BSB] OTA config check failed", error));
        void syncPaidChargingUpsBackground(false).catch((error) =>
            console.warn("[BSB] Paid charging sync failed", error)
        );
    })
    .catch((error) => console.warn("[BSB] Config initialization failed", error));

// Dynamic MAIN-world injection supports Chromium 102+, unlike the static manifest entry (111+).
const MAIN_WORLD_DOCUMENT_SCRIPT: chrome.scripting.RegisteredContentScript = {
    id: "bsb-document-main",
    js: ["js/document.js"],
    matches: ["https://*.bilibili.com/*"],
    excludeMatches: ["https://live.bilibili.com/*"],
    allFrames: true,
    runAt: "document_start",
    world: "MAIN",
    persistAcrossSessions: true,
};

const ensureMainWorldDocumentScript = createMainWorldScriptEnsurer(() => {
    if (
        chrome.runtime.getManifest().manifest_version !== 3 ||
        !chrome.scripting?.getRegisteredContentScripts ||
        !chrome.scripting?.registerContentScripts ||
        !chrome.scripting?.updateContentScripts
    ) {
        return null;
    }
    return {
        getRegisteredContentScripts: (filter) => chrome.scripting.getRegisteredContentScripts(filter),
        registerContentScripts: (scripts) => chrome.scripting.registerContentScripts(scripts),
        updateContentScripts: (scripts) => chrome.scripting.updateContentScripts(scripts),
    };
}, MAIN_WORLD_DOCUMENT_SCRIPT);

async function injectMainWorldIntoOpenTabs(): Promise<void> {
    if (chrome.runtime.getManifest().manifest_version !== 3 || !chrome.scripting?.executeScript) {
        return;
    }
    const tabs = await chromeP.tabs.query({ url: ["https://*.bilibili.com/*"] }).catch(() => []);
    for (const tab of tabs) {
        if (tab.id === undefined || !tab.url) {
            continue;
        }
        if (tab.url.startsWith("https://live.bilibili.com/")) {
            continue;
        }
        await chrome.scripting
            .executeScript({
                target: { tabId: tab.id, allFrames: true },
                files: ["js/document.js"],
                world: "MAIN",
            })
            .catch(() => undefined);
    }
}

void ensureMainWorldDocumentScript().catch((error) => console.error("[BSB] Failed to register page script", error));

chrome.runtime.onMessage.addListener(function (request, sender, callback) {
    switch (request.message) {
        case "openConfig":
            chrome.tabs.create({
                url: chrome.runtime.getURL("options/options.html" + (request.hash ? "#" + request.hash : "")),
            });
            return false;
        case "openHelp":
            chrome.tabs.create({ url: chrome.runtime.getURL("help/index.html") });
            return false;
        case "openWhatsNew":
            chrome.tabs.create({ url: chrome.runtime.getURL("whats-new/index.html") });
            return false;
        case "openPage":
            chrome.tabs.create({ url: chrome.runtime.getURL(request.url) });
            return false;
        case "tabs": {
            chrome.tabs.query(
                {
                    active: true,
                    currentWindow: true,
                },
                (tabs) => {
                    const tabId = tabs?.[0]?.id;
                    if (tabId === undefined) {
                        callback(undefined);
                        return;
                    }
                    chrome.tabs.sendMessage(tabId, request.data, (response) => {
                        void chrome.runtime?.lastError;
                        callback(response);
                    });
                }
            );
            return true;
        }
        case "time":
        case "infoUpdated":
        case "videoChanged":
            if (sender.tab?.id !== undefined) {
                try {
                    popupPort[sender.tab.id]?.postMessage(request);
                } catch {
                    // This can happen if the popup is closed
                }
            }
            return false;
        case "updateHiddenCount":
            if (sender.tab?.id !== undefined && (sender.frameId === undefined || sender.frameId === 0)) {
                const count = normalizeHiddenCount(request.count);
                applyTabHiddenCountBadge(sender.tab.id, count);
                try {
                    popupPort[sender.tab.id]?.postMessage({ message: "hiddenItemsUpdated", count });
                } catch {
                    // Ignore when popup port is closed
                }
            }
            return false;
        default:
            return false;
    }
});

chrome.runtime.onConnect.addListener((port) => {
    if (port.name === "popup") {
        chrome.tabs.query(
            {
                active: true,
                currentWindow: true,
            },
            (tabs) => {
                const tabId = tabs?.[0]?.id;
                if (tabId === undefined) {
                    return;
                }
                popupPort[tabId] = port;
                port.onDisconnect.addListener(() => {
                    if (popupPort[tabId] === port) {
                        delete popupPort[tabId];
                    }
                });
            }
        );
    }
});

async function handleInstalledWhatsNew(details: chrome.runtime.InstalledDetails): Promise<void> {
    await Config.ready;
    if (!Config.local) {
        return;
    }

    const currentVersion = chrome.runtime.getManifest().version;
    if (details.reason === "install") {
        Config.local.lastSeenWhatsNewVersion = currentVersion;
        Config.local.pendingWhatsNewVersion = null;
        return;
    }

    const pendingVersion = shouldTriggerWhatsNew(
        details,
        currentVersion,
        Config.local.lastSeenWhatsNewVersion
    );
    if (pendingVersion) {
        Config.local.pendingWhatsNewVersion = pendingVersion;
    }
}

// Open welcome page on first install
chrome.runtime.onInstalled.addListener(function (details) {
    void ensureMainWorldDocumentScript()
        .then(() => injectMainWorldIntoOpenTabs())
        .catch((error) => console.error("[BSB] Failed to initialize page script on install", error));

    void handleInstalledWhatsNew(details).catch((error) =>
        console.warn("[BSB] Failed to record What's New update state", error)
    );

    // Allow config sync to settle before checking first-install state (required on Firefox)
    setTimeout(async () => {
        const userID = Config.config.userID;

        if (!userID && !Config.local.alreadyInstalled) {
            chrome.tabs.create({ url: chrome.runtime.getURL("/help/index.html") });

            const newUserID = generateUserID();
            Config.config.userID = newUserID;
            Config.local.alreadyInstalled = true;
        }
    }, 1500);
});

function setupBackgroundRequestProxy() {
    chrome.runtime.onMessage.addListener((request, sender, callback) => {
        if (request.message === "checkSponsorRegexConfigUpdate") {
            checkSponsorRegexConfigUpdate(true).then(callback).catch(() => callback({ status: "failed" }));
            return true;
        }
        if (request.message === "syncPaidChargingUps") {
            syncPaidChargingUpsBackground(Boolean(request.force))
                .then(callback)
                .catch((error: unknown) => {
                    callback({
                        ok: false,
                        skipped: false,
                        status: "error",
                        entries: [],
                        syncState: {
                            status: "error",
                            lastSyncedAt: Date.now(),
                            error: error instanceof Error ? error.message : "Failed to sync paid creators.",
                            totalCount: 0,
                        },
                        error: error instanceof Error ? error.message : "Failed to sync paid creators.",
                    });
                });
            return true;
        }
        if (request.message === "reportCidReplacement") {
            reportCidReplacement(request.candidates).then(callback).catch(() => callback({ migrated: false }));
            return true;
        }
        if (request.message === "sendRequest") {
            const contributionRequest = request.type === "GET" && ["/api/contributionStats", "/api/communityStats"].includes(request.endpoint);
            const apiRequest = contributionRequest
                ? callAPI(request.type, request.endpoint, request.data, false, request.headers, {
                    retry: true, recordFailure: false, switchOnRetrySuccess: false,
                    timeoutMs: 5000, maxResponseBytes: 128 * 1024,
                    validateResponse: response => {
                        if (response.status !== 200) return true;
                        try {
                            const data: unknown = JSON.parse(response.responseText);
                            if (request.endpoint === "/api/communityStats") return isCommunityStats(data);
                            const validate = contributionValidator(request.data?.fields);
                            return validate(data, request.data?.publicUserID, Number(request.data?.year));
                        } catch {
                            return false;
                        }
                    },
                })
                : callAPI(request.type, request.endpoint, request.data, false, request.headers);
            apiRequest.then(callback)
                .catch(() => {
                    callback({ responseText: "", status: -1, ok: false });
                });
            return true;
        }

        if (request.message === "getHash") {
            getHash(request.value, request.times)
                .then(callback)
                .catch((e) => {
                    callback({ error: e?.message });
                });
            return true;
        }

        if (request.message === "getServerStatus") {
            serverRouter
                .getStatus()
                .then(callback)
                .catch(() => callback({ activeAddress: "", nodes: [] }));
            return true;
        }

        if (request.message === "probeServerNode") {
            serverRouter
                .probe(request.address)
                .then(callback)
                .catch(() => callback({ activeAddress: "", nodes: [] }));
            return true;
        }

        if (request.message === "checkServerAddress") {
            serverRouter
                .checkAddress(request.address)
                .then(callback)
                .catch(() => callback({ address: request.address, healthState: "open" }));
            return true;
        }

        // ============ Request Handlers ============
        if (request.message === "getVideoLabel") {
            getVideoLabelBackground(request.videoID as NewVideoID, Boolean(request.refreshCache))
                .then((category) => callback({ category }))
                .catch(() => callback({ category: null }));
            return true;
        }

        if (request.message === "getSegments") {
            getSegmentsBackground(
                request.videoID as NewVideoID,
                Boolean(request.ignoreCache)
            )
                .then((response) => callback({ response }))
                .catch(() => callback({ response: { segments: null, status: -1 } }));
            return true;
        }

        if (request.message === "submitVote") {
            submitVote(request.type, request.UUID, request.category).then(callback);
            return true;
        }

        if (request.message === "getCreatorTypes") {
            const creatorIds = Array.isArray(request.creatorIds) ? request.creatorIds : [];
            getCreatorTypesByIdsBackground(creatorIds, Boolean(request.ignoreCache))
                .then((creators) => callback({ creators }))
                .catch(() => callback({ creators: {} }));
            return true;
        }

        if (request.message === "submitCreatorTypes") {
            submitCreatorTypesBackground({
                creatorId: request.creatorId,
                creatorName: request.creatorName,
                types: request.types,
                note: request.note,
            })
                .then(callback)
                .catch((error: unknown) =>
                    callback({
                        ok: false,
                        status: -1,
                        error: error instanceof Error ? error.message : "Failed to submit creator types",
                        marks: [],
                    })
                );
            return true;
        }

        if (request.message === "voteCreatorType") {
            voteCreatorTypeBackground({
                markId: request.markId,
                creatorId: request.creatorId,
                creatorType: request.creatorType,
                voteType: request.voteType,
            })
                .then(callback)
                .catch((error: unknown) =>
                    callback({
                        ok: false,
                        status: -1,
                        error: error instanceof Error ? error.message : "Failed to vote on creator type",
                    })
                );
            return true;
        }

        // ============ Cache Management Handlers ============
        if (request.message === "getCacheStats") {
            getCacheStatsBackground()
                .then((stats) => callback({ stats }))
                .catch(() => callback({ stats: null }));
            return true;
        }

        if (request.message === "clearAllCache") {
            clearAllCacheBackground()
                .then(() => callback({ ok: true }))
                .catch((error: Error) => callback({ ok: false, error: error.message }));
            return true;
        }

        return false;
    });
}

/**
 * Get cache statistics for segments and video labels caches
 */
async function getCacheStatsBackground(): Promise<{ segments: CacheStats; videoLabels: CacheStats }> {
    const segmentStats = segmentsCache.getCacheStats();
    const videoLabelStats = videoLabelCache.getCacheStats();

    return {
        segments: segmentStats,
        videoLabels: videoLabelStats,
    };
}
