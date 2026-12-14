import type { PreviewBarOption } from "../types";

/** Compact sync storage format: [barColor, previewBarColor] per category. */
export type StoredBarColors = Record<string, [string | null, string | null]>;
export type RuntimeColors = Record<string, PreviewBarOption>;

export const DEFAULT_CATEGORY_BAR_COLOR = "#00a1d6";

function isPlainObject(value: unknown): value is object {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readColorProperty(value: unknown): unknown {
    if (!isPlainObject(value) || !("color" in value)) return undefined;
    return value.color;
}

export function resolveCategoryBarColor(
    barTypes: Partial<RuntimeColors> | null | undefined,
    defaults: Partial<RuntimeColors> | null | undefined,
    category: string | null | undefined,
    fallback: string = DEFAULT_CATEGORY_BAR_COLOR
): string {
    if (!category) return fallback;
    const direct = barTypes?.[category]?.color;
    if (typeof direct === "string" && direct) return direct;
    const defaultDirect = defaults?.[category]?.color;
    if (typeof defaultDirect === "string" && defaultDirect) return defaultDirect;
    const previewKey = `preview-${category}`;
    const preview = barTypes?.[previewKey]?.color ?? defaults?.[previewKey]?.color;
    if (typeof preview === "string" && preview) return preview;
    return fallback;
}

export function decodeBarColors(value: unknown, defaults: RuntimeColors): RuntimeColors {
    const colors: RuntimeColors = Object.fromEntries(
        Object.entries(defaults).map(([key, entry]) => [key, { ...entry }])
    );
    const setColor = (key: string, color: unknown) => {
        if (color === null) {
            if (!Object.prototype.hasOwnProperty.call(defaults, key)) {
                delete colors[key];
            }
        } else if (typeof color === "string") {
            colors[key] = { color, opacity: defaults[key]?.opacity ?? "0.7" };
        }
    };

    if (isPlainObject(value)) {
        for (const [key, entry] of Object.entries(value)) {
            if (Array.isArray(entry)) {
                setColor(key, entry[0]);
                setColor(`preview-${key}`, entry[1]);
            } else {
                setColor(key, readColorProperty(entry));
            }
        }
    }
    return colors;
}

export function encodeBarColors(value: RuntimeColors): StoredBarColors {
    const colors: StoredBarColors = {};
    for (const [key, entry] of Object.entries(value ?? {})) {
        if (!entry || typeof entry.color !== "string") continue;
        const preview = key.startsWith("preview-");
        const category = preview ? key.slice("preview-".length) : key;
        colors[category] ??= [null, null];
        colors[category][preview ? 1 : 0] = entry.color;
    }
    return colors;
}

export function decodeDynamicSponsorColors(value: unknown, defaults: RuntimeColors): RuntimeColors {
    const colors: RuntimeColors = {};
    const mergedEntries: Array<[string, unknown]> = [
        ...Object.entries(defaults),
        ...(isPlainObject(value) ? Object.entries(value) : []),
    ];
    for (const [key, entry] of mergedEntries) {
        const color = readColorProperty(entry);
        const fallback = defaults[key];
        if (typeof color === "string" || fallback) {
            colors[key] = {
                color: typeof color === "string" ? color : fallback.color,
                opacity: fallback?.opacity ?? "0.7",
            };
        }
    }
    return colors;
}

export function encodeDynamicSponsorColors(value: RuntimeColors): Record<string, { color: string }> {
    const result: Record<string, { color: string }> = {};
    for (const [key, entry] of Object.entries(value ?? {})) {
        if (entry && typeof entry.color === "string") {
            result[key] = { color: entry.color };
        }
    }
    return result;
}
