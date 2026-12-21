import { Button } from "antd";
import { MessageInstance } from "antd/es/message/interface";
import * as React from "react";
import { RefreshIcon } from "../../components/icon/refresh";
import Config from "../../config";
import { Message } from "../../messageTypes";
import { SponsorTime } from "../../types";
import { exportTimes } from "../../utils/exporter";
import PopupSegment from "./PopupSegment";

const BUTTON_REFRESH_DURATION = 349;

interface VideoInfoProps {
    messageApi: MessageInstance;
    sendTabMessage: (data: Message, callback?) => void;
    sendTabMessageAsync: (data: Message) => Promise<unknown>;
    copyToClipboard: (text: string) => void;
}

interface VideoInfoState {
    loading: boolean;
    videoFound: boolean;
    loadedMessage: string;
    importInputOpen: boolean;
    downloadedTimes: SponsorTime[];
    currentTime: number;
}

class VideoInfo extends React.Component<VideoInfoProps, VideoInfoState> {
    constructor(props: VideoInfoProps) {
        super(props);
        this.state = {
            loading: true,
            videoFound: false,
            loadedMessage: chrome.i18n.getMessage("sponsorFound"),
            importInputOpen: false,

            downloadedTimes: [],
            currentTime: 0,
        };
    }

    private importTextRef = React.createRef<HTMLTextAreaElement>();
    private stopLoadingTimeout;
    private lastStartLoadingTime = performance.now();

    startLoading() {
        this.setState((prev) => ({...prev, loading: true}));
        this.lastStartLoadingTime = performance.now();
        if (this.stopLoadingTimeout) {
            clearTimeout(this.stopLoadingTimeout);
        }
    }

    stopLoading() {
        const timeSinceStart = performance.now() - this.lastStartLoadingTime;
        if (timeSinceStart < BUTTON_REFRESH_DURATION) {
            this.stopLoadingTimeout = setTimeout(() => {
                this.setState((prev) => ({...prev, loading: false}));
                this.stopLoadingTimeout = null;
            }, BUTTON_REFRESH_DURATION - timeSinceStart);
        } else {
            this.setState((prev) => ({...prev, loading: false}));
        }
    }

    displayNoVideo() {
        this.setState(prev => ({...prev, videoFound: false}));
        this.stopLoading();
    }

    displayVideoWithMessage(message: string = chrome.i18n.getMessage("sponsorFound")) {
        // ID
        this.setState(prev => ({...prev, videoFound: true, loadedMessage: message}));
        this.stopLoading();
    }

    async refreshSegments() {
        this.startLoading();
        const raw = await this.props.sendTabMessageAsync({
            message: "refreshSegments",
        });
        const hasVideo =
            Boolean(raw && typeof raw === "object" && "hasVideo" in raw && raw.hasVideo === true);

        if (!hasVideo) {
            this.displayNoVideo();
        }
    }

    private showExport() {
        return this.state.downloadedTimes?.length > 0;
    }

    private toggleImportInput() {
        this.setState(prev => ({...prev, importInputOpen: !this.state.importInputOpen}));
    }

    private async importSegments() {
        const text = this.importTextRef.current.value;

        this.props.sendTabMessage({
            message: "importSegments",
            data: text,
        });

        this.setState(prev => ({...prev, importInputOpen: false}));
    }

    private exportSegments() {
        this.props.copyToClipboard(exportTimes(this.state.downloadedTimes));
        void this.props.messageApi.success(chrome.i18n.getMessage(`CopiedExclamation`));
    }

    private computeIndicatorText() {
        let text: string;
        if (this.state.loading) {
            text = chrome.i18n.getMessage("Loading");
        } else if (this.state.videoFound) {
            text = this.state.loadedMessage;
        } else {
            text = chrome.i18n.getMessage("noVideoID");
        }

        return text.split("\n").map((str, index) => (
            <React.Fragment key={index}>
                {index > 0 && <br />}
                {str}
            </React.Fragment>
        ));
    }

    //display the video times from the array at the top, in a different section
    displayDownloadedSponsorTimes(sponsorTimes: SponsorTime[], time: number) {
        // Sort list by start time
        const downloadedTimes = sponsorTimes
            .sort((a, b) => a.segment[1] - b.segment[1])
            .sort((a, b) => a.segment[0] - b.segment[0]);

        this.setState(prev => ({...prev, downloadedTimes: downloadedTimes, currentTime: time}));
    }

    private SegmentList(): React.ReactNode[] {
        return this.state.downloadedTimes.map((seg) => (
            <PopupSegment
                segment={seg}
                time={this.state.currentTime}
                key={seg.UUID}
                messageApi={this.props.messageApi}
                sendTabMessage={this.props.sendTabMessage}
                sendTabMessageAsync={this.props.sendTabMessageAsync}
                copyToClipboard={this.props.copyToClipboard}
            ></PopupSegment>
        ));
    }

    render() {
        const hasSegments = this.state.downloadedTimes.length > 0;
        return (
            <section
                className={"sbCard sbVideoCard" + (this.state.videoFound ? " has-video" : "")}
                style={Config.config.cleanPopup ? { marginTop: 4 } : undefined}
            >
                <div className="sbVideoCard-header">
                    <div className="sbVideoCard-status">
                        <span
                            className={
                                "sbStatusDot" +
                                (this.state.loading
                                    ? " is-loading"
                                    : this.state.videoFound
                                      ? " is-active"
                                      : "")
                            }
                            aria-hidden="true"
                        />
                        <p className="u-mZ sbVideoCard-statusText">{this.computeIndicatorText()}</p>
                    </div>
                    <div className="sbVideoCard-tools">
                        {this.state.videoFound && (
                            <>
                                <button
                                    type="button"
                                    className="sbCardToolBtn"
                                    title={chrome.i18n.getMessage("importSegments")}
                                    aria-label={chrome.i18n.getMessage("importSegments")}
                                    onClick={this.toggleImportInput.bind(this)}
                                >
                                    <img src="/icons/import.svg" alt="" width="14" height="14" />
                                </button>
                                {this.showExport() && (
                                    <button
                                        type="button"
                                        className="sbCardToolBtn"
                                        title={chrome.i18n.getMessage("exportSegments")}
                                        aria-label={chrome.i18n.getMessage("exportSegments")}
                                        onClick={this.exportSegments.bind(this)}
                                    >
                                        <img src="/icons/export.svg" alt="" width="14" height="14" />
                                    </button>
                                )}
                            </>
                        )}
                        <Button
                            id="refreshSegmentsButton"
                            shape="circle"
                            type="text"
                            size="small"
                            onClick={this.refreshSegments.bind(this)}
                        >
                            <RefreshIcon color="currentColor" spin={this.state.loading} style={{ fontSize: 14 }} />
                        </Button>
                    </div>
                </div>

                {this.state.videoFound && (
                    <div id="issueReporterContainer" className="sbVideoCard-body">
                        {hasSegments && (
                            <>
                                <div id="issueReporterTimeButtons">{this.SegmentList()}</div>
                                <p className="videoListDisclaimer">{chrome.i18n.getMessage("disclaimer")}</p>
                            </>
                        )}

                        {this.state.importInputOpen && (
                            <div id="importSegmentsMenu" className="sbImportPanel">
                                <textarea ref={this.importTextRef} id="importSegmentsText" rows={4}></textarea>
                                <button
                                    type="button"
                                    className="sbPrimaryBtn"
                                    title={chrome.i18n.getMessage("importSegments")}
                                    onClick={this.importSegments.bind(this)}
                                >
                                    {chrome.i18n.getMessage("Import")}
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </section>
        );
    }
}

export default VideoInfo;
