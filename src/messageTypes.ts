//
// Message and Response Types
//

import type { HiddenPageItem } from "./content/cleanerCore";
import { NewVideoID, SegmentUUID, SponsorHideType, SponsorTime } from "./types";
import type { BuiltinFragment } from "./utils/builtinFragments";

interface BaseMessage {
    from?: string;
}

interface DefaultMessage {
    message:
    | "update"
    | "sponsorStart"
    | "getVideoID"
    | "getChannelID"
    | "getChannelInfo"
    | "getPageUploaderInfo"
    | "getPageHiddenItems"
    | "isChannelWhitelisted"
    | "submitTimes"
    | "refreshSegments"
    | "getLogs"
    | "closePopup"
    | "getBuiltinFragments";
}

interface MarkBuiltinFragmentMessage {
    message: "markBuiltinFragment";
    start: number;
    end: number;
    openMenu?: boolean;
}

interface BoolValueMessage {
    message: "whitelistChange";
    value: boolean;
}

interface IsInfoFoundMessage {
    message: "isInfoFound";
    updating: boolean;
}

interface SkipMessage {
    message: "unskip" | "reskip" | "selectSegment";
    UUID: SegmentUUID;
}

interface SubmitVoteMessage {
    message: "submitVote";
    type: number;
    UUID: SegmentUUID;
}

interface HideSegmentMessage {
    message: "hideSegment";
    type: SponsorHideType;
    UUID: SegmentUUID;
}

interface CopyToClipboardMessage {
    message: "copyToClipboard";
    text: string;
}

interface ImportSegmentsMessage {
    message: "importSegments";
    data: string;
}

interface KeyDownMessage {
    message: "keydown";
    key: string;
    keyCode: number;
    code: string;
    which: number;
    shiftKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    metaKey: boolean;
}

interface UpdateHiddenCountMessage {
    message: "updateHiddenCount";
    count: number;
}

export type Message = BaseMessage &
    (
        | DefaultMessage
        | MarkBuiltinFragmentMessage
        | BoolValueMessage
        | IsInfoFoundMessage
        | SkipMessage
        | SubmitVoteMessage
        | HideSegmentMessage
        | CopyToClipboardMessage
        | ImportSegmentsMessage
        | KeyDownMessage
        | UpdateHiddenCountMessage
    );

export interface IsInfoFoundMessageResponse {
    found: boolean;
    status: number;
    sponsorTimes: SponsorTime[];
    time: number;
}

interface GetVideoIdResponse {
    videoID: string;
}

export interface GetChannelIDResponse {
    channelID: string;
}

export interface GetChannelInfoResponse {
    channelID: string;
    channelName: string;
}

export interface GetPageUploaderInfoResponse {
    channelID: string;
    channelName: string;
    isSpacePage: boolean;
}

export interface GetPageHiddenItemsResponse {
    items: HiddenPageItem[];
    total: number;
}

export interface SponsorStartResponse {
    creatingSegment: boolean;
}

export interface IsChannelWhitelistedResponse {
    value: boolean;
}

export interface PageLogsResponse {
    page: {
        url: string;
        title: string;
        hidden: boolean;
        readyState: DocumentReadyState;
        capturedAt: string;
    };
    counts: {
        debug: number;
        warn: number;
        lifecycle: number;
    };
    lifecycleSummary: Record<string, SponsorBlockLifecycleStageSummary>;
    logs: {
        debug: string[];
        warn: string[];
        lifecycle: SponsorBlockLifecycleLogEntry[];
    };
}

export interface GetBuiltinFragmentsResponse {
    fragments: BuiltinFragment[];
}

export interface MarkBuiltinFragmentResponse {
    added: boolean;
    segments: SponsorTime[];
}

export type MessageResponse =
    | IsInfoFoundMessageResponse
    | GetVideoIdResponse
    | GetChannelIDResponse
    | GetChannelInfoResponse
    | GetPageUploaderInfoResponse
    | GetPageHiddenItemsResponse
    | SponsorStartResponse
    | IsChannelWhitelistedResponse
    | Record<string, never> // empty object response {}
    | VoteResponse
    | ImportSegmentsResponse
    | RefreshSegmentsResponse
    | PageLogsResponse
    | GetBuiltinFragmentsResponse
    | MarkBuiltinFragmentResponse;

export interface VoteResponse {
    successType: number;
    statusCode: number;
    responseText: string;
}

interface ImportSegmentsResponse {
    importedSegments: SponsorTime[];
}

export interface RefreshSegmentsResponse {
    hasVideo: boolean;
}

export interface TimeUpdateMessage {
    message: "time";
    time: number;
}

export type InfoUpdatedMessage = IsInfoFoundMessageResponse & {
    message: "infoUpdated";
};

export interface VideoChangedPopupMessage {
    message: "videoChanged";
    videoID: NewVideoID;
    whitelisted: boolean;
}

export interface HiddenItemsUpdatedPopupMessage {
    message: "hiddenItemsUpdated";
    count: number;
}

export type PopupMessage =
    | TimeUpdateMessage
    | InfoUpdatedMessage
    | VideoChangedPopupMessage
    | HiddenItemsUpdatedPopupMessage;
