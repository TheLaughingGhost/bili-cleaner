import Config from "../config";
import { getHash } from "../utils/hash";
import { generateUserID } from "../utils/setup";
import { asyncRequestToServer } from "./requests";
import { FetchResponse } from "./type/requestType";

export async function setUsername(inputUserName: string): Promise<FetchResponse> {
    const clean = inputUserName.trim();
    if (!Config.config.userID) {
        Config.config.userID = generateUserID();
    }
    const publicUserID = await getHash(Config.config.userID);
    const response = await asyncRequestToServer(
        "POST",
        "/api/setUsername?userID=" +
            encodeURIComponent(Config.config.userID) +
            "&publicUserID=" +
            encodeURIComponent(publicUserID) +
            "&username=" +
            encodeURIComponent(clean)
    );

    if (response.ok) {
        Config.config.usernameSet = true;
        void getUserInfo(publicUserID, true);
    }

    return response;
}

export async function getUserInfo(userID: string, ignoreServerCache: boolean = false): Promise<FetchResponse> {
    if (!userID) {
        if (!Config.config.userID) {
            Config.config.userID = generateUserID();
        }
        userID = await getHash(Config.config.userID);
    }
    return asyncRequestToServer(
        "GET",
        "/api/userInfo",
        {
            publicUserID: userID,
            values: ["userName", "viewCount", "minutesSaved", "vip", "permissions", "segmentCount"],
        },
        ignoreServerCache
    );
}

/**
 * Checks whether the current user has explicitly configured a custom username.
 * Verifies with the server when not yet confirmed locally so existing accounts work across devices.
 */
export async function hasCustomUsername(): Promise<boolean> {
    if (Config.config.usernameSet) {
        return true;
    }

    try {
        const response = await getUserInfo("", true);
        if (response.ok && response.status === 200) {
            const info = JSON.parse(response.responseText);
            if (info?.hasCustomUsername === true) {
                Config.config.usernameSet = true;
                return true;
            }
        }
    } catch {
        // Treat network/parse errors as unconfirmed so the user is prompted safely.
    }

    return false;
}
