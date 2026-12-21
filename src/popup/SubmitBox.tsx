import * as React from "react";
import Config from "../config";
import { GetBuiltinFragmentsResponse, MarkBuiltinFragmentResponse, Message } from "../messageTypes";
import { NewVideoID, SponsorTime } from "../types";
import { BuiltinFragment, isBuiltinFragmentMarked } from "../utils/builtinFragments";
import { getFormattedTime } from "../utils/formating";

interface SubmitBoxProps {
    sendTabMessage: (data: Message, callback?) => void;
    sendTabMessageAsync: (data: Message) => Promise<unknown>;
}

interface SubmitBoxState {
    unsubmittedSegments: Record<NewVideoID, SponsorTime[]>;
    currentVideoID: NewVideoID;

    showSubmitBox: boolean;
    builtinFragments: BuiltinFragment[];
}

class SubmitBox extends React.Component<SubmitBoxProps, SubmitBoxState> {
    private loadedFragmentsVideoID: NewVideoID | null = null;
    private isUnmounted = false;

    constructor(props: SubmitBoxProps) {
        super(props);
        this.state = {
            unsubmittedSegments: { ...Config.local.unsubmittedSegments },
            currentVideoID: null,

            showSubmitBox: false,
            builtinFragments: [],
        };
    }

    componentDidUpdate(_prevProps: SubmitBoxProps, prevState: SubmitBoxState) {
        if (this.state.currentVideoID && this.state.currentVideoID !== prevState.currentVideoID) {
            this.loadedFragmentsVideoID = null;
            this.setState({ builtinFragments: [] });
            void this.loadBuiltinFragments(this.state.currentVideoID);
        } else if (
            this.state.showSubmitBox &&
            this.state.currentVideoID &&
            this.loadedFragmentsVideoID !== this.state.currentVideoID
        ) {
            void this.loadBuiltinFragments(this.state.currentVideoID);
        }
    }

    componentWillUnmount() {
        this.isUnmounted = true;
    }

    private sponsorTimes(): SponsorTime[] {
        return this.state.unsubmittedSegments[this.state.currentVideoID] || [];
    }

    private isCreatingSegment(): boolean {
        const segments = this.state.unsubmittedSegments[this.state.currentVideoID];
        if (!segments) return false;
        const lastSegment = segments[segments.length - 1];
        return lastSegment && lastSegment?.segment?.length !== 2;
    }

    private hasSponsorTimes(): boolean {
        return this.sponsorTimes().length > 0;
    }

    showSubmitBox() {
        this.setState({ showSubmitBox: true });
    }

    hideSubmitBox() {
        this.loadedFragmentsVideoID = null;
        this.setState({ showSubmitBox: false, builtinFragments: [] });
    }

    /** Updates any UI related to segment editing and submission according to the current state. */
    updateUnsubmittedSegments() {
        this.setState({ unsubmittedSegments: { ...Config.local.unsubmittedSegments } });
    }

    private async loadBuiltinFragments(videoID: NewVideoID) {
        this.loadedFragmentsVideoID = videoID;
        try {
            const response = (await this.props.sendTabMessageAsync({
                from: "popup",
                message: "getBuiltinFragments",
            })) as GetBuiltinFragmentsResponse | undefined;
            if (this.isUnmounted || this.state.currentVideoID !== videoID) {
                return;
            }
            const fragments = Array.isArray(response?.fragments) ? response.fragments : [];
            this.setState({ builtinFragments: fragments });
        } catch {
            if (!this.isUnmounted && this.state.currentVideoID === videoID) {
                this.setState({ builtinFragments: [] });
            }
        }
    }

    private scheduleLateUnsubmittedSync() {
        // Perform a second update after the config changes take effect as a workaround for a race condition
        const removeListener = (listener: typeof lateUpdate) => {
            const index = Config.configSyncListeners.indexOf(listener);
            if (index !== -1) Config.configSyncListeners.splice(index, 1);
        };

        const lateUpdate = () => {
            this.startSponsorCallback();
            removeListener(lateUpdate);
        };

        Config.configSyncListeners.push(lateUpdate);

        // Remove the listener after 200ms in case the changes were propagated by the time we got the response
        setTimeout(() => removeListener(lateUpdate), 200);
    }

    async sendSponsorStartMessage() {
        //the content script will get the message if a Bilibili page is open
        await this.props.sendTabMessageAsync({
            from: "popup",
            message: "sponsorStart",
        });
        this.startSponsorCallback();
        this.scheduleLateUnsubmittedSync();
    }

    async markBuiltinFragment(fragment: BuiltinFragment) {
        const response = (await this.props.sendTabMessageAsync({
            from: "popup",
            message: "markBuiltinFragment",
            start: fragment.start,
            end: fragment.end,
            openMenu: true,
        })) as MarkBuiltinFragmentResponse | undefined;

        if (!this.isUnmounted && response && Array.isArray(response.segments) && this.state.currentVideoID) {
            this.setState((prev) => ({
                unsubmittedSegments: {
                    ...prev.unsubmittedSegments,
                    [prev.currentVideoID]: response.segments,
                },
            }));
        } else {
            this.startSponsorCallback();
        }
        this.scheduleLateUnsubmittedSync();
    }

    startSponsorCallback() {
        this.updateUnsubmittedSegments();
    }

    render() {
        const currentSegments = this.sponsorTimes();
        return (
            <section
                id="mainControls"
                className="sbCard sbSubmitCard"
                style={{ display: this.state.showSubmitBox ? "block" : "none" }}
            >
                <h2 className="sbHeader">{chrome.i18n.getMessage("recordTimesDescription")}</h2>
                <p className="u-mZ sponsorStartHint grey-text">{chrome.i18n.getMessage("popupHint")}</p>

                <div className="sbSubmitActions">
                    <button
                        type="button"
                        className="sbMediumButton"
                        onClick={this.sendSponsorStartMessage.bind(this)}
                    >
                        {chrome.i18n.getMessage(this.isCreatingSegment() ? "sponsorEnd" : "sponsorStart")}
                    </button>

                    {this.hasSponsorTimes() && (
                        <button
                            id="submitTimes"
                            className="sbMediumButton"
                            onClick={() => this.props.sendTabMessage({ message: "submitTimes" })}
                        >
                            {chrome.i18n.getMessage("OpenSubmissionMenu")}
                        </button>
                    )}
                </div>

                {this.hasSponsorTimes() && <span>{chrome.i18n.getMessage("submissionEditHint")}</span>}

                {this.state.builtinFragments.length > 0 && (
                    <div id="builtinFragmentsSection" className="sbBuiltinFragmentsSection">
                        <div className="sbBuiltinFragmentsHeader">
                            <span className="sbBuiltinFragmentsTitle">
                                {chrome.i18n.getMessage("builtinFragmentsTitle")}
                            </span>
                            <span className="sbBuiltinFragmentsCount">{this.state.builtinFragments.length}</span>
                        </div>
                        <div className="sbBuiltinFragmentsHint grey-text">
                            {chrome.i18n.getMessage("builtinFragmentsHint")}
                        </div>
                        <div className="sbBuiltinFragmentsList" role="list">
                            {this.state.builtinFragments.map((fragment, idx) => {
                                const marked = isBuiltinFragmentMarked(fragment, currentSegments);
                                const timeRange = `${getFormattedTime(fragment.start)} - ${getFormattedTime(fragment.end)}`;
                                return (
                                    <button
                                        key={`${fragment.start}-${fragment.end}-${idx}`}
                                        type="button"
                                        role="listitem"
                                        className={"sbBuiltinFragmentItem" + (marked ? " is-marked" : "")}
                                        title={`${fragment.title} (${timeRange})`}
                                        onClick={() => void this.markBuiltinFragment(fragment)}
                                    >
                                        <span className="sbBuiltinFragmentMeta">
                                            <span className="sbBuiltinFragmentTitle">{fragment.title}</span>
                                            <span className="sbBuiltinFragmentTime">{timeRange}</span>
                                        </span>
                                        <span className="sbBuiltinFragmentBadge">
                                            {marked
                                                ? `\u2713 ${chrome.i18n.getMessage("builtinFragmentMarked")}`
                                                : chrome.i18n.getMessage("builtinFragmentAdd")}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </section>
        );
    }
}

export default SubmitBox;
