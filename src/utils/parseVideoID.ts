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
import {
    extractVideoTargetFromUrl,
    resolveManifestVideoId,
    VideoResolutionCriteria,
} from "./videoTargetCore";

export { stripBilibiliLocalePrefix };

export async function getBilibiliVideoID(
    url?: string,
    options: VideoResolutionCriteria = {}
): Promise<NewVideoID | null> {
    url ||= document?.URL;
    if (!url) {
        return null;
    }

    const target = extractVideoTargetFromUrl(url, window.location.origin);
    if (!target.isPlaybackUrl) {
        return null;
    }

    const criteria: VideoResolutionCriteria = {
        expectedBvid: options.expectedBvid ?? target.expectedBvid,
        expectedPage: options.expectedPage ?? target.expectedPage,
        excludeCid: options.excludeCid ?? null,
    };

    const windowID = await getVideoIDFromWindow(200, criteria);
    if (windowID) {
        return windowID;
    }

    const videoInfoID = await getVideoIDFromPlayerManifest(criteria);
    if (videoInfoID) {
        return videoInfoID;
    }

    return await getVideoIDFromURL(url, criteria.excludeCid);
}

/**
 * Communicate with the injected main-world script via messages,
 * validating against target URL criteria so stale SSR state is rejected after SPA transitions.
 */
export function getVideoIDFromWindow(
    timeout = 200,
    criteria?: VideoResolutionCriteria
): Promise<NewVideoID | null> {
    return getPropertyFromWindow<NewVideoID>(
        {
            sendType: "getBvID",
            responseType: "returnBvID",
        },
        criteria,
        timeout
    );
}

const BILIBILI_VIDEO_URL_REGEX = /^\/video\/((BV1[a-zA-Z0-9]{9})|(av\d+)|((ss\d+)|(ep\d+)))\/?/;
const BVID_REGEX = /^(BV1[a-zA-Z0-9]{9})$/;

/**
 * Parse without side effects
 */
export async function getBvIDFromURL(url: string): Promise<BVID | null> {
    url = url.trim();
    if (BVID_REGEX.test(url)) {
        return url as BVID;
    }

    let urlObject: URL | null = null;
    try {
        urlObject = new URL(url, window.location.origin);
    } catch {
        console.error("[BSB] Unable to parse URL: " + url);
        return null;
    }

    if (!BILI_DOMAINS.includes(urlObject.host)) {
        return null;
    }

    const normalizedPath = stripBilibiliLocalePrefix(urlObject.pathname);
    if (urlObject.host === "www.bilibili.com" && normalizedPath.startsWith("/video/")) {
        const idMatch = normalizedPath.match(BILIBILI_VIDEO_URL_REGEX);
        if (idMatch && idMatch[2]) {
            return idMatch[2] as BVID;
        } else if (idMatch && idMatch[3]) {
            return await getBvidFromAidFromWindow(idMatch[3]);
        }
        return null;
    } else {
        const id = urlObject.searchParams.get("bvid");
        return (id as BVID) ?? null;
    }
}

export async function getVideoIDFromPlayerManifest(
    criteria: VideoResolutionCriteria = {}
): Promise<NewVideoID | null> {
    const videoInfo = await getVideoInfoFromWindowOnplayerManifest(criteria);
    if (!videoInfo) {
        return null;
    }

    const validated = resolveManifestVideoId(videoInfo, criteria);
    if (validated) {
        return validated as NewVideoID;
    }

    let bvid: BVID | null = null;
    if (!videoInfo.bvid) {
        bvid = videoInfo.aid ? CalculateAvidToBvid(videoInfo.aid) : null;
    } else {
        bvid = videoInfo.bvid;
    }
    if (!bvid) {
        return null;
    }
    if (criteria.expectedBvid && bvid !== criteria.expectedBvid) {
        return null;
    }

    const cid = videoInfo.cid ?? "";
    if (criteria.excludeCid && String(cid).trim() === String(criteria.excludeCid).trim()) {
        return null;
    }
    return (bvid + "+" + cid) as NewVideoID;
}

export async function getVideoIDFromURL(url: string, excludeCid?: string | null): Promise<NewVideoID | null> {
    url = url.trim();

    let urlObject: URL | null = null;
    try {
        urlObject = new URL(url, window.location.origin);
    } catch {
        console.error("[BSB] Unable to parse URL: " + url);
        return null;
    }

    if (!BILI_DOMAINS.includes(urlObject.host)) {
        return null;
    }

    if (urlObject.host === "www.bilibili.com") {
        const page = Number(urlObject.searchParams.get("p") ?? 1);
        let bvid: BVID | null = null;
        const normalizedPath = stripBilibiliLocalePrefix(urlObject.pathname);

        if (normalizedPath.startsWith("/video/")) {
            const idMatch = normalizedPath.match(BILIBILI_VIDEO_URL_REGEX);
            if (idMatch && idMatch[2]) {
                bvid = idMatch[2] as BVID;
            } else if (idMatch && idMatch[3]) {
                bvid = await getBvidFromAidFromWindow(idMatch[3]);
                if (!bvid) {
                    console.error("[BSB] Unable to convert av id to bv id: " + idMatch[3]);
                    return null;
                }
            }
        } else {
            bvid = urlObject.searchParams.get("bvid") as BVID;
        }

        if (bvid) {
            const resolvedCid = await getCidFromBvidAndPageFromWindow(bvid, page);
            const cid =
                resolvedCid && (!excludeCid || String(resolvedCid).trim() !== String(excludeCid).trim())
                    ? resolvedCid
                    : "";
            return (bvid + "+" + cid) as NewVideoID;
        }
    }

    return null;
}
