import * as React from "react";
import Config from "../config";

class PopupFooter extends React.Component {
    render(): React.ReactNode {
        return (
            <footer id="sbFooter">
                <a href="https://github.com/TheLaughingGhost/bili-cleaner" target="_blank" rel="noopener noreferrer">
                    GitHub
                </a>
                <span className="sbFooterDot" aria-hidden="true">
                    &middot;
                </span>
                <a href="https://bili-cleaner.thelaughingghost.workers.dev/health" target="_blank" rel="noopener noreferrer">
                    {chrome.i18n.getMessage("serverStatus")}
                </a>

                {Config.config.dontShowNotice && (
                    <>
                        <span className="sbFooterDot" aria-hidden="true">
                            &middot;
                        </span>
                        <button
                            type="button"
                            className="sbFooterButton"
                            onClick={(e) => {
                                e.currentTarget.style.display = "none";
                                Config.config.dontShowNotice = false;
                            }}
                        >
                            {chrome.i18n.getMessage("showNotice")}
                        </button>
                    </>
                )}
            </footer>
        );
    }
}

export default PopupFooter;
