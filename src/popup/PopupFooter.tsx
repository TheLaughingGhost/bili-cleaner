import * as React from "react";
import Config from "../config";

class PopupFooter extends React.Component {
    render(): React.ReactNode {
        return (
            <footer id="sbFooter">
                <a href="https://github.com/TheLaughingGhost/bili-cleaner" target="_blank" rel="noopener noreferrer">
                    GitHub
                </a>
                <a href="https://bili-cleaner.thelaughingghost.workers.dev/health" target="_blank" rel="noopener noreferrer">
                    {chrome.i18n.getMessage("serverStatus")}
                </a>

                {/* if the don't show notice again variable is true, an option to disable should be available */}
                <button
                    style={Config.config.dontShowNotice ? {} : { display: "none" }}
                    onClick={(e) => {
                        (e.target as HTMLElement).style.display = "none";
                        Config.config.dontShowNotice = false;
                    }}
                >
                    {chrome.i18n.getMessage("showNotice")}
                </button>
            </footer>
        );
    }
}

export default PopupFooter;
