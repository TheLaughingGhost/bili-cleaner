import * as React from "react";
import Config from "../../config";

export interface WhitelistListProps {}

export interface WhitelistListState {}

class WhitelistListComponent extends React.Component<WhitelistListProps, WhitelistListState> {
    constructor(props: WhitelistListProps) {
        super(props);
        this.state = {};
    }

    render(): React.ReactElement {
        const whitelistedChannels = Config.config.whitelistedChannels || [];

        if (whitelistedChannels.length === 0) {
            return (
                <div className="bc-empty bc-whitelist-empty">
                    {chrome.i18n.getMessage("whitelistEmptyHint")}
                </div>
            );
        }

        return (
            <div className="bc-table-wrap bc-whitelist-table-wrap">
                <table className="categoryChooserTable bc-whitelist-table">
                    <thead>
                        <tr className="categoryTableElement categoryTableHeader">
                            <th>{chrome.i18n.getMessage("whitelistUploaderName")}</th>
                            <th>{chrome.i18n.getMessage("whitelistUploaderId")}</th>
                            <th>{chrome.i18n.getMessage("whitelistActions")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {whitelistedChannels.map((channel) => (
                            <tr key={channel.id} className="categoryTableElement">
                                <td>
                                    <a
                                        href={`https://space.bilibili.com/${channel.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="bc-whitelist-link"
                                    >
                                        {channel.name}
                                    </a>
                                </td>
                                <td className="bc-mono-cell">{channel.id}</td>
                                <td>
                                    <button
                                        type="button"
                                        className="bc-remove-btn"
                                        onClick={() => this.removeChannel(channel.id)}
                                    >
                                        {chrome.i18n.getMessage("whitelistRemove")}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
    }

    removeChannel(channelId: string): void {
        if (!confirm(chrome.i18n.getMessage("removeFromWhitelistConfirm"))) {
            return;
        }

        let whitelistedChannels = Config.config.whitelistedChannels || [];
        whitelistedChannels = whitelistedChannels.filter((ch) => ch.id !== channelId);
        Config.config.whitelistedChannels = whitelistedChannels;

        // Force re-render
        this.forceUpdate();
    }
}

export default WhitelistListComponent;

