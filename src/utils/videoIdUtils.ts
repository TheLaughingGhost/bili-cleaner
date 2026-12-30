import { NewVideoID, BVID, CID } from "../types";

export function parseBvidAndCidFromVideoId(videoId: NewVideoID | null): { bvId: BVID; cid: CID | null } {
    if (!videoId) {
        return { bvId: null as unknown as BVID, cid: null };
    }
    const [bvId, rawCid = null] = videoId.split("+") as [BVID, CID?];
    const cid = rawCid && rawCid.trim() !== "" ? rawCid : null;
    return { bvId, cid };
}
