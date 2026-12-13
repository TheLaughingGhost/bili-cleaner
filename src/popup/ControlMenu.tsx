import { MessageInstance } from "antd/es/message/interface";
import * as React from "react";
import Config from "../config";
import { Message } from "../messageTypes";
import { getBrowserExtensionsGuide, openBrowserExtensionsPage } from "../utils/extensionSettings";
import { translate as t } from "../utils/i18n";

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

    handleOpenBrowserExtensions() {
        const guide = getBrowserExtensionsGuide();
        if (!openBrowserExtensionsPage()) {
            this.props.messageApi.info(
                t(
                    "bcManageExtensionTooltip",
                    `Toggle Bili-Cleaner on or off in your browser's Extensions settings (${guide.pagePath}).`,
                    [guide.pagePath]
                )
            );
        }
    }

    render() {
        const guide = getBrowserExtensionsGuide();
        const manageTooltip = t(
            "bcManageExtensionTooltip",
            `Toggle Bili-Cleaner on or off in your browser's Extensions settings (${guide.pagePath}).`,
            [guide.pagePath]
        );

        return (
            <>
                <div className="sbControlsMenu">
                    <button
                        type="button"
                        className={"sbControlsMenu-item" + (this.state.hasVideo ? "" : " hidden")}
                        onClick={this.toggleWhiteList.bind(this)}
                    >
                        <svg
                            viewBox="0 0 24 24"
                            width="23"
                            height="23"
                            className={
                                "SBWhitelistIcon sbControlsMenu-itemIcon" +
                                (this.state.hasWhiteListed ? " rotated" : "")
                            }
                        >
                            <path d="M24 10H14V0h-4v10H0v4h10v10h4V14h10z" />
                        </svg>

                        <span>
                            {chrome.i18n.getMessage(
                                this.state.hasWhiteListed ? "removeFromWhitelist" : "whitelistChannel"
                            )}
                        </span>
                    </button>

                    <button
                        type="button"
                        className="sbControlsMenu-item"
                        title={manageTooltip}
                        onClick={this.handleOpenBrowserExtensions.bind(this)}
                    >
                        <svg
                            viewBox="0 0 24 24"
                            width="23"
                            height="23"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.9"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="sbControlsMenu-itemIcon"
                            aria-hidden="true"
                        >
                            <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
                            <line x1="12" y1="2" x2="12" y2="12" />
                        </svg>
                        <span>{t("bcManageExtension", "Manage Extension")}</span>
                    </button>

                    <button
                        type="button"
                        className="sbControlsMenu-item"
                        title={chrome.i18n.getMessage("optionsInfo")}
                        onClick={() => this.props.openOptionsAt("cleaner")}
                    >
                        <img
                            src="/icons/settings.svg"
                            alt="Settings icon"
                            width="23"
                            height="23"
                            className="sbControlsMenu-itemIcon"
                        />
                        {chrome.i18n.getMessage("Options")}
                    </button>
                </div>
                <p className="sbControlsMenu-guide">
                    {t("bcPopupToggleHint", `Pause or disable globally in ${guide.pagePath}`, [guide.pagePath])}
                </p>
            </>
        );
    }
}

export default ControlMenu;
