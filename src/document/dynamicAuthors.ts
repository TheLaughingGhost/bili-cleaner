// ASCII-escaped Unicode matchers for Bilibili charge-only ("powered-only") dynamic labels (keeps source code 0-CJK).
const CHARGING_STATUS_LABEL_RE =
    /\u5145\u7535\u4e13\u5c5e|\u5145\u96fb\u5c08\u5c6c|\u5145\u7535\u4e13\u4eab|\u5145\u96fb\u5c08\u4eab|\u5145\u7535\u62a2\u5148|\u5145\u96fb\u6436\u5148|\u5145\u7535\u52a8\u6001|\u5145\u96fb\u52d5\u614b/i;
const EARLY_ACCESS_BADGE_RE = /^(?:\u62a2\u5148\u770b|\u6436\u5148\u770b)$/;
const CHARGING_ANY_TEXT_RE = /\u5145\u7535|\u5145\u96fb|upower/i;
const UPOWER_URL_RE = /\/upower(?:\/|\?|$)/i;

export interface DynamicItemMeta {
    hasVueData: boolean;
    authorId: string | null;
    authorIsNormal: boolean;
    origAuthorId: string | null;
    origAuthorIsNormal: boolean;
    isCharging: boolean;
    dynamicId: string | null;
    dynamicUrl: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function readProp(obj: unknown, key: string): unknown {
    if (!isRecord(obj)) return undefined;
    return obj[key];
}

function readPath(obj: unknown, ...keys: string[]): unknown {
    let current: unknown = obj;
    for (let i = 0; i < keys.length; i++) {
        current = readProp(current, keys[i]);
        if (current === undefined || current === null) return undefined;
    }
    return current;
}

function readString(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

function readMidString(value: unknown): string | null {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        return String(Math.trunc(value));
    }
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (/^[1-9]\d*$/.test(trimmed)) return trimmed;
    }
    return null;
}

function readDynamicIdString(value: unknown): string | null {
    if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
        const s = String(value);
        return /^[1-9]\d{4,24}$/.test(s) ? s : null;
    }
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (/^[1-9]\d{4,24}$/.test(trimmed)) return trimmed;
    }
    return null;
}

function extractDynamicUrlAndId(data: unknown, vue2: unknown, vue3: unknown): { id: string | null; url: string | null } {
    const rawJumpCandidates = [
        readString(readPath(data, "modules", "module_dynamic", "major", "opus", "jump_url")),
        readString(readPath(data, "basic", "jump_url")),
        readString(readPath(vue2, "jumpUrl")),
    ];

    let dynamicUrl: string | null = null;
    let idFromUrl: string | null = null;
    for (let i = 0; i < rawJumpCandidates.length; i++) {
        const raw = rawJumpCandidates[i];
        if (!raw) continue;
        const opusMatch = raw.match(/(?:https?:)?\/\/(?:www\.)?bilibili\.com\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?opus\/([1-9]\d{4,24})(?:[/?#]|$)/i);
        if (opusMatch) {
            dynamicUrl = `https://www.bilibili.com/opus/${opusMatch[1]}`;
            idFromUrl = opusMatch[1];
            break;
        }
        const tMatch = raw.match(/(?:https?:)?\/\/t\.bilibili\.com\/([1-9]\d{4,24})(?:[/?#]|$)/i);
        if (tMatch) {
            dynamicUrl = `https://t.bilibili.com/${tMatch[1]}`;
            idFromUrl = tMatch[1];
            break;
        }
    }

    const idCandidates = [
        readProp(data, "id_str"),
        readProp(data, "id"),
        readProp(vue2, "id_str"),
        readPath(vue3, "props", "data", "id_str"),
        readPath(vue3, "props", "item", "id_str"),
        idFromUrl,
    ];
    let dynamicId: string | null = null;
    for (let i = 0; i < idCandidates.length; i++) {
        const parsed = readDynamicIdString(idCandidates[i]);
        if (parsed) {
            dynamicId = parsed;
            break;
        }
    }

    return {
        id: dynamicId,
        url: dynamicUrl,
    };
}

function firstRecord(candidates: readonly unknown[]): Record<string, unknown> | null {
    for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        if (isRecord(candidate)) return candidate;
    }
    return null;
}

function extractAuthorMeta(author: unknown): { id: string | null; isNormal: boolean } {
    const id = readMidString(readProp(author, "mid"));
    if (!id) return { id: null, isNormal: false };
    const type = readString(readProp(author, "type"));
    return {
        id,
        isNormal: !type || type === "AUTHOR_TYPE_NORMAL",
    };
}

function isDynamicPayloadCharging(payload: unknown): boolean {
    if (!isRecord(payload)) return false;
    if (readPath(payload, "basic", "is_only_fans") === true) return true;

    const modules = readProp(payload, "modules");
    if (!isRecord(modules)) return false;

    const iconBadgeText = readString(readPath(modules, "module_author", "icon_badge", "text"));
    if (iconBadgeText && CHARGING_STATUS_LABEL_RE.test(iconBadgeText)) return true;

    const tagText = readString(readPath(modules, "module_tag", "text"));
    if (tagText && CHARGING_STATUS_LABEL_RE.test(tagText)) return true;

    const dynModule = readProp(modules, "module_dynamic");
    if (!isRecord(dynModule)) return false;

    const major = readProp(dynModule, "major");
    if (isRecord(major)) {
        const majorType = readString(readProp(major, "type"));
        if (majorType === "MAJOR_TYPE_UPOWER_COMMON" || isRecord(readProp(major, "upower_common"))) {
            return true;
        }
        if (majorType === "MAJOR_TYPE_BLOCKED" || isRecord(readProp(major, "blocked"))) {
            const blocked = readProp(major, "blocked");
            const blockedType = readProp(blocked, "blocked_type");
            if (blockedType === undefined || blockedType === null || blockedType === 3) {
                return true;
            }
            const hint = readString(readProp(blocked, "hint_message"));
            const jumpUrl = readString(readProp(blocked, "jump_url"));
            if ((hint && CHARGING_ANY_TEXT_RE.test(hint)) || (jumpUrl && UPOWER_URL_RE.test(jumpUrl))) {
                return true;
            }
        }

        const archiveBadge = readString(readPath(major, "archive", "badge", "text"));
        if (archiveBadge && (CHARGING_STATUS_LABEL_RE.test(archiveBadge) || EARLY_ACCESS_BADGE_RE.test(archiveBadge))) {
            return true;
        }

        const commonJumpUrl = readString(readPath(major, "common", "jump_url"));
        if (commonJumpUrl && UPOWER_URL_RE.test(commonJumpUrl)) {
            return true;
        }

        const commonBadge = readString(readPath(major, "common", "badge", "text"));
        if (commonBadge && CHARGING_STATUS_LABEL_RE.test(commonBadge)) {
            return true;
        }

        const opusBadge = readString(readPath(major, "opus", "badge", "text"));
        if (opusBadge && CHARGING_STATUS_LABEL_RE.test(opusBadge)) {
            return true;
        }
    }

    const additional = readProp(dynModule, "additional");
    if (isRecord(additional)) {
        const additionalType = readString(readProp(additional, "type"));
        if (additionalType === "ADDITIONAL_TYPE_UPOWER_LOTTERY" || isRecord(readProp(additional, "upower_lottery"))) {
            return true;
        }
    }

    return false;
}

export function extractDynamicItemMeta(el: unknown): DynamicItemMeta {
    const vue2 = readProp(el, "__vue__");
    const vue3 = readProp(el, "__vueParentComponent");

    const data = firstRecord([
        readProp(vue2, "data"),
        readPath(vue2, "$props", "data"),
        readProp(vue2, "item"),
        readPath(vue2, "$props", "item"),
        readPath(vue3, "props", "data"),
        readPath(vue3, "props", "item"),
        readPath(vue3, "proxy", "data"),
        readPath(vue3, "setupState", "data"),
    ]);

    const authorObj = firstRecord([
        readProp(vue2, "author"),
        readPath(data, "modules", "module_author"),
        readPath(vue3, "proxy", "author"),
        readPath(vue3, "setupState", "author"),
    ]);

    const orig = firstRecord([
        readProp(data, "orig"),
        readProp(vue2, "orig"),
        readPath(vue3, "proxy", "orig"),
    ]);

    const origAuthorObj = firstRecord([
        readPath(orig, "modules", "module_author"),
        readProp(orig, "author"),
    ]);

    const hasVueData = Boolean(isRecord(vue2) || isRecord(vue3));
    const author = extractAuthorMeta(authorObj);
    const origAuthor = extractAuthorMeta(origAuthorObj);
    const isCharging = isDynamicPayloadCharging(data) || isDynamicPayloadCharging(orig);
    const dynamicLink = extractDynamicUrlAndId(data, vue2, vue3);

    return {
        hasVueData,
        authorId: author.id,
        authorIsNormal: author.isNormal,
        origAuthorId: origAuthor.id,
        origAuthorIsNormal: origAuthor.isNormal,
        isCharging,
        dynamicId: dynamicLink.id,
        dynamicUrl: dynamicLink.url,
    };
}

function syncAttr(el: Element | null, name: string, value: string | null): void {
    if (!el) return;
    if (value !== null) {
        if (el.getAttribute(name) !== value) {
            el.setAttribute(name, value);
        }
    } else if (el.hasAttribute(name)) {
        el.removeAttribute(name);
    }
}

/** MAIN world only; start after the page framework has mounted. */
export function observeDynamicAuthors(): () => void {
    const scan = () => {
        for (const item of document.querySelectorAll(".bili-dyn-list__items .bili-dyn-item")) {
            const meta = extractDynamicItemMeta(item);
            if (!meta.hasVueData) continue;

            syncAttr(
                item.querySelector(".bili-dyn-item__avatar"),
                "bilisponsor-userid",
                meta.authorIsNormal ? meta.authorId : null
            );
            syncAttr(
                item.querySelector(".dyn-orig-author__face"),
                "bilisponsor-userid",
                meta.origAuthorIsNormal ? meta.origAuthorId : null
            );
            syncAttr(item, "data-bc-userid", meta.authorId);
            syncAttr(item, "data-bc-orig-userid", meta.origAuthorId);
            syncAttr(item, "data-bc-dyn-charging", meta.isCharging ? "1" : null);
            syncAttr(item, "data-bc-dyn-id", meta.dynamicId);
            syncAttr(item, "data-bc-dyn-url", meta.dynamicUrl);
        }
    };
    const containsList = (node: Node) =>
        node instanceof Element &&
        (node.matches(".bili-dyn-list__items") || !!node.querySelector(".bili-dyn-list__items"));
    const observer = new MutationObserver((records) => {
        if (
            records.some((record) => {
                const target = record.target instanceof Element ? record.target : record.target.parentElement;
                return (
                    !!target?.closest(".bili-dyn-list__items") ||
                    [...record.addedNodes, ...record.removedNodes].some(containsList)
                );
            })
        ) {
            scan();
        }
    });
    // No list or navigation is required. Logged-out/space pages can create or
    // replace lists later; text/comment nodes are never treated as elements.
    observer.observe(document.documentElement, { childList: true, subtree: true });
    scan();
    return () => observer.disconnect();
}

