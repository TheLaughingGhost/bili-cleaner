export type SupportedLocale = "en" | "zh_TW" | "zh_HK" | "ja";
export type LanguagePreference = "auto" | SupportedLocale;

export interface LocaleMessageEntry {
    message: string;
    placeholders?: Record<string, { content: string }>;
}

type LocaleCatalog = Record<string, LocaleMessageEntry>;

interface CachedCatalog {
    exact: LocaleCatalog;
    lower: Map<string, LocaleMessageEntry>;
}

const VALID_PREFERENCES = new Set<string>(["auto", "en", "zh_TW", "zh_HK", "ja"]);
const catalogCache = new Map<SupportedLocale, CachedCatalog>();

let activeLocale: SupportedLocale | null = null;
let shimInstalled = false;
let nativeGetMessage: ((messageName: string, substitutions?: string | string[]) => string) | null = null;
let nativeGetUILanguage: (() => string) | null = null;

export function isValidLanguagePreference(value: unknown): value is LanguagePreference {
    return typeof value === "string" && VALID_PREFERENCES.has(value);
}

export function normalizeLanguagePreference(value: unknown): LanguagePreference {
    return isValidLanguagePreference(value) ? value : "auto";
}

function readNativeUILanguage(): string {
    try {
        const uiLang = nativeGetUILanguage
            ? nativeGetUILanguage()
            : typeof chrome !== "undefined" && chrome.i18n?.getUILanguage
              ? chrome.i18n.getUILanguage()
              : "";
        return typeof uiLang === "string" ? uiLang : "";
    } catch {
        return "";
    }
}

export function detectAutoShimLocale(uiLanguage?: string): SupportedLocale | null {
    const raw = (uiLanguage !== undefined ? uiLanguage : readNativeUILanguage()).trim().toLowerCase().replace(/_/g, "-");
    if (raw === "zh-hk" || raw.startsWith("zh-hk-") || raw === "zh-mo" || raw.startsWith("zh-mo-")) {
        return "zh_HK";
    }
    return null;
}

export function getEffectiveLanguageTag(pref?: unknown): string {
    const normalized = normalizeLanguagePreference(pref);
    if (normalized === "en") {
        return "en";
    }
    if (normalized === "zh_TW") {
        return "zh-TW";
    }
    if (normalized === "zh_HK") {
        return "zh-HK";
    }
    if (normalized === "ja") {
        return "ja";
    }
    const uiLang = readNativeUILanguage();
    return uiLang || "en";
}

export function formatLocaleMessage(entry: LocaleMessageEntry, substitutions?: string | string[]): string {
    let text = entry?.message ?? "";
    if (!text) {
        return "";
    }

    const subs =
        substitutions === undefined
            ? []
            : Array.isArray(substitutions)
              ? substitutions.map((s) => (s === undefined || s === null ? "" : String(s)))
              : [String(substitutions)];

    if (entry.placeholders && typeof entry.placeholders === "object") {
        const placeholderMap = new Map<string, string>();
        for (const [name, spec] of Object.entries(entry.placeholders)) {
            if (spec && typeof spec.content === "string") {
                placeholderMap.set(name.toLowerCase(), spec.content);
            }
        }
        if (placeholderMap.size > 0) {
            text = text.replace(/\$([A-Za-z0-9_@]+)\$/g, (match, name: string) => {
                const replacement = placeholderMap.get(name.toLowerCase());
                return replacement !== undefined ? replacement : match;
            });
        }
    }

    text = text.replace(/\$([1-9]|\$)/g, (_match, token: string) => {
        if (token === "$") {
            return "$";
        }
        const idx = Number(token) - 1;
        return idx >= 0 && idx < subs.length ? subs[idx] : "";
    });

    return text;
}

function isLocaleMessageEntry(value: unknown): value is LocaleMessageEntry {
    return Boolean(value && typeof value === "object" && "message" in value && typeof value.message === "string");
}

function buildCachedCatalog(raw: unknown): CachedCatalog | null {
    if (!raw || typeof raw !== "object") {
        return null;
    }
    const exact: LocaleCatalog = {};
    const lower = new Map<string, LocaleMessageEntry>();
    for (const [key, entry] of Object.entries(raw)) {
        if (!isLocaleMessageEntry(entry)) {
            continue;
        }
        exact[key] = entry;
        lower.set(key.toLowerCase(), entry);
    }
    return { exact, lower };
}

async function loadLocaleCatalog(locale: SupportedLocale): Promise<CachedCatalog | null> {
    const existing = catalogCache.get(locale);
    if (existing) {
        return existing;
    }
    if (typeof chrome === "undefined" || !chrome.runtime?.getURL || typeof fetch !== "function") {
        return null;
    }

    try {
        const url = chrome.runtime.getURL(`_locales/${locale}/messages.json`);
        const response = await fetch(url);
        if (!response.ok) {
            return null;
        }
        const parsed: unknown = await response.json();
        const cached = buildCachedCatalog(parsed);
        if (!cached) {
            return null;
        }
        catalogCache.set(locale, cached);
        return cached;
    } catch {
        return null;
    }
}

function assignI18nMethod<K extends "getMessage" | "getUILanguage">(
    key: K,
    fn: (typeof chrome.i18n)[K]
): void {
    try {
        chrome.i18n[key] = fn;
    } catch {
        try {
            Object.defineProperty(chrome.i18n, key, {
                value: fn,
                writable: true,
                configurable: true,
            });
        } catch {
            // Ignore in locked-down environments
        }
    }
}

function installI18nShim(): void {
    if (shimInstalled || typeof chrome === "undefined" || !chrome.i18n) {
        return;
    }
    nativeGetMessage = chrome.i18n.getMessage.bind(chrome.i18n);
    nativeGetUILanguage = chrome.i18n.getUILanguage ? chrome.i18n.getUILanguage.bind(chrome.i18n) : null;

    assignI18nMethod("getMessage", (messageName: string, substitutions?: string | string[]): string => {
        if (activeLocale) {
            const catalog = catalogCache.get(activeLocale);
            if (catalog) {
                const entry = catalog.exact[messageName] ?? catalog.lower.get(messageName.toLowerCase());
                if (entry) {
                    return formatLocaleMessage(entry, substitutions);
                }
            }
        }
        return nativeGetMessage ? nativeGetMessage(messageName, substitutions) : "";
    });

    if (nativeGetUILanguage) {
        assignI18nMethod("getUILanguage", (): string => {
            if (activeLocale === "en") {
                return "en";
            }
            if (activeLocale === "zh_TW") {
                return "zh-TW";
            }
            if (activeLocale === "zh_HK") {
                return "zh-HK";
            }
            if (activeLocale === "ja") {
                return "ja";
            }
            return nativeGetUILanguage ? nativeGetUILanguage() : "en";
        });
    }

    shimInstalled = true;
}

const EXTENSION_PROTOCOLS = new Set<string>([
    "chrome-extension:",
    "moz-extension:",
    "safari-web-extension:",
    "extension:",
]);

export function isExtensionPage(loc?: { protocol?: string } | null): boolean {
    const target =
        loc !== undefined
            ? loc
            : typeof window !== "undefined" && window.location
              ? window.location
              : null;
    const protocol = target?.protocol;
    return typeof protocol === "string" && EXTENSION_PROTOCOLS.has(protocol);
}

export async function applyLanguagePreference(
    pref: unknown,
    options?: { updateDocumentLang?: boolean }
): Promise<SupportedLocale | null> {
    installI18nShim();
    const normalized = normalizeLanguagePreference(pref);

    if (normalized === "auto") {
        const autoShimLocale = detectAutoShimLocale();
        if (autoShimLocale) {
            const catalog = await loadLocaleCatalog(autoShimLocale);
            activeLocale = catalog ? autoShimLocale : null;
        } else {
            activeLocale = null;
        }
    } else {
        const catalog = await loadLocaleCatalog(normalized);
        activeLocale = catalog ? normalized : null;
    }

    const shouldUpdateLang = options?.updateDocumentLang ?? isExtensionPage();
    if (shouldUpdateLang && typeof document !== "undefined" && document.documentElement) {
        document.documentElement.lang = getEffectiveLanguageTag(activeLocale ?? "auto");
    }

    return activeLocale;
}

export function persistLanguagePreference(pref: LanguagePreference): Promise<void> {
    return new Promise((resolve) => {
        if (typeof chrome === "undefined" || !chrome.storage?.sync) {
            resolve();
            return;
        }
        chrome.storage.sync.set({ language: pref }, () => resolve());
    });
}

export function translate(key: string, fallback: string, subs?: string | string[]): string {
    try {
        const msg = typeof chrome !== "undefined" ? chrome.i18n?.getMessage(key, subs) : "";
        return msg || fallback;
    } catch {
        return fallback;
    }
}
