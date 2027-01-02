export type CreatorTypeId =
    | "marketing"
    | "ai_slop"
    | "clickbait"
    | "reuploader"
    | "heavy_ad"
    | "drama"
    | "nsfw_bait";

export type CreatorTypeAction = "off" | "badge" | "hide";

export type CreatorTypeActionsMap = Record<CreatorTypeId, CreatorTypeAction>;

export interface CreatorTypeMeta {
    id: CreatorTypeId;
    color: string;
    labelKey: string;
    defaultLabel: string;
    descKey: string;
    defaultDesc: string;
}

export interface CreatorTypeMark {
    UUID: string;
    id: string;
    creatorId: string;
    creatorName: string;
    creatorType: CreatorTypeId;
    votes: number;
    locked: number;
    note: string;
    source: string;
    updatedAt: number;
}

export interface CreatorLocalMarkEntry {
    creatorId: string;
    creatorName: string;
    creatorType: CreatorTypeId;
    vote: 1 | -1;
    updatedAt: number;
}

export interface CreatorAllowEntry {
    id: string;
    name: string;
}

export interface EffectiveCreatorTypeMark {
    UUID: string;
    creatorId: string;
    creatorName: string;
    creatorType: CreatorTypeId;
    votes: number;
    locked: number;
    note: string;
    localVote: 1 | -1 | 0;
    fromServer: boolean;
}

export interface CreatorTypesEvalConfig {
    enableCreatorCleaner?: boolean;
    cleanerEnableCreatorTypes?: boolean;
    cleanerCreatorTypeActions?: Partial<Record<CreatorTypeId, CreatorTypeAction>>;
    cleanerCreatorTypeMinVotes?: number;
    cleanerCreatorTypeLocalMarks?: readonly CreatorLocalMarkEntry[];
    cleanerCreatorTypeAllowList?: readonly CreatorAllowEntry[];
}

export interface CreatorTypesEvaluation {
    shouldHide: boolean;
    isExempt: boolean;
    hideMark: EffectiveCreatorTypeMark | null;
    badgeMarks: EffectiveCreatorTypeMark[];
    activeMarks: EffectiveCreatorTypeMark[];
}

export const CREATOR_TYPE_IDS: readonly CreatorTypeId[] = [
    "marketing",
    "ai_slop",
    "clickbait",
    "reuploader",
    "heavy_ad",
    "drama",
    "nsfw_bait",
];

export const CREATOR_TYPE_CATALOG: readonly CreatorTypeMeta[] = [
    {
        id: "marketing",
        color: "#f97316",
        labelKey: "bcCreatorTypeMarketing",
        defaultLabel: "Marketing / Content Farm",
        descKey: "bcCreatorTypeMarketingDesc",
        defaultDesc: "Mass-produced marketing accounts, template commentary, and engagement farms.",
    },
    {
        id: "ai_slop",
        color: "#a855f7",
        labelKey: "bcCreatorTypeAiSlop",
        defaultLabel: "AI Slop",
        descKey: "bcCreatorTypeAiSlopDesc",
        defaultDesc: "Low-effort AI-generated voiceovers, scripts, or synthetic video spam.",
    },
    {
        id: "clickbait",
        color: "#eab308",
        labelKey: "bcCreatorTypeClickbait",
        defaultLabel: "Clickbait / Ragebait",
        descKey: "bcCreatorTypeClickbaitDesc",
        defaultDesc: "Misleading thumbnails, sensationalized titles, or deliberate outrage bait.",
    },
    {
        id: "reuploader",
        color: "#06b6d4",
        labelKey: "bcCreatorTypeReuploader",
        defaultLabel: "Re-uploader / Clip Farm",
        descKey: "bcCreatorTypeReuploaderDesc",
        defaultDesc: "Uncredited repost accounts, stolen compilations, or low-effort clip farms.",
    },
    {
        id: "heavy_ad",
        color: "#ef4444",
        labelKey: "bcCreatorTypeHeavyAd",
        defaultLabel: "Heavy Ad / Promo",
        descKey: "bcCreatorTypeHeavyAdDesc",
        defaultDesc: "Channels primarily dedicated to undisclosed ads, paid shills, or product pitches.",
    },
    {
        id: "drama",
        color: "#ec4899",
        labelKey: "bcCreatorTypeDrama",
        defaultLabel: "Drama / Gossip",
        descKey: "bcCreatorTypeDramaDesc",
        defaultDesc: "Rumor mills, tabloid gossip, and manufactured creator drama.",
    },
    {
        id: "nsfw_bait",
        color: "#f43f5e",
        labelKey: "bcCreatorTypeNsfwBait",
        defaultLabel: "Thirst-Trap / NSFW Bait",
        descKey: "bcCreatorTypeNsfwBaitDesc",
        defaultDesc: "Borderline suggestive thumbnails or repetitive thirst-trap bait.",
    },
];

const CREATOR_TYPE_SET = new Set<string>(CREATOR_TYPE_IDS);
const VALID_UID_RE = /^\d{1,20}$/;
const MAX_NAME_LENGTH = 80;
const MAX_NOTE_LENGTH = 160;
const MAX_LOCAL_MARKS = 500;
export const DEFAULT_CREATOR_TYPE_MIN_VOL = 1;
export const MIN_CREATOR_TYPE_VOTES = 1;
export const MAX_CREATOR_TYPE_VOTES = 100;

function assertNeverLocal(value: never): never {
    throw new Error(`Unexpected value: ${String(value)}`);
}

export function isCreatorTypeId(value: unknown): value is CreatorTypeId {
    return typeof value === "string" && CREATOR_TYPE_SET.has(value);
}

export function isCreatorTypeAction(value: unknown): value is CreatorTypeAction {
    return value === "off" || value === "badge" || value === "hide";
}

export function getCreatorTypeMeta(id: CreatorTypeId): CreatorTypeMeta {
    for (let i = 0; i < CREATOR_TYPE_CATALOG.length; i++) {
        if (CREATOR_TYPE_CATALOG[i].id === id) {
            return CREATOR_TYPE_CATALOG[i];
        }
    }
    return CREATOR_TYPE_CATALOG[0];
}

export function createDefaultCreatorTypeActions(): CreatorTypeActionsMap {
    return {
        marketing: "badge",
        ai_slop: "badge",
        clickbait: "badge",
        reuploader: "badge",
        heavy_ad: "badge",
        drama: "badge",
        nsfw_bait: "badge",
    };
}

export function normalizeCreatorTypeActions(raw: unknown): CreatorTypeActionsMap {
    const defaults = createDefaultCreatorTypeActions();
    if (!raw || typeof raw !== "object") {
        return defaults;
    }
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
        obj[k] = v;
    }
    for (let i = 0; i < CREATOR_TYPE_IDS.length; i++) {
        const id = CREATOR_TYPE_IDS[i];
        const candidate = obj[id];
        if (isCreatorTypeAction(candidate)) {
            defaults[id] = candidate;
        }
    }
    return defaults;
}

export function normalizeCreatorTypeMinVotes(raw: unknown): number {
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
        return DEFAULT_CREATOR_TYPE_MIN_VOL;
    }
    const rounded = Math.round(raw);
    if (rounded < MIN_CREATOR_TYPE_VOTES) {
        return MIN_CREATOR_TYPE_VOTES;
    }
    if (rounded > MAX_CREATOR_TYPE_VOTES) {
        return MAX_CREATOR_TYPE_VOTES;
    }
    return rounded;
}

export function normalizeCreatorUid(raw: unknown): string {
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
        const str = String(Math.floor(raw));
        return VALID_UID_RE.test(str) ? str : "";
    }
    if (typeof raw !== "string") {
        return "";
    }
    const trimmed = raw.trim();
    return VALID_UID_RE.test(trimmed) ? trimmed : "";
}

export function parseCreatorLookupInput(input: string): { id: string; name: string } | null {
    const trimmed = String(input || "").trim();
    if (!trimmed) {
        return null;
    }
    const spaceMatch = trimmed.match(/space\.bilibili\.com\/(?:[a-zA-Z-]+\/)?(\d{1,20})(?:[/?#]|$)/);
    if (spaceMatch) {
        return { id: spaceMatch[1], name: `UID ${spaceMatch[1]}` };
    }
    const prefixed = trimmed.match(/^(?:uid\s*:?\s*|#)(\d{1,20})$/i);
    if (prefixed) {
        return { id: prefixed[1], name: `UID ${prefixed[1]}` };
    }
    if (VALID_UID_RE.test(trimmed)) {
        return { id: trimmed, name: `UID ${trimmed}` };
    }
    return null;
}

export function getCreatorLocalMarkKey(creatorId: string, creatorType: CreatorTypeId): string {
    return `${creatorId}|${creatorType}`;
}

export function normalizeCreatorLocalMarks(raw: unknown): CreatorLocalMarkEntry[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const byKey = new Map<string, CreatorLocalMarkEntry>();
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!item || typeof item !== "object") {
            continue;
        }
        const creatorId = "creatorId" in item ? normalizeCreatorUid(item.creatorId) : "";
        const creatorType = "creatorType" in item && isCreatorTypeId(item.creatorType) ? item.creatorType : null;
        if (!creatorId || !creatorType) {
            continue;
        }
        const rawVote = "vote" in item ? item.vote : 1;
        const vote: 1 | -1 = rawVote === -1 ? -1 : 1;
        const creatorName =
            "creatorName" in item && typeof item.creatorName === "string"
                ? item.creatorName.trim().slice(0, MAX_NAME_LENGTH)
                : "";
        const updatedAt =
            "updatedAt" in item && typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt) && item.updatedAt > 0
                ? Math.round(item.updatedAt)
                : 0;
        const key = getCreatorLocalMarkKey(creatorId, creatorType);
        const existing = byKey.get(key);
        if (!existing || updatedAt >= existing.updatedAt) {
            byKey.set(key, {
                creatorId,
                creatorName: creatorName || existing?.creatorName || `UID ${creatorId}`,
                creatorType,
                vote,
                updatedAt,
            });
        }
    }
    return Array.from(byKey.values())
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, MAX_LOCAL_MARKS);
}

export function upsertCreatorLocalMark(
    list: readonly CreatorLocalMarkEntry[],
    entry: CreatorLocalMarkEntry
): CreatorLocalMarkEntry[] {
    const normalized = normalizeCreatorLocalMarks(list);
    const cleanId = normalizeCreatorUid(entry.creatorId);
    if (!cleanId || !isCreatorTypeId(entry.creatorType)) {
        return normalized;
    }
    const key = getCreatorLocalMarkKey(cleanId, entry.creatorType);
    const filtered = normalized.filter((item) => getCreatorLocalMarkKey(item.creatorId, item.creatorType) !== key);
    const next: CreatorLocalMarkEntry = {
        creatorId: cleanId,
        creatorName: entry.creatorName.trim().slice(0, MAX_NAME_LENGTH) || `UID ${cleanId}`,
        creatorType: entry.creatorType,
        vote: entry.vote === -1 ? -1 : 1,
        updatedAt: Number.isFinite(entry.updatedAt) && entry.updatedAt > 0 ? Math.round(entry.updatedAt) : Date.now(),
    };
    return [next, ...filtered].slice(0, MAX_LOCAL_MARKS);
}

export function removeCreatorLocalMark(
    list: readonly CreatorLocalMarkEntry[],
    creatorId: string,
    creatorType: CreatorTypeId
): CreatorLocalMarkEntry[] {
    const cleanId = normalizeCreatorUid(creatorId);
    if (!cleanId) {
        return normalizeCreatorLocalMarks(list);
    }
    const key = getCreatorLocalMarkKey(cleanId, creatorType);
    return normalizeCreatorLocalMarks(list).filter(
        (item) => getCreatorLocalMarkKey(item.creatorId, item.creatorType) !== key
    );
}

export function normalizeCreatorTypeMarks(raw: unknown): CreatorTypeMark[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const byKey = new Map<string, CreatorTypeMark>();
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!item || typeof item !== "object") {
            continue;
        }
        const creatorId = "creatorId" in item ? normalizeCreatorUid(item.creatorId) : "";
        const creatorType = "creatorType" in item && isCreatorTypeId(item.creatorType) ? item.creatorType : null;
        if (!creatorId || !creatorType) {
            continue;
        }
        const rawUuid =
            "UUID" in item && typeof item.UUID === "string"
                ? item.UUID.trim()
                : "id" in item && typeof item.id === "string"
                  ? item.id.trim()
                  : "";
        const id = rawUuid || `${creatorId}:${creatorType}`;
        const creatorName =
            "creatorName" in item && typeof item.creatorName === "string"
                ? item.creatorName.trim().slice(0, MAX_NAME_LENGTH)
                : "";
        const votes =
            "votes" in item && typeof item.votes === "number" && Number.isFinite(item.votes)
                ? Math.round(item.votes)
                : 0;
        const locked =
            "locked" in item && typeof item.locked === "number" && Number.isFinite(item.locked)
                ? item.locked !== 0
                    ? 1
                    : 0
                : 0;
        const note =
            "note" in item && typeof item.note === "string"
                ? item.note.trim().slice(0, MAX_NOTE_LENGTH)
                : "";
        const source =
            "source" in item && typeof item.source === "string" && item.source.trim()
                ? item.source.trim().slice(0, 32)
                : "cf-node";
        const updatedAt =
            "updatedAt" in item && typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt)
                ? Math.round(item.updatedAt)
                : 0;

        byKey.set(getCreatorLocalMarkKey(creatorId, creatorType), {
            UUID: id,
            id,
            creatorId,
            creatorName,
            creatorType,
            votes,
            locked,
            note,
            source,
            updatedAt,
        });
    }
    return Array.from(byKey.values()).sort((a, b) => {
        if (b.votes !== a.votes) {
            return b.votes - a.votes;
        }
        return CREATOR_TYPE_IDS.indexOf(a.creatorType) - CREATOR_TYPE_IDS.indexOf(b.creatorType);
    });
}

export function getEffectiveCreatorMarks(
    creatorId: string,
    serverMarks: readonly CreatorTypeMark[],
    localMarks: readonly CreatorLocalMarkEntry[],
    minVotes: number
): EffectiveCreatorTypeMark[] {
    const cleanId = normalizeCreatorUid(creatorId);
    if (!cleanId) {
        return [];
    }
    const threshold = normalizeCreatorTypeMinVotes(minVotes);
    const localByType = new Map<CreatorTypeId, CreatorLocalMarkEntry>();
    for (let i = 0; i < localMarks.length; i++) {
        const entry = localMarks[i];
        if (entry && entry.creatorId === cleanId && isCreatorTypeId(entry.creatorType)) {
            localByType.set(entry.creatorType, entry);
        }
    }

    const effective = new Map<CreatorTypeId, EffectiveCreatorTypeMark>();
    for (let i = 0; i < serverMarks.length; i++) {
        const mark = serverMarks[i];
        if (!mark || mark.creatorId !== cleanId || !isCreatorTypeId(mark.creatorType)) {
            continue;
        }
        const local = localByType.get(mark.creatorType);
        const localVote: 1 | -1 | 0 = local ? local.vote : 0;
        if (localVote === -1) {
            // User explicitly downvoted this mark: suppress it locally immediately.
            continue;
        }
        const meetsThreshold = mark.votes >= threshold || localVote === 1;
        if (!meetsThreshold) {
            continue;
        }
        effective.set(mark.creatorType, {
            UUID: mark.UUID || mark.id,
            creatorId: cleanId,
            creatorName: mark.creatorName || local?.creatorName || "",
            creatorType: mark.creatorType,
            votes: localVote === 1 ? Math.max(1, mark.votes) : mark.votes,
            locked: mark.locked,
            note: mark.note,
            localVote,
            fromServer: true,
        });
    }

    for (const [typeId, local] of localByType.entries()) {
        if (local.vote !== 1 || effective.has(typeId)) {
            continue;
        }
        effective.set(typeId, {
            UUID: `${cleanId}:${typeId}`,
            creatorId: cleanId,
            creatorName: local.creatorName,
            creatorType: typeId,
            votes: 1,
            locked: 0,
            note: "",
            localVote: 1,
            fromServer: false,
        });
    }

    return Array.from(effective.values()).sort((a, b) => {
        if (b.votes !== a.votes) {
            return b.votes - a.votes;
        }
        return CREATOR_TYPE_IDS.indexOf(a.creatorType) - CREATOR_TYPE_IDS.indexOf(b.creatorType);
    });
}

export function isCreatorExemptFromTypeHiding(
    creatorId: string,
    allowList: readonly CreatorAllowEntry[] | undefined
): boolean {
    const cleanId = normalizeCreatorUid(creatorId);
    if (!cleanId || !Array.isArray(allowList) || allowList.length === 0) {
        return false;
    }
    for (let i = 0; i < allowList.length; i++) {
        if (allowList[i] && normalizeCreatorUid(allowList[i].id) === cleanId) {
            return true;
        }
    }
    return false;
}

export function evaluateCreatorTypesForUploader(
    creatorId: string | null | undefined,
    serverMarks: readonly CreatorTypeMark[] | undefined,
    cfg: CreatorTypesEvalConfig
): CreatorTypesEvaluation {
    const cleanId = normalizeCreatorUid(creatorId);
    if (!cleanId || cfg.enableCreatorCleaner === false || cfg.cleanerEnableCreatorTypes === false) {
        return { shouldHide: false, isExempt: false, hideMark: null, badgeMarks: [], activeMarks: [] };
    }

    const actions = normalizeCreatorTypeActions(cfg.cleanerCreatorTypeActions);
    const minVotes = normalizeCreatorTypeMinVotes(cfg.cleanerCreatorTypeMinVotes);
    const localMarks = normalizeCreatorLocalMarks(cfg.cleanerCreatorTypeLocalMarks);
    const activeMarks = getEffectiveCreatorMarks(cleanId, serverMarks ?? [], localMarks, minVotes);
    if (activeMarks.length === 0) {
        return { shouldHide: false, isExempt: false, hideMark: null, badgeMarks: [], activeMarks: [] };
    }

    const isExempt = isCreatorExemptFromTypeHiding(cleanId, cfg.cleanerCreatorTypeAllowList);
    let hideMark: EffectiveCreatorTypeMark | null = null;
    const badgeMarks: EffectiveCreatorTypeMark[] = [];

    for (let i = 0; i < activeMarks.length; i++) {
        const mark = activeMarks[i];
        const action = actions[mark.creatorType];
        switch (action) {
            case "hide":
                if (isExempt) {
                    badgeMarks.push(mark);
                } else if (!hideMark) {
                    hideMark = mark;
                }
                break;
            case "badge":
                badgeMarks.push(mark);
                break;
            case "off":
                break;
            default:
                assertNeverLocal(action);
        }
    }

    return {
        shouldHide: hideMark !== null,
        isExempt,
        hideMark,
        badgeMarks,
        activeMarks,
    };
}

export function hasAnyCreatorTypeActionEnabled(cfg: CreatorTypesEvalConfig | null | undefined): boolean {
    if (!cfg || cfg.enableCreatorCleaner === false || cfg.cleanerEnableCreatorTypes === false) {
        return false;
    }
    const actions = normalizeCreatorTypeActions(cfg.cleanerCreatorTypeActions);
    for (let i = 0; i < CREATOR_TYPE_IDS.length; i++) {
        if (actions[CREATOR_TYPE_IDS[i]] !== "off") {
            return true;
        }
    }
    return false;
}
