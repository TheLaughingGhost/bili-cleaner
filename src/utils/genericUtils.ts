/* Gets perceived luminance of a hex color */
function getLuminance(color: string): number {
    const rgb = hexToRgb(color);
    if (!rgb) {
        return 0;
    }
    const { r, g, b } = rgb;
    return Math.sqrt(0.299 * (r * r) + 0.587 * (g * g) + 0.114 * (b * b));
}

/* Converts hex color (#rgb, #rrggbb, or without #) to rgb channels */
function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
    const trimmed = hex.trim();
    const withoutHash = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
    const expanded =
        withoutHash.length === 3
            ? withoutHash[0] +
              withoutHash[0] +
              withoutHash[1] +
              withoutHash[1] +
              withoutHash[2] +
              withoutHash[2]
            : withoutHash;
    const match = /^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(expanded);
    if (!match) {
        return null;
    }
    return {
        r: parseInt(match[1], 16),
        g: parseInt(match[2], 16),
        b: parseInt(match[3], 16),
    };
}

/**
 * List of all indexes that have the specified value
 */
function indexesOf<T>(array: readonly T[], value: T): number[] {
    const result: number[] = [];
    for (let i = 0; i < array.length; i++) {
        if (array[i] === value) {
            result.push(i);
        }
    }
    return result;
}

/**
 * Merges overlapping or adjacent timestamp intervals in O(n log n) time.
 */
export function mergeTimestampRanges(timestamps: ReadonlyArray<ReadonlyArray<number>>): [number, number][] {
    const valid: [number, number][] = [];
    for (let i = 0; i < timestamps.length; i++) {
        const range = timestamps[i];
        if (!Array.isArray(range) || range.length < 2) {
            continue;
        }
        const a = range[0];
        const b = range[1];
        if (!Number.isFinite(a) || !Number.isFinite(b)) {
            continue;
        }
        valid.push(a <= b ? [a, b] : [b, a]);
    }

    if (valid.length <= 1) {
        return valid;
    }

    valid.sort((left, right) => (left[0] !== right[0] ? left[0] - right[0] : left[1] - right[1]));

    const merged: [number, number][] = [valid[0]];
    for (let i = 1; i < valid.length; i++) {
        const current = valid[i];
        const last = merged[merged.length - 1];
        if (current[0] <= last[1]) {
            if (current[1] > last[1]) {
                last[1] = current[1];
            }
        } else {
            merged.push(current);
        }
    }

    return merged;
}

export const GenericUtils = {
    getLuminance,
    indexesOf,
};
