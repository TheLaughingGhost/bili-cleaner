import {
    CreatorTypeId,
    CreatorTypeMark,
    normalizeCreatorTypeMarks,
    normalizeCreatorUid,
} from "../content/creatorTypesCore";
import type {
    SubmitCreatorTypesRequest,
    SubmitCreatorTypesResponse,
    VoteCreatorTypeRequest,
    VoteCreatorTypeResponse,
} from "./background/creatorTypeRequest";

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function fetchCreatorTypesByIds(
    creatorIds: readonly string[],
    ignoreCache = false
): Promise<Record<string, CreatorTypeMark[]>> {
    const cleanIds: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < creatorIds.length; i++) {
        const uid = normalizeCreatorUid(creatorIds[i]);
        if (uid && !seen.has(uid)) {
            seen.add(uid);
            cleanIds.push(uid);
        }
    }
    if (cleanIds.length === 0) {
        return {};
    }

    return new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage(
                { message: "getCreatorTypes", creatorIds: cleanIds, ignoreCache },
                (response: unknown) => {
                    if (chrome.runtime.lastError || !isRecord(response) || !isRecord(response.creators)) {
                        resolve({});
                        return;
                    }
                    const out: Record<string, CreatorTypeMark[]> = {};
                    const rawCreators = response.creators;
                    for (let i = 0; i < cleanIds.length; i++) {
                        const uid = cleanIds[i];
                        out[uid] = normalizeCreatorTypeMarks(rawCreators[uid]);
                    }
                    resolve(out);
                }
            );
        } catch {
            resolve({});
        }
    });
}

export async function submitCreatorTypes(
    params: SubmitCreatorTypesRequest
): Promise<SubmitCreatorTypesResponse> {
    return new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage(
                {
                    message: "submitCreatorTypes",
                    creatorId: params.creatorId,
                    creatorName: params.creatorName ?? "",
                    types: params.types,
                    note: params.note ?? "",
                },
                (response: unknown) => {
                    if (chrome.runtime.lastError || !isRecord(response)) {
                        resolve({
                            ok: false,
                            status: -1,
                            error: chrome.runtime.lastError?.message || "Failed to reach background worker",
                            marks: [],
                        });
                        return;
                    }
                    resolve({
                        ok: response.ok === true,
                        status: typeof response.status === "number" ? response.status : -1,
                        code: typeof response.code === "string" ? response.code : undefined,
                        error: typeof response.error === "string" ? response.error : undefined,
                        marks: normalizeCreatorTypeMarks(response.marks),
                    });
                }
            );
        } catch {
            resolve({
                ok: false,
                status: -1,
                error: "Failed to send request",
                marks: [],
            });
        }
    });
}

export async function voteOnCreatorType(
    params: VoteCreatorTypeRequest
): Promise<VoteCreatorTypeResponse> {
    return new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage(
                {
                    message: "voteCreatorType",
                    markId: params.markId,
                    creatorId: params.creatorId,
                    creatorType: params.creatorType,
                    voteType: params.voteType,
                },
                (response: unknown) => {
                    if (chrome.runtime.lastError || !isRecord(response)) {
                        resolve({
                            ok: false,
                            status: -1,
                            error: chrome.runtime.lastError?.message || "Failed to reach background worker",
                        });
                        return;
                    }
                    resolve({
                        ok: response.ok === true,
                        status: typeof response.status === "number" ? response.status : -1,
                        votes: typeof response.votes === "number" ? response.votes : undefined,
                        error: typeof response.error === "string" ? response.error : undefined,
                    });
                }
            );
        } catch {
            resolve({
                ok: false,
                status: -1,
                error: "Failed to send vote request",
            });
        }
    });
}

export type { CreatorTypeId, CreatorTypeMark, SubmitCreatorTypesResponse, VoteCreatorTypeResponse };
