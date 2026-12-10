import ContributionEntry from "./ContributionEntry";
import { LoadingOutlined } from "@ant-design/icons";
import { Spin } from "antd";
import { MessageInstance } from "antd/es/message/interface";
import * as React from "react";
import Config from "../config";
import { getUserInfo, setUsername } from "../requests/user";
import { getErrorMessage, getFormattedHours } from "../utils/formating";
import { getHash } from "../utils/hash";

interface UserWorkProps {
    messageApi: MessageInstance;

    copyToClipboard: (text: string) => void;
}

interface UserWorkState {
    userName: string;
    hasCustomUsername: boolean;
    viewCount: number;
    minutesSaved: number;
    segmentCount: number;

    editingUsername: boolean;
    usernameLoading: boolean;
    contributionCalendarNewDismissed: boolean;
}

class UserWork extends React.Component<UserWorkProps, UserWorkState> {
    userNameInputRef: React.RefObject<HTMLInputElement>;

    constructor(props: UserWorkProps) {
        super(props);
        this.state = {
            userName: "",
            hasCustomUsername: Boolean(Config.config.usernameSet),
            viewCount: null,
            minutesSaved: 0,
            segmentCount: Config.config.sponsorTimesContributed,
            editingUsername: false,
            usernameLoading: true,
            contributionCalendarNewDismissed: Config.local.contributionCalendarNewDismissed,
        };

        this.userNameInputRef = React.createRef<HTMLInputElement>();

        getHash(Config.config.userID)
            .then((hash) => getUserInfo(hash))
            .then((res) => {
                if (res.status === 200) {
                    const userInfo = JSON.parse(res.responseText);
                    const rawName = typeof userInfo.userName === "string" ? userInfo.userName.trim() : "";
                    const hasCustom =
                        typeof userInfo.hasCustomUsername === "boolean"
                            ? userInfo.hasCustomUsername && rawName.length > 0
                            : rawName.length > 0 && Boolean(Config.config.usernameSet);
                    Config.config.usernameSet = hasCustom;
                    this.setState({
                        userName: hasCustom ? rawName : "",
                        hasCustomUsername: hasCustom,
                        viewCount: userInfo.viewCount,
                        minutesSaved: userInfo.minutesSaved,
                        segmentCount: userInfo.segmentCount,
                    });

                    Config.config.isVip = userInfo.vip;
                    Config.config.permissions = userInfo.permissions;
                    Config.config.sponsorTimesContributed = userInfo.segmentCount;
                }
            })
            .finally(() => {
                this.setState({ usernameLoading: false });
            });
    }

    //make the options username setting option visible
    editUsername() {
        this.setState({ editingUsername: true });
    }

    //submit the new username
    submitUsername() {
        const inputUserName = this.userNameInputRef.current.value.trim();
        if (!inputUserName || inputUserName.length == 0) {
            return;
        }
        if (inputUserName === this.state.userName && this.state.hasCustomUsername) {
            this.setState({ editingUsername: false });
            return;
        }

        this.setState({ usernameLoading: true });

        setUsername(inputUserName)
            .then((response) => {
                if (response.status == 200) {
                    this.setState({ editingUsername: false, userName: inputUserName, hasCustomUsername: true });
                } else {
                    this.props.messageApi.error(getErrorMessage(response.status, response.responseText));
                }
            })
            .finally(() => {
                this.setState({ usernameLoading: false });
            });
    }

    render(): React.ReactNode {
        const hasSetName = this.state.hasCustomUsername && this.state.userName.length > 0;
        return (
            <div className={"sbYourWorkBox"}>
                <h1 className="sbHeader" style={{ padding: "8px 15px" }}>
                    {chrome.i18n.getMessage("yourWork")}
                </h1>
                <div className="sbYourWorkCols">
                    {/* <!-- Username --> */}
                    <div id="usernameElement">
                        <p className="u-mZ grey-text">{chrome.i18n.getMessage("Username")}</p>
                        <Spin spinning={this.state.usernameLoading} delay={50} indicator={<LoadingOutlined spin />}>
                            {this.state.editingUsername ? (
                                <div id="setUsername">
                                    <input
                                        ref={this.userNameInputRef}
                                        id="usernameInput"
                                        placeholder={chrome.i18n.getMessage("Username")}
                                        defaultValue={hasSetName ? this.state.userName : ""}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") this.submitUsername();
                                            else if (e.key === "Escape") this.setState({ editingUsername: false });
                                        }}
                                    />
                                    <button id="submitUsername" onClick={this.submitUsername.bind(this)}>
                                        <img
                                            src="/icons/check.svg"
                                            alt={chrome.i18n.getMessage("setUsername")}
                                            width="16"
                                            height="16"
                                        />
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <div id="setUsernameContainer">
                                        <p
                                            id="usernameValue"
                                            className={!this.state.usernameLoading && !hasSetName ? "usernameUnset" : undefined}
                                            onClick={this.editUsername.bind(this)}
                                        >
                                            {this.state.usernameLoading
                                                ? ""
                                                : hasSetName
                                                  ? this.state.userName
                                                  : chrome.i18n.getMessage("usernameNotSet")}
                                        </p>
                                        <button
                                            id="setUsernameButton"
                                            title={chrome.i18n.getMessage("setUsername")}
                                            onClick={this.editUsername.bind(this)}
                                        >
                                            <img
                                                src="/icons/pencil.svg"
                                                alt={chrome.i18n.getMessage("setUsername")}
                                                width="16"
                                                height="16"
                                            />
                                        </button>
                                        <button
                                            id="copyUserID"
                                            title={chrome.i18n.getMessage("copyPublicID")}
                                            onClick={async () =>
                                                this.props.copyToClipboard(await getHash(Config.config.userID))
                                            }
                                        >
                                            <img
                                                src="/icons/clipboard.svg"
                                                alt={chrome.i18n.getMessage("copyPublicID")}
                                                width="16"
                                                height="16"
                                            />
                                        </button>
                                    </div>
                                    {!this.state.usernameLoading && !hasSetName && (
                                        <p
                                            id="usernameRequiredHint"
                                            className="u-mZ grey-text"
                                            style={{ fontSize: "11px", marginTop: "4px", cursor: "pointer" }}
                                            onClick={this.editUsername.bind(this)}
                                        >
                                            {chrome.i18n.getMessage("usernameRequiredHint")}
                                        </p>
                                    )}
                                </>
                            )}
                        </Spin>
                    </div>
                    {/* <!-- Submissions --> */}
                    {!this.state.editingUsername && (
                        <div id="sponsorTimesContributionsContainer">
                            <div className="sbContributionHeading">
                                <p className="u-mZ grey-text">{chrome.i18n.getMessage("Submissions")}</p>
                                <ContributionEntry dismissed={this.state.contributionCalendarNewDismissed}
                                    onDismiss={() => {
                                        Config.local.contributionCalendarNewDismissed = true;
                                        this.setState({ contributionCalendarNewDismissed: true });
                                    }} />
                            </div>
                            <p id="sponsorTimesContributionsDisplay" className="u-mZ">
                                {this.state.segmentCount.toLocaleString()}
                            </p>
                        </div>
                    )}
                </div>

                {this.state.viewCount > 0 && (
                    <p className="u-mZ sbStatsSentence">
                        {chrome.i18n.getMessage("savedPeopleFrom")}
                        <b>{this.state.viewCount.toLocaleString()}</b>
                        &nbsp;
                        <span>{chrome.i18n.getMessage("Segments")}</span>
                        <br />
                        <span className="sbExtraInfo">
                            (<b>{getFormattedHours(this.state.minutesSaved)}</b>
                            <span>{chrome.i18n.getMessage("youHaveSavedTimeEnd")}</span>)
                        </span>
                    </p>
                )}
                <p
                    style={{ display: Config.config.skipCount != undefined ? "block" : "none" }}
                    className="u-mZ sbStatsSentence"
                >
                    {chrome.i18n.getMessage("youHaveSkipped")}
                    <b>
                        &nbsp;
                        {Config.config.skipCount.toLocaleString()}
                        &nbsp;
                    </b>
                    <span>{chrome.i18n.getMessage("Segments")}</span>
                    <span className="sbExtraInfo">
                        (<b>{getFormattedHours(Config.config.minutesSaved)}</b>)
                    </span>
                </p>
            </div>
        );
    }
}

export default UserWork;
