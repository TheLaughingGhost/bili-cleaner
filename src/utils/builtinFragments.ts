import type { SponsorTime } from "../types";

export interface BuiltinFragment {
    title: string;
    start: number;
    end: number;
    type?: number;
}

interface RawBilibiliViewPoint {
    content?: unknown;
    from?: unknown;
    to?: unknown;
    type?: unknown;
}

interface BilibiliPlayerV2Payload {
    code?: unknown;
    data?: {
        cid?: unknown;
        view_points?: unknown;
    } | null;
}

const MAX_CACHE_ENTRIES = 50;
const MIN_FRAGMENT_DURATION_SECONDS = 0.05;
const MATCH_TOLERANCE_SECONDS = 0.5;

const fragmentCache = new Map<string, BuiltinFragment[]>();
const inFlightRequests = new Map<string, Promise<BuiltinFragment[]>>();

function roundTime(seconds: number): number {
    return Math.round((seconds + Number.EPSILON) * 1000) / 1000;
}

function clampFragmentsToDuration(fragments: BuiltinFragment[], videoDuration?: number): BuiltinFragment[] {
    const hasValidDuration = typeof videoDuration === "number" && Number.isFinite(videoDuration) && videoDuration > 0;
    if (!hasValidDuration) {
        return fragments.map((fragment) => ({ ...fragment }));
    }

    const maxEnd = roundTime(videoDuration);
    const result: BuiltinFragment[] = [];
    for (const fragment of fragments) {
        const start = Math.max(0, roundTime(fragment.start));
        const end = Math.min(maxEnd, roundTime(fragment.end));
        if (end - start < MIN_FRAGMENT_DURATION_SECONDS) {
            continue;
        }
        result.push({
            ...fragment,
            start,
            end,
        });
    }
    return result;
}

export function parseBuiltinFragments(rawViewPoints: unknown, videoDuration?: number): BuiltinFragment[] {
    if (!Array.isArray(rawViewPoints) || rawViewPoints.length === 0) {
        return [];
    }

    const hasValidDuration = typeof videoDuration === "number" && Number.isFinite(videoDuration) && videoDuration > 0;
    const maxEnd = hasValidDuration ? roundTime(videoDuration) : null;
    const parsed: BuiltinFragment[] = [];

    for (let i = 0; i < rawViewPoints.length; i++) {
        const entry = rawViewPoints[i] as RawBilibiliViewPoint | null | undefined;
        if (!entry || typeof entry !== "object") {
            continue;
        }

        const rawFrom = Number(entry.from);
        const rawTo = Number(entry.to);
        if (!Number.isFinite(rawFrom) || !Number.isFinite(rawTo) || rawFrom < 0) {
            continue;
        }

        const start = Math.max(0, roundTime(rawFrom));
        const clampedTo = maxEnd !== null ? Math.min(rawTo, maxEnd) : rawTo;
        const end = roundTime(clampedTo);
        if (end - start < MIN_FRAGMENT_DURATION_SECONDS) {
            continue;
        }

        const rawTitle = typeof entry.content === "string" ? entry.content.trim() : "";
        const title = rawTitle || `Chapter #${parsed.length + 1}`;
        const type = typeof entry.type === "number" && Number.isFinite(entry.type) ? entry.type : undefined;

        const existingIndex = parsed.findIndex(
            (item) =>
                Math.abs(item.start - start) < MATCH_TOLERANCE_SECONDS &&
                Math.abs(item.end - end) < MATCH_TOLERANCE_SECONDS
        );
        if (existingIndex !== -1) {
            if (!parsed[existingIndex].title && title) {
                parsed[existingIndex].title = title;
            }
            continue;
        }

        const fragment: BuiltinFragment = { title, start, end };
        if (type !== undefined) {
            fragment.type = type;
        }
        parsed.push(fragment);
    }

    parsed.sort((a, b) => a.start - b.start || a.end - b.end);
    return parsed;
}

export function isBuiltinFragmentMarked(
    fragment: Pick<BuiltinFragment, "start" | "end">,
    segments: ReadonlyArray<Pick<SponsorTime, "segment">> | null | undefined
): boolean {
    if (!Array.isArray(segments) || segments.length === 0) {
        return false;
    }

    return segments.some(
        (item) =>
            Array.isArray(item?.segment) &&
            item.segment.length === 2 &&
            Math.abs(item.segment[0] - fragment.start) < MATCH_TOLERANCE_SECONDS &&
            Math.abs(item.segment[1] - fragment.end) < MATCH_TOLERANCE_SECONDS
    );
}

function saveToCache(key: string, fragments: BuiltinFragment[]): void {
    if (fragmentCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = fragmentCache.keys().next().value;
        if (oldestKey !== undefined) {
            fragmentCache.delete(oldestKey);
        }
    }
    fragmentCache.set(key, fragments);
}

async function fetchViewPointsFromEndpoint(
    endpoint: string,
    expectedCid: string,
    fetchImpl: typeof fetch
): Promise<{ ok: boolean; fragments: BuiltinFragment[] }> {
    try {
        const response = await fetchImpl(endpoint, { credentials: "include" });
        if (!response.ok) {
            return { ok: false, fragments: [] };
        }
        const payload = (await response.json()) as BilibiliPlayerV2Payload | null;
        if (!payload || payload.code !== 0 || !payload.data || typeof payload.data !== "object") {
            return { ok: false, fragments: [] };
        }

        const responseCid = payload.data.cid;
        if (responseCid !== undefined && responseCid !== null && String(responseCid) !== expectedCid) {
            return { ok: false, fragments: [] };
        }

        return {
            ok: true,
            fragments: parseBuiltinFragments(payload.data.view_points),
        };
    } catch {
        return { ok: false, fragments: [] };
    }
}

export async function fetchBuiltinFragments(
    bvid: string | null | undefined,
    cid: string | number | null | undefined,
    videoDuration?: number,
    fetchImpl: typeof fetch = globalThis.fetch?.bind(globalThis)
): Promise<BuiltinFragment[]> {
    const cleanBvid = typeof bvid === "string" ? bvid.trim() : "";
    const cleanCid = cid !== undefined && cid !== null ? String(cid).trim() : "";
    if (!cleanBvid || !cleanCid || typeof fetchImpl !== "function") {
        return [];
    }

    const cacheKey = `${cleanBvid}+${cleanCid}`;
    const cached = fragmentCache.get(cacheKey);
    if (cached) {
        return clampFragmentsToDuration(cached, videoDuration);
    }

    let pending = inFlightRequests.get(cacheKey);
    if (!pending) {
        const query = `bvid=${encodeURIComponent(cleanBvid)}&cid=${encodeURIComponent(cleanCid)}`;
        const endpoints = [
            `https://api.bilibili.com/x/player/wbi/v2?${query}`,
            `https://api.bilibili.com/x/player/v2?${query}`,
        ];

        pending = (async () => {
            for (const endpoint of endpoints) {
                const result = await fetchViewPointsFromEndpoint(endpoint, cleanCid, fetchImpl);
                if (result.ok) {
                    saveToCache(cacheKey, result.fragments);
                    return result.fragments;
                }
            }
            return [];
        })().finally(() => {
            inFlightRequests.delete(cacheKey);
        });

        inFlightRequests.set(cacheKey, pending);
    }

    const fragments = await pending;
    return clampFragmentsToDuration(fragments, videoDuration);
}

export function clearBuiltinFragmentsCache(): void {
    fragmentCache.clear();
    inFlightRequests.clear();
}
