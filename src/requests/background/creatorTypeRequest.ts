import Config from "../../config";
import {
    CreatorTypeId,
    CreatorTypeMark,
    isCreatorTypeId,
    normalizeCreatorTypeMarks,
    normalizeCreatorUid,
} from "../../content/creatorTypesCore";
import { getVideoIDHash } from "../../utils/hash";
import { generateUserID } from "../../utils/setup";
import { callAPI } from "../background-request-proxy";
import { CreatorTypePrefixBucket, creatorTypesCache } from "./backgroundCache";

const MAX_PREFIXES_PER_BATCH = 40;

export interface SubmitCreatorTypesRequest {
    creatorId: string;
    creatorName?: string;
    types: CreatorTypeId[];
    note?: string;
}

export interface SubmitCreatorTypesResponse {
    ok: boolean;
    status: number;
    code?: string;
    error?: string;
    marks: CreatorTypeMark[];
}

export interface VoteCreatorTypeRequest {
    markId?: string;
    creatorId: string;
    creatorType: CreatorTypeId;
    voteType: 0 | 1 | 20;
}

export interface VoteCreatorTypeResponse {
    ok: boolean;
    status: number;
    votes?: number;
    error?: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseJsonSafely(raw: string): unknown {
    if (!raw || !raw.trim()) {
        return null;
    }
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function parsePrefixBucketList(rawList: unknown): CreatorTypePrefixBucket[] {
    if (!Array.isArray(rawList)) {
        return [];
    }
    const buckets: CreatorTypePrefixBucket[] = [];
    for (let i = 0; i < rawList.length; i++) {
        const entry = rawList[i];
        if (!isPlainRecord(entry)) {
            continue;
        }
        const creatorId = normalizeCreatorUid(entry.creatorId);
        if (!creatorId) {
            continue;
        }
        const creatorName = typeof entry.creatorName === "string" ? entry.creatorName.trim().slice(0, 80) : "";
        const types = normalizeCreatorTypeMarks(entry.types);
        buckets.push({ creatorId, creatorName, types });
    }
    return buckets;
}

function notifyBilibiliTabsCreatorTypesUpdated(creatorId: string): void {
    try {
        chrome.tabs.query({ url: ["*://*.bilibili.com/*"] }, (tabs) => {
            if (chrome.runtime.lastError || !Array.isArray(tabs)) {
                return;
            }
            for (let i = 0; i < tabs.length; i++) {
                const tabId = tabs[i]?.id;
                if (typeof tabId !== "number") {
                    continue;
                }
                chrome.tabs.sendMessage(tabId, { message: "creatorTypesUpdated", creatorId }, () => {
                    void chrome.runtime.lastError;
                });
            }
        });
    } catch {
        // Ignore tab notification errors when tabs API is unavailable.
    }
}

async function getCreatorHashPrefix(creatorId: string): Promise<string> {
    const digest = await getVideoIDHash(creatorId);
    return digest.slice(0, 4).toLowerCase();
}

export async function getCreatorTypesByIdsBackground(
    rawCreatorIds: readonly string[],
    ignoreCache = false
): Promise<Record<string, CreatorTypeMark[]>> {
    await Config.ready;

    const uniqueIds: string[] = [];
    const seenIds = new Set<string>();
    if (Array.isArray(rawCreatorIds)) {
        for (let i = 0; i < rawCreatorIds.length; i++) {
            const clean = normalizeCreatorUid(rawCreatorIds[i]);
            if (clean && !seenIds.has(clean)) {
                seenIds.add(clean);
                uniqueIds.push(clean);
            }
        }
    }

    const result: Record<string, CreatorTypeMark[]> = {};
    if (uniqueIds.length === 0) {
        return result;
    }

    const uidToPrefix = new Map<string, string>();
    const uniquePrefixes: string[] = [];
    const seenPrefixes = new Set<string>();

    for (let i = 0; i < uniqueIds.length; i++) {
        const uid = uniqueIds[i];
        const prefix = await getCreatorHashPrefix(uid);
        uidToPrefix.set(uid, prefix);
        if (!seenPrefixes.has(prefix)) {
            seenPrefixes.add(prefix);
            uniquePrefixes.push(prefix);
        }
    }

    const prefixBuckets = new Map<string, CreatorTypePrefixBucket[]>();
    const missingPrefixes: string[] = [];

    for (let i = 0; i < uniquePrefixes.length; i++) {
        const prefix = uniquePrefixes[i];
        if (ignoreCache) {
            await creatorTypesCache.delete(prefix);
            missingPrefixes.push(prefix);
            continue;
        }
        const cached = await creatorTypesCache.get(prefix, true);
        if (cached !== undefined) {
            prefixBuckets.set(prefix, cached);
        } else {
            missingPrefixes.push(prefix);
        }
    }

    for (let offset = 0; offset < missingPrefixes.length; offset += MAX_PREFIXES_PER_BATCH) {
        const batch = missingPrefixes.slice(offset, offset + MAX_PREFIXES_PER_BATCH);
        const response = await callAPI(
            "GET",
            "/api/creatorTypes",
            { prefixes: batch.join(",") },
            ignoreCache
        );
        if (!response.ok || response.status !== 200) {
            continue;
        }

        const parsed = parseJsonSafely(response.responseText);
        if (!isPlainRecord(parsed) || !isPlainRecord(parsed.prefixes)) {
            continue;
        }
        const prefixesObj = parsed.prefixes;
        for (let j = 0; j < batch.length; j++) {
            const p = batch[j];
            const bucket = parsePrefixBucketList(prefixesObj[p]);
            prefixBuckets.set(p, bucket);
            await creatorTypesCache.set(p, bucket);
        }
    }

    for (let i = 0; i < uniqueIds.length; i++) {
        const uid = uniqueIds[i];
        const prefix = uidToPrefix.get(uid);
        const bucket = prefix ? prefixBuckets.get(prefix) : undefined;
        let matchedMarks: CreatorTypeMark[] = [];
        if (bucket) {
            for (let j = 0; j < bucket.length; j++) {
                if (bucket[j].creatorId === uid) {
                    matchedMarks = bucket[j].types;
                    break;
                }
            }
        }
        result[uid] = matchedMarks;
    }

    return result;
}

export async function submitCreatorTypesBackground(
    params: SubmitCreatorTypesRequest
): Promise<SubmitCreatorTypesResponse> {
    await Config.ready;

    const cleanId = normalizeCreatorUid(params.creatorId);
    if (!cleanId) {
        return { ok: false, status: 400, error: "Invalid creator ID", marks: [] };
    }

    const cleanTypes: CreatorTypeId[] = [];
    const seenTypes = new Set<string>();
    if (Array.isArray(params.types)) {
        for (let i = 0; i < params.types.length; i++) {
            const candidate = params.types[i];
            if (isCreatorTypeId(candidate) && !seenTypes.has(candidate)) {
                seenTypes.add(candidate);
                cleanTypes.push(candidate);
            }
        }
    }
    if (cleanTypes.length === 0) {
        return { ok: false, status: 400, error: "At least one creator type is required", marks: [] };
    }

    if (!Config.config.userID) {
        Config.config.userID = generateUserID();
    }

    const response = await callAPI(
        "POST",
        "/api/creatorTypes",
        {
            userID: Config.config.userID,
            creatorId: cleanId,
            creatorName: typeof params.creatorName === "string" ? params.creatorName.trim().slice(0, 80) : "",
            types: cleanTypes,
            note: typeof params.note === "string" ? params.note.trim().slice(0, 160) : "",
        },
        true
    );

    const parsed = parseJsonSafely(response.responseText);
    if (!response.ok) {
        const code = isPlainRecord(parsed) && typeof parsed.code === "string" ? parsed.code : undefined;
        const error =
            isPlainRecord(parsed) && typeof parsed.error === "string"
                ? parsed.error
                : `Server error (${response.status})`;
        return {
            ok: false,
            status: response.status,
            code,
            error,
            marks: [],
        };
    }

    const marks = normalizeCreatorTypeMarks(parsed);
    const prefix = await getCreatorHashPrefix(cleanId);
    await creatorTypesCache.delete(prefix);
    notifyBilibiliTabsCreatorTypesUpdated(cleanId);

    return {
        ok: true,
        status: response.status,
        marks,
    };
}

export async function voteCreatorTypeBackground(
    params: VoteCreatorTypeRequest
): Promise<VoteCreatorTypeResponse> {
    await Config.ready;

    const cleanId = normalizeCreatorUid(params.creatorId);
    if (!cleanId || !isCreatorTypeId(params.creatorType)) {
        return { ok: false, status: 400, error: "Invalid creator type vote request" };
    }

    if (!Config.config.userID) {
        Config.config.userID = generateUserID();
    }

    const payload: Record<string, unknown> = {
        userID: Config.config.userID,
        creatorId: cleanId,
        creatorType: params.creatorType,
        type: params.voteType,
    };
    if (typeof params.markId === "string" && params.markId.trim()) {
        payload.UUID = params.markId.trim();
    }

    const response = await callAPI("POST", "/api/voteOnCreatorType", payload, true);
    const parsed = parseJsonSafely(response.responseText);

    if (!response.ok) {
        const error =
            isPlainRecord(parsed) && typeof parsed.error === "string"
                ? parsed.error
                : `Server error (${response.status})`;
        return {
            ok: false,
            status: response.status,
            error,
        };
    }

    const votes =
        isPlainRecord(parsed) && typeof parsed.votes === "number" && Number.isFinite(parsed.votes)
            ? Math.round(parsed.votes)
            : undefined;

    const prefix = await getCreatorHashPrefix(cleanId);
    await creatorTypesCache.delete(prefix);
    notifyBilibiliTabsCreatorTypesUpdated(cleanId);

    return {
        ok: true,
        status: response.status,
        votes,
    };
}
