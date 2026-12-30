const BILI_PLAYBACK_HOSTS: ReadonlyArray<string> = [
    "m.bilibili.com",
    "www.bilibili.com",
    "t.bilibili.com",
    "live.bilibili.com",
    "player.bilibili.com",
];
const BILIBILI_LOCALE_PATH_PREFIX_RE = /^\/(?:en|zh-hans|zh-hant|zh-tw|zh-hk)(?=\/|$)/i;

function stripLocalePrefix(pathname: string): string {
    const stripped = pathname.replace(BILIBILI_LOCALE_PATH_PREFIX_RE, "");
    return stripped || "/";
}

const XOR_CODE = BigInt("23442827791579");
const MAX_AVID = BigInt(1) << BigInt(51);
const BASE = BigInt(58);
const ALPHABET = "FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf";

const VALID_BVID_RE = /^BV1[0-9A-Za-z]{9}$/;
const POSITIVE_INT_RE = /^[1-9]\d*$/;
const VIDEO_PATH_RE = /^\/video\/(?:(BV1[0-9A-Za-z]{9})|av([1-9]\d*)|((?:ss|ep)\d+))(?:\/|$)/i;
const BANGUMI_EP_RE = /(?:^|\/)((?:ep|ss)\d+)(?:\/|$)/i;
const FALLBACK_PLAYBACK_URL_RE = /www\.bilibili\.com.*((BV1[a-zA-Z0-9]{9})|(av\d+)|((ss\d+)|(ep\d+)))/;

export interface ParsedVideoTarget {
    isPlaybackUrl: boolean;
    expectedBvid: string | null;
    expectedPage: number | null;
    routeKey: string;
}

export interface VideoResolutionCriteria {
    expectedBvid?: string | null;
    expectedPage?: number | null;
    excludeCid?: string | null;
}

export interface RawPlayerManifestLike {
    bvid?: string | null;
    aid?: string | number | null;
    cid?: string | number | null;
    p?: number | null;
}

export interface InitialStatePageEntryLike {
    page?: number | null;
    cid?: string | number | null;
}

export interface RawInitialStateLike {
    bvid?: string | null;
    toBvid?: string | null;
    aid?: string | number | null;
    cid?: string | number | null;
    p?: number | null;
    upData?: {
        mid?: string | number | null;
    } | null;
    videoData?: {
        bvid?: string | null;
        aid?: string | number | null;
        cid?: string | number | null;
        desc?: string | null;
        pages?: ReadonlyArray<InitialStatePageEntryLike> | null;
    } | null;
    videoInfo?: {
        bvid?: string | null;
        aid?: string | number | null;
        cid?: string | number | null;
        pages?: ReadonlyArray<InitialStatePageEntryLike> | null;
    } | null;
}

function readRecordField(target: unknown, key: string): unknown {
    if (typeof target !== "object" || target === null) {
        return undefined;
    }
    return Reflect.get(target, key);
}

export function parseVideoResolutionCriteria(raw: unknown): VideoResolutionCriteria {
    if (typeof raw !== "object" || raw === null) {
        return {};
    }
    const rawExpectedBvid = readRecordField(raw, "expectedBvid");
    const rawExpectedPage = readRecordField(raw, "expectedPage");
    const rawExcludeCid = readRecordField(raw, "excludeCid");

    const expectedBvid =
        typeof rawExpectedBvid === "string" && VALID_BVID_RE.test(rawExpectedBvid.trim())
            ? rawExpectedBvid.trim()
            : null;
    const expectedPage =
        typeof rawExpectedPage === "number" && Number.isInteger(rawExpectedPage) && rawExpectedPage > 0
            ? rawExpectedPage
            : null;
    const excludeCid =
        rawExcludeCid !== null && rawExcludeCid !== undefined && String(rawExcludeCid).trim() !== ""
            ? String(rawExcludeCid).trim()
            : null;

    return {
        expectedBvid,
        expectedPage,
        excludeCid,
    };
}

export function normalizeBvidCandidate(raw: unknown): string | null {
    if (typeof raw !== "string") {
        return null;
    }
    const trimmed = raw.trim();
    if (!trimmed) {
        return null;
    }
    if (VALID_BVID_RE.test(trimmed)) {
        return trimmed;
    }
    if (/^bv1[0-9A-Za-z]{9}$/i.test(trimmed)) {
        return `BV1${trimmed.slice(3)}`;
    }
    return null;
}

export function avToBvPure(rawAid: number | string | null | undefined): string | null {
    if (rawAid === null || rawAid === undefined) {
        return null;
    }
    let digits = "";
    if (typeof rawAid === "number") {
        if (!Number.isFinite(rawAid) || rawAid <= 0) {
            return null;
        }
        digits = String(Math.trunc(rawAid));
    } else if (typeof rawAid === "string") {
        const cleaned = rawAid.trim().replace(/^av/i, "");
        if (!POSITIVE_INT_RE.test(cleaned)) {
            return null;
        }
        digits = cleaned;
    } else {
        return null;
    }

    if (!POSITIVE_INT_RE.test(digits)) {
        return null;
    }

    const bvidArr = ["B", "V", "1", "0", "0", "0", "0", "0", "0", "0", "0", "0"];
    let bvIndex = bvidArr.length - 1;
    let tmp = (MAX_AVID | BigInt(digits)) ^ XOR_CODE;
    while (tmp > BigInt(0) && bvIndex >= 0) {
        bvidArr[bvIndex] = ALPHABET[Number(tmp % BASE)];
        tmp = tmp / BASE;
        bvIndex -= 1;
    }
    const swap3 = bvidArr[3];
    bvidArr[3] = bvidArr[9];
    bvidArr[9] = swap3;
    const swap4 = bvidArr[4];
    bvidArr[4] = bvidArr[7];
    bvidArr[7] = swap4;
    return bvidArr.join("");
}

function parsePositivePageParam(rawPage: string | null): number | null {
    if (rawPage === null) {
        return null;
    }
    const trimmed = rawPage.trim();
    if (!POSITIVE_INT_RE.test(trimmed)) {
        return null;
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        return null;
    }
    return parsed;
}

export function extractVideoTargetFromUrl(
    rawUrl: string | null | undefined,
    baseOrigin = "https://www.bilibili.com"
): ParsedVideoTarget {
    const input = (rawUrl ?? "").trim();
    if (!input) {
        return {
            isPlaybackUrl: false,
            expectedBvid: null,
            expectedPage: null,
            routeKey: "empty",
        };
    }

    let urlObject: URL;
    try {
        urlObject = new URL(input, baseOrigin);
    } catch {
        return {
            isPlaybackUrl: false,
            expectedBvid: null,
            expectedPage: null,
            routeKey: `unparsed:${input}`,
        };
    }

    const host = urlObject.host.toLowerCase();
    const isBilibiliHost = BILI_PLAYBACK_HOSTS.includes(host);
    if (!isBilibiliHost) {
        return {
            isPlaybackUrl: false,
            expectedBvid: null,
            expectedPage: null,
            routeKey: `external:${host}${urlObject.pathname}`,
        };
    }

    const normalizedPath = stripLocalePrefix(urlObject.pathname);
    const explicitPage = parsePositivePageParam(urlObject.searchParams.get("p"));

    if (host === "www.bilibili.com" && normalizedPath.startsWith("/video/")) {
        const page = explicitPage ?? 1;
        const match = normalizedPath.match(VIDEO_PATH_RE);
        if (match) {
            const directBvid = normalizeBvidCandidate(match[1]);
            if (directBvid) {
                return {
                    isPlaybackUrl: true,
                    expectedBvid: directBvid,
                    expectedPage: page,
                    routeKey: `video:${directBvid}:p=${page}`,
                };
            }
            if (match[2]) {
                const convertedBvid = avToBvPure(match[2]);
                return {
                    isPlaybackUrl: true,
                    expectedBvid: convertedBvid,
                    expectedPage: page,
                    routeKey: `video:${convertedBvid ?? `av${match[2]}`}:p=${page}`,
                };
            }
            if (match[3]) {
                const epTag = match[3].toLowerCase();
                return {
                    isPlaybackUrl: true,
                    expectedBvid: null,
                    expectedPage: explicitPage,
                    routeKey: `bangumi:${epTag}`,
                };
            }
        }
        return {
            isPlaybackUrl: true,
            expectedBvid: null,
            expectedPage: page,
            routeKey: `video-path:${normalizedPath}:p=${page}`,
        };
    }

    if (host === "www.bilibili.com" && normalizedPath.startsWith("/bangumi/")) {
        const epMatch = normalizedPath.match(BANGUMI_EP_RE);
        const queryBvid = normalizeBvidCandidate(urlObject.searchParams.get("bvid"));
        const epKey = epMatch ? epMatch[1].toLowerCase() : normalizedPath;
        return {
            isPlaybackUrl: true,
            expectedBvid: queryBvid,
            expectedPage: explicitPage,
            routeKey: `bangumi:${epKey}:bvid=${queryBvid ?? ""}`,
        };
    }

    if (host === "www.bilibili.com" && normalizedPath.startsWith("/list/")) {
        const queryBvid = normalizeBvidCandidate(urlObject.searchParams.get("bvid"));
        const oid = (urlObject.searchParams.get("oid") ?? "").trim();
        return {
            isPlaybackUrl: true,
            expectedBvid: queryBvid,
            expectedPage: explicitPage,
            routeKey: `list:${normalizedPath}:bvid=${queryBvid ?? ""}:oid=${oid}:p=${explicitPage ?? ""}`,
        };
    }

    if (host === "www.bilibili.com" && normalizedPath.startsWith("/festival/")) {
        const queryBvid = normalizeBvidCandidate(urlObject.searchParams.get("bvid"));
        return {
            isPlaybackUrl: true,
            expectedBvid: queryBvid,
            expectedPage: explicitPage,
            routeKey: `festival:${normalizedPath}:bvid=${queryBvid ?? ""}:p=${explicitPage ?? ""}`,
        };
    }

    if (host === "www.bilibili.com" && normalizedPath === "/") {
        const bewlyPage = urlObject.searchParams.get("page");
        if (bewlyPage === "WatchLater" || bewlyPage === "Favorites") {
            const queryBvid = normalizeBvidCandidate(urlObject.searchParams.get("bvid"));
            return {
                isPlaybackUrl: Boolean(queryBvid),
                expectedBvid: queryBvid,
                expectedPage: explicitPage,
                routeKey: `bewly-list:${bewlyPage}:bvid=${queryBvid ?? ""}:p=${explicitPage ?? ""}`,
            };
        }
    }

    if (host === "player.bilibili.com" || normalizedPath.includes("/embed/") || FALLBACK_PLAYBACK_URL_RE.test(input)) {
        const queryBvid =
            normalizeBvidCandidate(urlObject.searchParams.get("bvid")) ??
            avToBvPure(urlObject.searchParams.get("aid"));
        const queryCid = (urlObject.searchParams.get("cid") ?? "").trim();
        return {
            isPlaybackUrl: true,
            expectedBvid: queryBvid,
            expectedPage: explicitPage,
            routeKey: `embed:${host}${normalizedPath}:bvid=${queryBvid ?? ""}:cid=${queryCid}:p=${explicitPage ?? ""}`,
        };
    }

    return {
        isPlaybackUrl: false,
        expectedBvid: null,
        expectedPage: null,
        routeKey: `non-playback:${host}${normalizedPath}`,
    };
}

export function resolveManifestVideoId(
    manifest: RawPlayerManifestLike | null | undefined,
    criteria: VideoResolutionCriteria = {}
): string | null {
    if (!manifest) {
        return null;
    }
    const rawCid = manifest.cid !== null && manifest.cid !== undefined ? String(manifest.cid).trim() : "";
    if (!rawCid) {
        return null;
    }
    const resolvedBvid = normalizeBvidCandidate(manifest.bvid) ?? avToBvPure(manifest.aid);
    if (!resolvedBvid) {
        return null;
    }
    if (criteria.expectedBvid && resolvedBvid !== criteria.expectedBvid) {
        return null;
    }
    if (
        criteria.expectedPage !== null &&
        criteria.expectedPage !== undefined &&
        typeof manifest.p === "number" &&
        Number.isFinite(manifest.p) &&
        manifest.p > 0 &&
        manifest.p !== criteria.expectedPage
    ) {
        return null;
    }
    if (criteria.excludeCid && rawCid === String(criteria.excludeCid).trim()) {
        return null;
    }
    return `${resolvedBvid}+${rawCid}`;
}

export function resolveInitialStateBvid(initialState: RawInitialStateLike | null | undefined): string | null {
    if (!initialState) {
        return null;
    }
    return (
        normalizeBvidCandidate(initialState.bvid) ??
        normalizeBvidCandidate(initialState.toBvid) ??
        normalizeBvidCandidate(initialState.videoData?.bvid) ??
        normalizeBvidCandidate(initialState.videoInfo?.bvid) ??
        avToBvPure(initialState.aid) ??
        avToBvPure(initialState.videoData?.aid) ??
        avToBvPure(initialState.videoInfo?.aid)
    );
}

export function resolveInitialStateVideoId(
    initialState: RawInitialStateLike | null | undefined,
    criteria: VideoResolutionCriteria = {}
): string | null {
    if (!initialState) {
        return null;
    }
    const stateBvid = resolveInitialStateBvid(initialState);
    if (!stateBvid) {
        return null;
    }
    if (criteria.expectedBvid && stateBvid !== criteria.expectedBvid) {
        return null;
    }

    const statePage =
        typeof initialState.p === "number" && Number.isFinite(initialState.p) && initialState.p > 0
            ? Math.trunc(initialState.p)
            : 1;
    const targetPage =
        criteria.expectedPage !== null && criteria.expectedPage !== undefined ? criteria.expectedPage : statePage;

    const directVideoDataBvid =
        normalizeBvidCandidate(initialState.bvid) ?? normalizeBvidCandidate(initialState.videoData?.bvid);
    const directVideoInfoBvid =
        normalizeBvidCandidate(initialState.toBvid) ?? normalizeBvidCandidate(initialState.videoInfo?.bvid);

    let pages: ReadonlyArray<InitialStatePageEntryLike> | null = null;
    if (directVideoDataBvid === stateBvid && Array.isArray(initialState.videoData?.pages)) {
        pages = initialState.videoData.pages;
    } else if (directVideoInfoBvid === stateBvid && Array.isArray(initialState.videoInfo?.pages)) {
        pages = initialState.videoInfo.pages;
    } else if (!directVideoDataBvid && Array.isArray(initialState.videoData?.pages)) {
        pages = initialState.videoData.pages;
    }

    if (pages && pages.length > 0) {
        for (let i = 0; i < pages.length; i++) {
            const entry = pages[i];
            if (!entry || entry.page !== targetPage) {
                continue;
            }
            const entryCid = entry.cid !== null && entry.cid !== undefined ? String(entry.cid).trim() : "";
            if (!entryCid) {
                continue;
            }
            if (criteria.excludeCid && entryCid === String(criteria.excludeCid).trim()) {
                return null;
            }
            return `${stateBvid}+${entryCid}`;
        }
        if (criteria.expectedPage !== null && criteria.expectedPage !== undefined) {
            return null;
        }
    }

    if (criteria.expectedPage !== null && criteria.expectedPage !== undefined && statePage !== criteria.expectedPage) {
        return null;
    }

    const directCid = initialState.cid ?? initialState.videoData?.cid ?? initialState.videoInfo?.cid;
    const rawCid = directCid !== null && directCid !== undefined ? String(directCid).trim() : "";
    if (!rawCid) {
        return null;
    }
    if (criteria.excludeCid && rawCid === String(criteria.excludeCid).trim()) {
        return null;
    }
    return `${stateBvid}+${rawCid}`;
}

export function resolveInitialStateChannelId(
    initialState: RawInitialStateLike | null | undefined,
    expectedBvid?: string | null
): string | null {
    if (!initialState) {
        return null;
    }
    const stateBvid = resolveInitialStateBvid(initialState);
    const cleanExpected = normalizeBvidCandidate(expectedBvid);
    if (cleanExpected && stateBvid && stateBvid !== cleanExpected) {
        return null;
    }
    const rawMid = initialState.upData?.mid;
    if (rawMid === null || rawMid === undefined) {
        return null;
    }
    const mid = String(rawMid).trim();
    return POSITIVE_INT_RE.test(mid) ? mid : null;
}

export function resolveInitialStateDescription(
    initialState: RawInitialStateLike | null | undefined,
    expectedBvid?: string | null
): string | null {
    if (!initialState) {
        return null;
    }
    const stateBvid = resolveInitialStateBvid(initialState);
    const cleanExpected = normalizeBvidCandidate(expectedBvid);
    if (cleanExpected && stateBvid && stateBvid !== cleanExpected) {
        return null;
    }
    const desc = initialState.videoData?.desc;
    return typeof desc === "string" ? desc : null;
}
