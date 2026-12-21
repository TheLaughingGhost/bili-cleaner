import { MessageInstance } from "antd/es/message/interface";
import * as React from "react";
import Config from "../config";
import { Message } from "../messageTypes";

interface ControlMenuProps {
    messageApi: MessageInstance;

    openOptionsAt: (section: string) => void;
    sendTabMessage: (data: Message, callback?) => void;
    sendTabMessageAsync: (data: Message) => Promise<unknown>;
}

interface ControlMenuState {
    hasVideo: boolean;
    hasWhiteListed: boolean;
}

function readChannelResponse(raw: unknown): { channelID: string; channelName: string } {
    if (!raw || typeof raw !== "object") {
        return { channelID: "", channelName: "" };
    }
    const channelID = "channelID" in raw && typeof raw.channelID === "string" ? raw.channelID : "";
    const channelName = "channelName" in raw && typeof raw.channelName === "string" ? raw.channelName : "";
    return { channelID, channelName };
}

class ControlMenu extends React.Component<ControlMenuProps, ControlMenuState> {
    constructor(props: ControlMenuProps) {
        super(props);
        this.state = {
            hasVideo: false,
            hasWhiteListed: false,
        };
    }

    toggleWhiteList() {
        if (this.state.hasWhiteListed) {
            this.unwhitelistChannel();
        } else {
            this.whitelistChannel();
        }
    }

    async whitelistChannel() {
        //get the channel info
        const response = readChannelResponse(await this.props.sendTabMessageAsync({ message: "getChannelInfo" }));
        if (!response.channelID) {
            this.props.messageApi.error(chrome.i18n.getMessage("channelDataNotFound"));
            return;
        }

        //get whitelisted channels
        let whitelistedChannels = Config.config.whitelistedChannels;
        if (whitelistedChannels == undefined) {
            whitelistedChannels = [];
        }

        // add on this channel with name
        whitelistedChannels.push({
            id: response.channelID,
            name: response.channelName,
        });

        //change button
        this.setState({ hasWhiteListed: true });

        //save this
        Config.config.whitelistedChannels = whitelistedChannels;

        //send a message to the client
        this.props.sendTabMessage({
            message: "whitelistChange",
            value: true,
        });
    }

    async unwhitelistChannel() {
        //get the channel id
        const response = readChannelResponse(await this.props.sendTabMessageAsync({ message: "getChannelID" }));

        //get whitelisted channels
        let whitelistedChannels = Config.config.whitelistedChannels;
        if (whitelistedChannels == undefined) {
            whitelistedChannels = [];
        }

        //remove this channel
        const index = whitelistedChannels.findIndex((ch) => ch.id === response.channelID);
        if (index !== -1) {
            whitelistedChannels.splice(index, 1);
        }

        //change button
        this.setState({ hasWhiteListed: false });

        //save this
        Config.config.whitelistedChannels = whitelistedChannels;

        //send a message to the client
        this.props.sendTabMessage({
            message: "whitelistChange",
            value: false,
        });
    }

    render() {
        const whitelistLabel = chrome.i18n.getMessage(
            this.state.hasWhiteListed ? "removeFromWhitelist" : "whitelistChannel"
        );
        const optionsLabel = chrome.i18n.getMessage("optionsInfo") || chrome.i18n.getMessage("Options");

        return (
            <div className="sbControlsMenu">
                {this.state.hasVideo && (
                    <button
                        type="button"
                        className={
                            "sbHeaderActionBtn" + (this.state.hasWhiteListed ? " is-active" : "")
                        }
                        title={whitelistLabel}
                        aria-label={whitelistLabel}
                        onClick={this.toggleWhiteList.bind(this)}
                    >
                        <svg
                            viewBox="0 0 24 24"
                            width="12"
                            height="12"
                            aria-hidden="true"
                            className={
                                "SBWhitelistIcon" + (this.state.hasWhiteListed ? " rotated" : "")
                            }
                        >
                            <path d="M24 10H14V0h-4v10H0v4h10v10h4V14h10z" />
                        </svg>
                        <span>{whitelistLabel}</span>
                    </button>
                )}

                <button
                    type="button"
                    className="sbHeaderIconBtn sbSettingsIconBtn"
                    title={optionsLabel}
                    aria-label={optionsLabel}
                    onClick={() => this.props.openOptionsAt("cleaner")}
                >
                    <svg
                        viewBox="0 0 24 24"
                        width="15"
                        height="15"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <circle cx="12" cy="12" r="3.2" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 .92-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51.92H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                </button>
            </div>
        );
    }
}

export default ControlMenu;
