import { objectToURI } from "./index";
import Config from "../config";
import { showMessage } from "../render/MessageNotice";
import { asyncRequestToServer } from "../requests/requests";
import { getHash } from "../utils/hash";

export interface ChatConfig {
    displayName: string;
    composerInitialValue?: string;
    customDescription?: string;
}

export async function openWarningDialog(): Promise<void> {
    const userInfo = await asyncRequestToServer("GET", "/api/userInfo", {
        publicUserID: await getHash(Config.config.userID),
        values: ["warningReason"],
    });

    if (!userInfo.ok) {
        return;
    }

    let warningReason = "";
    try {
        const parsed = JSON.parse(userInfo.responseText);
        if (typeof parsed?.warningReason === "string") {
            warningReason = parsed.warningReason.trim();
        }
    } catch {
        warningReason = "";
    }

    const header = chrome.i18n.getMessage("deArrowMessageReceived") || "Moderator notice";
    const summary = warningReason ? `${header}: ${warningReason}` : header;
    showMessage(summary, "warning");
}

export function openChat(config: ChatConfig): void {
    window.open("https://chat.sponsor.ajay.app/#" + objectToURI("", config, false));
}
