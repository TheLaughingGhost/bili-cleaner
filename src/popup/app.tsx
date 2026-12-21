import { ConfigProvider, message, theme } from "antd";
import * as React from "react";
import Config from "../config";
import { StorageChangesObject } from "../config/config";
import { IsChannelWhitelistedResponse, IsInfoFoundMessageResponse, Message, PopupMessage } from "../messageTypes";
import { NewVideoID, SponsorTime } from "../types";
import { waitFor } from "../utils/index";
import {
    applyThemeToDocument,
    EffectiveTheme,
    persistThemeModeHint,
    readThemeModeHint,
    resolveEffectiveTheme,
    subscribeSystemTheme,
} from "../utils/theme";
import ChargingFilterBox, { ChargingFilterBoxHandle } from "./ChargingFilterBox";
import ControlMenu from "./ControlMenu";
import HiddenItemsBox, { HiddenItemsBoxHandle } from "./HiddenItemsBox";
import PopupFooter from "./PopupFooter";
import { MessageHandler } from "./PopupMessageHandler";
import SubmitBox from "./SubmitBox";
import VideoInfo from "./VideoInfo/VideoInfo";

function app() {
    const videoInfoRef = React.createRef<VideoInfo>();
    const controlMenuRef = React.createRef<ControlMenu>();
    const submitBoxRef = React.createRef<SubmitBox>();
    const chargingFilterRef = React.createRef<ChargingFilterBoxHandle>();
    const hiddenItemsRef = React.useRef<HiddenItemsBoxHandle>(null);

    const [messageApi, messageContextHolder] = message.useMessage();
    const [effectiveTheme, setEffectiveTheme] = React.useState<EffectiveTheme>(() => {
        const mode = Config.config?.themeMode ?? readThemeModeHint() ?? "system";
        const resolved = resolveEffectiveTheme(mode, Config.config?.darkMode);
        applyThemeToDocument(resolved);
        return resolved;
    });

    React.useEffect(() => {
        const syncTheme = (changes?: StorageChangesObject) => {
            if (changes && "language" in changes) {
                window.location.reload();
                return;
            }
            const mode = Config.config?.themeMode ?? readThemeModeHint() ?? "system";
            if (Config.config) {
                persistThemeModeHint(Config.config.themeMode, Config.config.darkMode);
            }
            const resolved = resolveEffectiveTheme(mode, Config.config?.darkMode);
            applyThemeToDocument(resolved);
            setEffectiveTheme(resolved);
        };
        syncTheme();
        Config.configSyncListeners.push(syncTheme);
        const unsub = subscribeSystemTheme(() => syncTheme());
        return () => {
            const idx = Config.configSyncListeners.indexOf(syncTheme);
            if (idx >= 0) Config.configSyncListeners.splice(idx, 1);
            unsub();
        };
    }, []);

    const isEmbed = window !== window.top;

    const messageHandler = new MessageHandler();
    let port: chrome.runtime.Port = null;

    // Forward click events
    if (isEmbed) {
        document.addEventListener("keydown", (e) => {
            const target = e.target as HTMLElement;
            if (
                target.tagName === "INPUT" ||
                target.tagName === "TEXTAREA" ||
                e.key === "ArrowUp" ||
                e.key === "ArrowDown"
            ) {
                return;
            }

            if (e.key === " ") {
                // No scrolling
                e.preventDefault();
            }

            sendTabMessage({
                message: "keydown",
                key: e.key,
                keyCode: e.keyCode,
                code: e.code,
                which: e.which,
                shiftKey: e.shiftKey,
                ctrlKey: e.ctrlKey,
                altKey: e.altKey,
                metaKey: e.metaKey,
            });
        });
    }

    getSegmentsFromContentScript(false);

    if (!Config.configSyncListeners.includes(contentConfigUpdateListener)) {
        Config.configSyncListeners.push(contentConfigUpdateListener);
    }

    setupComPort();

    // For loading video info from the page
    let loadRetryCount = 0;
    function onTabs(tabs, updating: boolean): void {
        if (!tabs?.[0]?.id) {
            displayNoVideo();
            return;
        }
        messageHandler.sendMessage(tabs[0].id, { message: "getVideoID" }, function (result) {
            if (result !== undefined && result.videoID) {
                setCurrentVideoID(result.videoID);
                loadTabData(tabs, updating);
            } else {
                // Handle error if it exists
                chrome.runtime.lastError;

                // This isn't a Bilibili video then, or at least the content script is not loaded
                displayNoVideo();

                // Try again in some time if a failure
                loadRetryCount++;
                if (loadRetryCount < 6) {
                    setTimeout(() => getSegmentsFromContentScript(false), 100 * loadRetryCount);
                }
            }
        });
    }

    async function loadTabData(tabs, updating: boolean): Promise<void> {
        await waitFor(() => Config.config !== null, 5000, 10);
        updateUnsubmittedSegments();

        messageHandler.sendMessage(tabs[0].id, { message: "isInfoFound", updating }, infoFound);
    }

    function getSegmentsFromContentScript(updating: boolean): void {
        messageHandler.query({ active: true, currentWindow: true }, (tabs) => onTabs(tabs, updating));
    }

    async function infoFound(request: IsInfoFoundMessageResponse) {
        // End any loading animation
        videoInfoRef.current.stopLoading();

        if (chrome.runtime.lastError || request.found == undefined) {
            // This page doesn't have the injected content script, or at least not yet
            // or if request is undefined, then the page currently being browsed is not Bilibili
            displayNoVideo();
            return;
        }

        // show control menus
        submitBoxRef.current?.showSubmitBox();
        controlMenuRef.current.setState({ hasVideo: true });

        displayDownloadedSponsorTimes(request.sponsorTimes ?? [], request.time);
        if (request.found) {
            videoInfoRef.current.displayVideoWithMessage();
        } else if (request.status == 404 || request.status == 200) {
            videoInfoRef.current.displayVideoWithMessage(chrome.i18n.getMessage("sponsor404"));
        } else {
            if (request.status) {
                videoInfoRef.current.displayVideoWithMessage(
                    chrome.i18n.getMessage("connectionError") + request.status
                );
            } else {
                videoInfoRef.current.displayVideoWithMessage(chrome.i18n.getMessage("segmentsStillLoading"));
            }
        }

        // update whitelist status
        const response = (await sendTabMessageAsync({
            message: "isChannelWhitelisted",
        })) as IsChannelWhitelistedResponse;
        controlMenuRef.current.setState({ hasWhiteListed: response.value });
    }

    //display the video times from the array at the top, in a different section
    function displayDownloadedSponsorTimes(sponsorTimes: SponsorTime[], time: number) {
        videoInfoRef.current.displayDownloadedSponsorTimes(sponsorTimes, time);
    }

    /** this is not a Bilibili video page */
    function displayNoVideo() {
        videoInfoRef.current.displayNoVideo();
        submitBoxRef.current?.hideSubmitBox();
    }

    /** Update Unsubmitted Segments when Config changes */
    function updateUnsubmittedSegments() {
        submitBoxRef.current?.updateUnsubmittedSegments();
    }

    function setCurrentVideoID(videoID: NewVideoID) {
        submitBoxRef.current?.setState({ currentVideoID: videoID });
    }

    function startLoadingAnimation() {
        videoInfoRef.current.startLoading();
    }

    function updateCurrentTime(currentTime: number) {
        videoInfoRef.current.setState({ currentTime: currentTime });
    }

    function copyToClipboard(text: string): void {
        if (!isEmbed) {
            window.navigator.clipboard.writeText(text);
        } else {
            sendTabMessage({
                message: "copyToClipboard",
                text,
            });
        }
    }

    function openOptionsAt(location: string) {
        chrome.runtime.sendMessage({ message: "openConfig", hash: location });
    }

    function sendTabMessage(data: Message, callback?) {
        messageHandler.query(
            {
                active: true,
                currentWindow: true,
            },
            (tabs) => {
                if (!tabs?.[0]?.id) {
                    callback?.(undefined);
                    return;
                }
                messageHandler.sendMessage(tabs[0].id, data, callback);
            }
        );
    }

    function sendTabMessageAsync(data: Message): Promise<unknown> {
        return new Promise((resolve) => sendTabMessage(data, (response) => resolve(response)));
    }

    // TODO: the method is never triggered. Because the listener is not listening changes of child properties.
    function contentConfigUpdateListener(changes: StorageChangesObject) {
        for (const key in changes) {
            switch (key) {
                case "unsubmittedSegments":
                    updateUnsubmittedSegments();
                    break;
            }
        }
    }

    function setupComPort(): void {
        port = chrome.runtime.connect({ name: "popup" });
        port.onDisconnect.addListener(() => setupComPort());
        port.onMessage.addListener((msg) => onMessage(msg));
    }

    function onMessage(msg: PopupMessage) {
        switch (msg.message) {
            case "time":
                updateCurrentTime(msg.time);
                break;
            case "infoUpdated":
                infoFound(msg);
                chargingFilterRef.current?.refreshUploader();
                hiddenItemsRef.current?.refresh();
                break;
            case "videoChanged":
                setCurrentVideoID(msg.videoID);
                updateUnsubmittedSegments();
                controlMenuRef.current.setState({ hasWhiteListed: msg.whitelisted });
                chargingFilterRef.current?.refreshUploader();
                hiddenItemsRef.current?.refresh();

                // Clear segments list & start loading animation
                // We'll get a ping once they're loaded
                startLoadingAnimation();
                displayDownloadedSponsorTimes([], 0);
                break;
            case "hiddenItemsUpdated":
                hiddenItemsRef.current?.refresh();
                break;
        }
    }

    return (
        <ConfigProvider
            theme={{
                algorithm: effectiveTheme === "dark" ? theme.darkAlgorithm : theme.defaultAlgorithm,
                token: {
                    colorPrimary: effectiveTheme === "dark" ? "#00a1d6" : "#0284c7",
                },
            }}
        >
            {messageContextHolder}
            <div id="sponsorblockPopup" className="sponsorBlockPageBody sb-preload">
                <header className={"sbPopupHeader" + (Config.config.cleanPopup ? " is-compact" : "")}>
                    {!Config.config.cleanPopup ? (
                        <div className="sbPopupBrand">
                            <img
                                src="icons/IconSponsorBlocker.svg"
                                alt="Bili-Cleaner"
                                width="24"
                                height="24"
                                id="sponsorBlockPopupLogo"
                            />
                            <h1 className="u-mZ sbPopupBrandTitle">{chrome.i18n.getMessage("fullName")}</h1>
                        </div>
                    ) : (
                        <span className="sbPopupBrandSpacer" />
                    )}

                    <div className="sbPopupHeaderActions">
                        <ControlMenu
                            ref={controlMenuRef}
                            messageApi={messageApi}
                            openOptionsAt={openOptionsAt}
                            sendTabMessage={sendTabMessage}
                            sendTabMessageAsync={sendTabMessageAsync}
                        />
                        {isEmbed && (
                            <button
                                type="button"
                                title={chrome.i18n.getMessage("closePopup")}
                                aria-label={chrome.i18n.getMessage("closePopup")}
                                className="sbHeaderIconBtn sbCloseButton"
                                onClick={() => sendTabMessage({ message: "closePopup" })}
                            >
                                <svg
                                    viewBox="0 0 16 16"
                                    width="13"
                                    height="13"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                    strokeLinecap="round"
                                    aria-hidden="true"
                                >
                                    <path d="M4 4l8 8M12 4l-8 8" />
                                </svg>
                            </button>
                        )}
                    </div>
                </header>

                <main className="sbPopupContent">
                    <HiddenItemsBox ref={hiddenItemsRef} sendTabMessage={sendTabMessage} />

                    <ChargingFilterBox
                        ref={chargingFilterRef}
                        sendTabMessage={sendTabMessage}
                        openOptionsAt={openOptionsAt}
                    />

                    <VideoInfo
                        ref={videoInfoRef}
                        messageApi={messageApi}
                        sendTabMessage={sendTabMessage}
                        sendTabMessageAsync={sendTabMessageAsync}
                        copyToClipboard={copyToClipboard}
                    />

                    {/* <!-- Submit box --> */}
                    {!Config.config.cleanPopup && (
                        <SubmitBox
                            ref={submitBoxRef}
                            sendTabMessage={sendTabMessage}
                            sendTabMessageAsync={sendTabMessageAsync}
                        />
                    )}
                </main>

                {!Config.config.cleanPopup && <PopupFooter />}
            </div>
        </ConfigProvider>
    );
}

export default app;
