import { BVID, Category, SponsorTime } from "../../types";

export interface FetchResponse {
    responseText: string;
    status: number;
    ok: boolean;
    retryAfter?: string;
}

export interface RequestClientOptions {
    httpsOnly?: boolean;
    /** Per-request transport timeout, in milliseconds. */
    timeoutMs?: number;
    /** ; true , false . */
    retry?: boolean;
    maxResponseBytes?: number;
    /** ,  ok: false  HTTP ; . */
    validateResponse?: (response: FetchResponse) => boolean;
    /** ; false , . */
    recordFailure?: boolean;
    /** ,  true; . */
    switchOnRetrySuccess?: boolean;
}

export interface SegmentResponse {
    segments: SponsorTime[] | null;
    /** Original candidates retained independently of category, display and action filters. */
    rawSegments?: SponsorTime[];
    status: number;
}

export type LabelBlock = Record<BVID, Category>;
