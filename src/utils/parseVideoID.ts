import { BVID, NewVideoID } from "../types";
import { BILI_DOMAINS } from "./constants";
import {
    getBvidFromAidFromWindow,
    getCidFromBvidAndPageFromWindow,
    getPropertyFromWindow,
    getVideoInfoFromWindowOnplayerManifest,
} from "./injectedScriptMessageUtils";
import { CalculateAvidToBvid } from "./bvidAvidUtils";
import { stripBilibiliLocalePrefix } from "../content/cleanerCore";

export { stripBilibiliLocalePrefix };

export async function getBilibiliVideoID(url?: string): Promise<NewVideoID | null> {
    url ||= document?.URL;

    let normalizedUrl = url;
    try {
        const parsed = new URL(url, window.location.origin);
        normalizedUrl = `${parsed.host}${stripBilibiliLocalePrefix(parsed.pathname)}${parsed.search}`;
    } catch {
        // Keep raw URL string for regex fallback
    }

    if (
        normalizedUrl.includes("www.bilibili.com/video/") ||
        normalizedUrl.includes("www.bilibili.com/list/") ||
        normalizedUrl.includes("www.bilibili.com/festival/") ||
        normalizedUrl.includes("www.bilibili.com/bangumi/") ||
        /www\.bilibili\.com.*((BV1[a-zA-Z0-9]{9})|(av\d+)|((ss\d+)|(ep\d+)))/.test(url)
    ) {
        const windowID = await getVideoIDFromWindow();
        if (windowID) {
            return windowID;
        }

        const videoInfoID = await getVideoIDFromPlayerManifest();
        if (videoInfoID) {
            return videoInfoID;
        }

        return await getVideoIDFromURL(url);
    }

    return null;
}

/**
 * communicate with the injected script via messages
 * get video info from `window.__INITIAL_SXTATE__` object
 */
export function getVideoIDFromWindow(timeout = 200): Promise<NewVideoID | null> {
    return getPropertyFromWindow<NewVideoID>(
        {
            sendType: "getBvID",
            responseType: "returnBvID",
        },
        timeout,
    );
}

const BILIBILI_VIDEO_URL_REGEX = /^\/video\/((BV1[a-zA-Z0-9]{9})|(av\d+)|((ss\d+)|(ep\d+)))\/?/;
const BVID_REGEX = /^(BV1[a-zA-Z0-9]{9})$/;

/**
 * Parse without side effects
 */
// TODO get cid from cache
export async function getBvIDFromURL(url: string): Promise<BVID | null> {
    url = url.trim();
    // check if is bvid already
    if (BVID_REGEX.test(url)) {
        return url as BVID;
    }

    //Attempt to parse url
    let urlObject: URL | null = null;
    try {
        urlObject = new URL(url, window.location.origin);
    } catch (e) {
        console.error("[BSB] Unable to parse URL: " + url);
        return null;
    }

    // Check if valid hostname
    if (!BILI_DOMAINS.includes(urlObject.host)) {
        return null;
    }

    // Get ID from url
    // video page
    const normalizedPath = stripBilibiliLocalePrefix(urlObject.pathname);
    if (urlObject.host == "www.bilibili.com" && normalizedPath.startsWith("/video/")) {
        const idMatch = normalizedPath.match(BILIBILI_VIDEO_URL_REGEX);
        if (idMatch && idMatch[2]) {
            // BV id
            return idMatch[2] as BVID;
        } else if (idMatch && idMatch[3]) {
            // av id
            return await getBvidFromAidFromWindow(idMatch[3]);
        }
        return null;
    } else {
        const id = urlObject.searchParams.get("bvid");
        return (id as BVID) ?? null;
    }
}

export async function getVideoIDFromPlayerManifest(): Promise<NewVideoID | null> {
    let bvid: BVID | null = null;
    const videoInfo = await getVideoInfoFromWindowOnplayerManifest();
    if (!videoInfo) {
        return null;
    }

    if (!videoInfo.bvid) {
        bvid = videoInfo.aid ? CalculateAvidToBvid(videoInfo.aid) : null;
    } else {
        bvid = videoInfo.bvid;
    }
    if (!bvid) return null;

    const cid = videoInfo.cid ?? "";
    return (bvid + "+" + cid) as NewVideoID;
}

export async function getVideoIDFromURL(url: string): Promise<NewVideoID | null> {
    url = url.trim();

    //Attempt to parse url
    let urlObject: URL | null = null;
    try {
        urlObject = new URL(url, window.location.origin);
    } catch (e) {
        console.error("[BSB] Unable to parse URL: " + url);
        return null;
    }

    // Check if valid hostname
    if (!BILI_DOMAINS.includes(urlObject.host)) {
        return null;
    }

    // Get ID from url
    if (urlObject.host == "www.bilibili.com") {
        // Extract common parameters
        const page = Number(urlObject.searchParams.get("p") ?? 1);
        let bvid: BVID | null = null;
        const normalizedPath = stripBilibiliLocalePrefix(urlObject.pathname);

        // Video page
        if (normalizedPath.startsWith("/video/")) {
            const idMatch = normalizedPath.match(BILIBILI_VIDEO_URL_REGEX);
            if (idMatch && idMatch[2]) {
                // BV id
                bvid = idMatch[2] as BVID;
            } else if (idMatch && idMatch[3]) {
                // av id
                bvid = await getBvidFromAidFromWindow(idMatch[3]);
                if (!bvid) {
                    console.error("[BSB] Unable to convert av id to bv id: " + idMatch[3]);
                    return null;
                }
            }
        } else {
            // List video page
            bvid = urlObject.searchParams.get("bvid") as BVID;
        }

        // Return combined ID if bvid was found
        if (bvid) {
            const cid = (await getCidFromBvidAndPageFromWindow(bvid, page)) ?? "";
            return (bvid + "+" + cid) as NewVideoID;
        }
    }

    return null;
}
