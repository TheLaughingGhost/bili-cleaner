import Config, { VideoDownvotes } from "./config";
import {
    BVID,
    Category,
    CategorySelection,
    CategorySkipOption,
    SponsorHideType,
    SponsorTime,
} from "./types";
import { findValidElementFromSelector } from "./utils/dom";
import { mergeTimestampRanges } from "./utils/genericUtils";
import { getHash, getVideoIDHash } from "./utils/hash";
import { getActivePlayerVideo } from "./utils/pageUtils";
import { getPlayerSurface } from "./player/PlayerSurface";

export { mergeTimestampRanges };

const MAX_TRACKED_DOWNVOTE_VIDEOS = 10000;

export default class Utils {
    /**
     * Merges any overlapping timestamp ranges into single segments and returns them as a new array.
     */
    getMergedTimestamps(timestamps: number[][]): [number, number][] {
        return mergeTimestampRanges(timestamps);
    }

    /**
     * Returns the total duration of the timestamps, taking into account overlaps.
     */
    getTimestampsDuration(timestamps: number[][]): number {
        const merged = mergeTimestampRanges(timestamps);
        let total = 0;
        for (let i = 0; i < merged.length; i++) {
            total += merged[i][1] - merged[i][0];
        }
        return total;
    }

    getSponsorIndexFromUUID(sponsorTimes: SponsorTime[], UUID: string): number {
        for (let i = 0; i < sponsorTimes.length; i++) {
            if (sponsorTimes[i].UUID === UUID) {
                return i;
            }
        }

        return -1;
    }

    getSponsorTimeFromUUID(sponsorTimes: SponsorTime[], UUID: string): SponsorTime {
        return sponsorTimes[this.getSponsorIndexFromUUID(sponsorTimes, UUID)];
    }

    getCategorySelection(category: Category): CategorySelection {
        for (const selection of Config.config.categorySelections) {
            if (selection.name === category) {
                return selection;
            }
        }
        return {
            name: category,
            option: CategorySkipOption.Disabled,
        };
    }

    findReferenceNode(): HTMLElement | null {
        const video = getActivePlayerVideo();
        const host = video && getPlayerSurface(video).overlayHost(video);
        if (host) {
            return host;
        }
        return findValidElementFromSelector([".bpx-player-video-area"]);
    }

    async addHiddenSegment(videoID: BVID, segmentUUID: string, hidden: SponsorHideType): Promise<void> {
        if (
            (chrome.extension.inIncognitoContext && !Config.config.trackDownvotesInPrivate) ||
            !Config.config.trackDownvotes
        ) {
            return;
        }

        const hashedVideoID = (await getVideoIDHash(videoID)).slice(0, 4);
        const UUIDHash = await getHash(segmentUUID, 1);

        const allDownvotes = Config.local.downvotedSegments;
        const currentVideoData: VideoDownvotes = allDownvotes[hashedVideoID] || { segments: [], lastAccess: 0 };

        currentVideoData.lastAccess = Date.now();
        const existingIndex = currentVideoData.segments.findIndex((segment) => segment.uuid === UUIDHash);
        if (hidden === SponsorHideType.Visible) {
            if (existingIndex !== -1) {
                currentVideoData.segments.splice(existingIndex, 1);
            }

            if (currentVideoData.segments.length === 0) {
                delete allDownvotes[hashedVideoID];
            }
        } else {
            if (existingIndex !== -1) {
                currentVideoData.segments[existingIndex].hidden = hidden;
            } else {
                currentVideoData.segments.push({
                    uuid: UUIDHash,
                    hidden,
                });
            }

            allDownvotes[hashedVideoID] = currentVideoData;
        }

        const entries = Object.entries(allDownvotes);
        if (entries.length > MAX_TRACKED_DOWNVOTE_VIDEOS) {
            let oldestKey: string | null = null;
            let oldestAccess = Number.POSITIVE_INFINITY;
            for (let i = 0; i < entries.length; i++) {
                const [key, data] = entries[i];
                if (data.lastAccess < oldestAccess) {
                    oldestAccess = data.lastAccess;
                    oldestKey = key;
                }
            }

            if (oldestKey !== null) {
                delete allDownvotes[oldestKey];
            }
        }

        Config.forceLocalUpdate("downvotedSegments");
    }

    biliBiliPlayerDanmakuInputBlur(): void {
        setTimeout(() => document.querySelector<HTMLInputElement>("input.bpx-player-dm-input")?.blur(), 0);
    }
}
