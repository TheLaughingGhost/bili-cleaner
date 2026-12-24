import * as React from "react";

interface ControlMenuProps {
    openOptionsAt: (section: string) => void;
    openWhatsNew: () => void;
    pendingWhatsNewVersion: string | null;
}

const GITHUB_REPO_URL = "https://github.com/TheLaughingGhost/bili-cleaner";

function ControlMenu({ openOptionsAt, openWhatsNew, pendingWhatsNewVersion }: ControlMenuProps): JSX.Element {
    const optionsLabel = chrome.i18n.getMessage("optionsInfo") || chrome.i18n.getMessage("Options");
    const whatsNewLabel = pendingWhatsNewVersion
        ? chrome.i18n.getMessage("whatsNewBannerTitle", [`v${pendingWhatsNewVersion}`]) ||
          chrome.i18n.getMessage("whatsNewOpenTooltip")
        : chrome.i18n.getMessage("whatsNewOpenTooltip") || chrome.i18n.getMessage("whatsNewHeading");

    return (
        <div className="sbControlsMenu">
            <button
                type="button"
                className={`sbHeaderIconBtn sbWhatsNewIconBtn${pendingWhatsNewVersion ? " has-unread" : ""}`}
                data-bc-tip={whatsNewLabel}
                data-bc-tip-pos="bottom"
                data-bc-tip-align="right"
                aria-label={whatsNewLabel}
                onClick={openWhatsNew}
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
                    <path d="M12 3l1.9 4.7L18.6 9.6l-4.7 1.9L12 16.2l-1.9-4.7-4.7-1.9 4.7-1.9L12 3Z" />
                    <path d="M19 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" />
                </svg>
                {pendingWhatsNewVersion ? <span className="sbHeaderIconDot" aria-hidden="true" /> : null}
            </button>

            <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="sbHeaderIconBtn sbGithubIconBtn"
                data-bc-tip="GitHub"
                data-bc-tip-pos="bottom"
                data-bc-tip-align="right"
                aria-label="GitHub"
            >
                <svg
                    viewBox="0 0 24 24"
                    width="15"
                    height="15"
                    fill="currentColor"
                    aria-hidden="true"
                >
                    <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                </svg>
            </a>

            <button
                type="button"
                className="sbHeaderIconBtn sbSettingsIconBtn"
                data-bc-tip={optionsLabel}
                data-bc-tip-pos="bottom"
                data-bc-tip-align="right"
                aria-label={optionsLabel}
                onClick={() => openOptionsAt("cleaner")}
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

export default ControlMenu;
