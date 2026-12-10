import * as React from "react";
import Config from "../../config";
import WhitelistListComponent from "./WhitelistListComponent";

export interface WhitelistManagerProps {}

export interface WhitelistManagerState {}

class WhitelistManagerComponent extends React.Component<WhitelistManagerProps, WhitelistManagerState> {
    constructor(props: WhitelistManagerProps) {
        super(props);
        this.state = {};
    }

    render(): React.ReactElement {
        const channelCount = (Config.config.whitelistedChannels || []).length;

        return (
            <div className="bc-whitelist-panel">
                <div className="bc-whitelist-toolbar">
                    <div className="bc-whitelist-summary">
                        {channelCount === 0
                            ? chrome.i18n.getMessage("whitelistCountZero")
                            : chrome.i18n.getMessage("whitelistCount").replace("{0}", channelCount.toString())}
                    </div>
                    {channelCount > 0 && (
                        <button
                            type="button"
                            className="option-button bc-btn-danger inline"
                            onClick={this.clearWhitelist.bind(this)}
                        >
                            {chrome.i18n.getMessage("clearWhitelist")}
                        </button>
                    )}
                </div>
                <WhitelistListComponent />
            </div>
        );
    }

    clearWhitelist(): void {
        if (!confirm(chrome.i18n.getMessage("clearWhitelistConfirm"))) {
            return;
        }

        Config.config.whitelistedChannels = [];
        this.forceUpdate();
    }
}

export default WhitelistManagerComponent;

