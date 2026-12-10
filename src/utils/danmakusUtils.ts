import Config from "../config";

/**
 * Parse a target timestamp (in seconds) from danmaku text.
 */
export function parseTargetTimeFromDanmaku(text: string, currentTime: number) {
    const directParsedTime = parseTime(text);
    if (directParsedTime !== null) {
        return directParsedTime;
    }
    const offsetParsedTime = parseOffsetTime(text);
    if (offsetParsedTime) {
        return offsetParsedTime + currentTime;
    }
    return null;
}

/**
 * Parse a time expression (e.g. "1:23", "01:02:03", "2m30s") into total seconds.
 */
export function parseTime(text: string) {
    const danmakuTimeMatchingRegex =
        /(?:(\d{1,2})\s*(?:(h|H)|(:|;|\.|-))\s*)?(?:(\d{1,2})\s*(:|;|\.|-|m|M)\s*)?(?:(\d{1,2})\s*(s|S)?)/g;

    let match: RegExpExecArray | null;
    while ((match = danmakuTimeMatchingRegex.exec(text)) !== null) {
        const [, hours, hourSpecificSuffix, , minutes, minuteSuffix, seconds, secondSuffix] = match;

        if (seconds !== undefined && (secondSuffix !== undefined || minutes !== undefined || hours !== undefined)) {
            let hoursNum = hours ? parseInt(hours, 10) : 0;
            let minutesNum = minutes ? parseInt(minutes, 10) : 0;
            const secondsNum = parseInt(seconds, 10);

            if (
                hours !== undefined &&
                hourSpecificSuffix === undefined &&
                minutes === undefined &&
                minuteSuffix === undefined
            ) {
                minutesNum = hoursNum;
                hoursNum = 0;
            }

            return hoursNum * 3600 + minutesNum * 60 + secondsNum;
        }
    }

    return null;
}

function parseOffsetTime(text: string) {
    const regex = new RegExp(Config.config.danmakuOffsetMatchingRegexPattern, "g");

    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
        const [, direction, offset, suffix] = match;

        if (offset && (direction || suffix)) {
            return parseInt(offset, 10) * 5;
        }
    }

    return null;
}

/**
 * Normalize ASCII numeric strings (kept for backwards export compatibility).
 */
export function parseChineseNumber(inputText: string): string {
    const trimmed = (inputText || "").trim();
    return /^\d+$/.test(trimmed) ? trimmed : "";
}
