export type ThemeMode = "system" | "light" | "dark";
export type EffectiveTheme = "dark" | "light";

export function isValidThemeMode(value: unknown): value is ThemeMode {
    return value === "system" || value === "light" || value === "dark";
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
