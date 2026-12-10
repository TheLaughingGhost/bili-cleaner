export interface DynamicSponsorRegexRule {
    /**  id ;  legacyCustom,  custom_ . */
    id: string;
    name?: string;
    locales?: { [locale: string]: string };
    pattern: string;
    enabled: boolean;
    version?: number;
    updateAt?: SponsorRegexUpdateDate;
}

export interface SponsorRegexUpdateDate {
    year: number;
    month: number;
    day: number;
}

export interface SponsorRegexMatchResult {
    matched: boolean;
    matches: string[];
}

export const SPONSOR_REGEX_FLAGS = ["g", "i", "m", "s", "u"] as const;
export type SponsorRegexFlag = (typeof SPONSOR_REGEX_FLAGS)[number];
const MIN_MATCH_LENGTH = 2;

export function sanitizeSponsorRegexFlags(flags: string | undefined): string {
    const seen = new Set<string>();
    let result = "";

    for (const flag of flags ?? "") {
        if (SPONSOR_REGEX_FLAGS.includes(flag as SponsorRegexFlag) && !seen.has(flag)) {
            seen.add(flag);
            result += flag;
        }
    }

    return result;
}

export function resolveSponsorRuleName(locales: { [locale: string]: string } | undefined, uiLanguage: string): string | undefined {
    if (!locales) return undefined;

    const candidates = [uiLanguage, uiLanguage?.replace("-", "_"), uiLanguage?.split("-")[0], "en"].filter(
        (candidate): candidate is string => Boolean(candidate)
    );
    for (const candidate of candidates) {
        const name = locales[candidate]?.trim();
        if (name) return name;
    }

    return Object.values(locales).find((name) => name?.trim())?.trim();
}

export function resolveSponsorRuleDisplayName(
    rule: DynamicSponsorRegexRule,
    uiLanguage: string,
    fallbackLocales?: { [locale: string]: string }
): string | undefined {
    return rule.name?.trim() || resolveSponsorRuleName(rule.locales ?? fallbackLocales, uiLanguage);
}

export function formatSponsorRuleDate(date: SponsorRegexUpdateDate | undefined): string | undefined {
    if (!date || typeof date.year !== "number" || typeof date.month !== "number" || typeof date.day !== "number") {
        return undefined;
    }

    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return `${date.year}-${month}-${day}`;
}

export function todaySponsorRuleDate(): SponsorRegexUpdateDate {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

/**  `//flags` ,  */
export function splitLegacySponsorPattern(value: string): { source: string; flags: string | null } {
    const literal = value.match(/^\/(.*)\/([gimsuy]*)$/);
    return literal ? { source: literal[1], flags: literal[2] } : { source: value, flags: null };
}

export function splitTopLevelAlternatives(source: string): string[] {
    const alternatives: string[] = [];
    let current = "";
    let depth = 0;
    let inCharacterClass = false;

    for (let index = 0; index < source.length; index++) {
        const char = source[index];

        if (char === "\\") {
            current += char + (source[index + 1] ?? "");
            index++;
            continue;
        }

        if (inCharacterClass) {
            if (char === "]") inCharacterClass = false;
            current += char;
            continue;
        }

        if (char === "[") {
            inCharacterClass = true;
            current += char;
            continue;
        }

        if (char === "(") {
            depth++;
        } else if (char === ")") {
            depth = Math.max(0, depth - 1);
        } else if (char === "|" && depth === 0) {
            alternatives.push(current);
            current = "";
            continue;
        }

        current += char;
    }

    alternatives.push(current);

    return alternatives;
}

export function stripEmptySponsorAlternatives(pattern: string): string {
    let result = pattern;

    for (;;) {
        const next = result
            .replace(/\((?:\?:)?\)/g, "")
            .replace(/\(\?:\|/g, "(")
            .replace(/\(\|/g, "(")
            .replace(/\|\)/g, ")")
            .replace(/\|{2,}/g, "|")
            .replace(/^\|+|\|+$/g, "")
            .trim();

        if (next === result) return next;
        result = next;
    }
}

/** ;  null, . */
const patternCache = new Map<string, RegExp | null>();
const MAX_PATTERN_CACHE_ENTRIES = 256;

function cacheCompiledPattern(cacheKey: string, build: () => RegExp): RegExp | null {
    const cached = patternCache.get(cacheKey);
    if (cached !== undefined) return cached;

    let compiled: RegExp | null = null;
    try {
        compiled = build();
    } catch {
        compiled = null;
    }

    if (patternCache.size >= MAX_PATTERN_CACHE_ENTRIES) patternCache.clear();
    patternCache.set(cacheKey, compiled);

    return compiled;
}

export function compileSponsorPattern(pattern: string, flags = ""): RegExp | null {
    const source = pattern?.trim();
    if (!source) return null;

    // ,  lastIndex ,  test() .
    const statelessFlags = sanitizeSponsorRegexFlags(flags).replace(/[gy]/g, "");
    return cacheCompiledPattern(`stateless\u0000${statelessFlags}\u0000${source}`, () =>
        new RegExp(source, statelessFlags)
    );
}

/**  test() . */
function compileGlobalSponsorPattern(regex: RegExp): RegExp | null {
    const flags = `${sanitizeSponsorRegexFlags(regex.flags).replace(/[gy]/g, "")}g`;
    return cacheCompiledPattern(`global\u0000${flags}\u0000${regex.source}`, () => new RegExp(regex.source, flags));
}

function collectMatches(text: string, regex: RegExp, global: boolean): string[] {
    //  match  lastIndex, .
    const matcher = global ? compileGlobalSponsorPattern(regex) : regex;
    if (!matcher) return [];

    const matches = text.match(matcher) ?? [];
    if (matches.length === 0) return [];

    return global ? matches : [matches[0]];
}

/** ;  MIN_MATCH_LENGTH . */
export function matchSponsorRules(
    text: string,
    rules: DynamicSponsorRegexRule[] | undefined,
    flags = "",
    keywordNumber = 1
): SponsorRegexMatchResult {
    const enabledRules = (rules ?? []).filter((rule) => rule.enabled && rule.pattern?.trim());
    const matches = new Set<string>();
    const global = sanitizeSponsorRegexFlags(flags).includes("g");

    for (const rule of enabledRules) {
        const source = rule.pattern.trim();
        const test = compileSponsorPattern(source, flags);
        if (!test || !test.test(text)) continue;

        for (const hit of collectMatches(text, test, global)) {
            if (hit.length >= MIN_MATCH_LENGTH) matches.add(hit);
        }
    }

    const matchList = [...matches];
    const threshold = Math.max(1, keywordNumber || 1);

    return { matched: matchList.length >= threshold, matches: matchList };
}
