export type ThemeMode = "system" | "light" | "dark";
export type EffectiveTheme = "dark" | "light";

export const THEME_MODE_STORAGE_KEY = "bc-theme-mode";

export function isValidThemeMode(value: unknown): value is ThemeMode {
    return value === "system" || value === "light" || value === "dark";
}

export function normalizeThemeMode(themeMode: unknown, darkMode?: unknown): ThemeMode {
    if (isValidThemeMode(themeMode)) return themeMode;
    return darkMode === false ? "light" : "system";
}

export function getSystemPrefersDark(): boolean {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return true;
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveEffectiveTheme(
    themeMode: unknown,
    darkMode: unknown,
    systemPrefersDark: boolean = getSystemPrefersDark()
): EffectiveTheme {
    if (themeMode === "light") return "light";
    if (themeMode === "dark") return "dark";
    if (themeMode === "system") return systemPrefersDark ? "dark" : "light";
    return darkMode === false ? "light" : "dark";
}

export function readThemeModeHint(
    storage: Pick<Storage, "getItem"> | undefined = typeof window !== "undefined" ? window.localStorage : undefined
): ThemeMode | null {
    try {
        const value = storage?.getItem(THEME_MODE_STORAGE_KEY);
        return isValidThemeMode(value) ? value : null;
    } catch {
        return null;
    }
}

export function persistThemeModeHint(
    themeMode: unknown,
    darkMode?: unknown,
    storage: Pick<Storage, "setItem"> | undefined = typeof window !== "undefined" ? window.localStorage : undefined
): ThemeMode {
    const normalized = normalizeThemeMode(themeMode, darkMode);
    try {
        storage?.setItem(THEME_MODE_STORAGE_KEY, normalized);
    } catch {
        // Ignore storage errors in restricted contexts
    }
    return normalized;
}

export function applyThemeToDocument(
    effectiveTheme: EffectiveTheme,
    doc: Document | undefined = typeof document !== "undefined" ? document : undefined
): void {
    if (!doc?.documentElement) return;
    doc.documentElement.setAttribute("data-theme", effectiveTheme);
    doc.documentElement.style.colorScheme = effectiveTheme;
}

export function subscribeSystemTheme(onChange: (prefersDark: boolean) => void): () => void {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => onChange(e.matches);
    if (typeof mq.addEventListener === "function") {
        mq.addEventListener("change", handler);
        return () => mq.removeEventListener("change", handler);
    }
    return () => {};
}
