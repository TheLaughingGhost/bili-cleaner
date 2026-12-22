export const COMPLETE_SETTLE_DELAY_MS = 1200;
export const MAIN_WORLD_SETTLE_FALLBACK_MS = 2500;
export const INTERACTIVE_SURFACE_DELAY_MS = 3500;
export const RENDERED_APP_SURFACE_SELECTOR =
    ".right-container-inner, .right-container, .playlist-container--right, .festival-right-container, .plp-r, .bpx-player-container, [data-v-app]";

export interface SettledPageReadyInput {
    elapsedMs: number;
    completeElapsedMs: number | null;
    readyState: string;
    hasFrameworkRoot: boolean;
    hasRenderedAppSurface: boolean;
    hasServerRenderedRoot?: boolean;
    hasNextRoot?: boolean;
    mainWorldAlive?: boolean;
}

export function resolveSettledPageReadyReason(input: SettledPageReadyInput): string | null {
    // Vue 2 SSR marks unhydrated roots with data-server-rendered="true" and removes it upon $mount().
    // Mutating the DOM while this attribute is still present corrupts Vue's hydration child indices.
    if (input.hasServerRenderedRoot) {
        return null;
    }

    // Next.js SSR does not use data-server-rendered; wait strictly for MAIN-world React hydration
    // when document.js is alive so we never mutate #__next before hydrateRoot commits.
    if (input.hasNextRoot && input.mainWorldAlive) {
        return null;
    }

    if (input.readyState === "complete") {
        if (!input.hasFrameworkRoot && input.elapsedMs >= COMPLETE_SETTLE_DELAY_MS) {
            return "document fallback: no supported framework root";
        }
        const settleDelay =
            input.hasFrameworkRoot && input.mainWorldAlive
                ? MAIN_WORLD_SETTLE_FALLBACK_MS
                : COMPLETE_SETTLE_DELAY_MS;
        if (input.completeElapsedMs !== null && input.completeElapsedMs >= settleDelay) {
            return "settled-dom fallback: document complete";
        }
    }
    if (
        !input.hasFrameworkRoot &&
        input.readyState !== "loading" &&
        input.hasRenderedAppSurface &&
        input.elapsedMs >= INTERACTIVE_SURFACE_DELAY_MS
    ) {
        return "settled-dom fallback: rendered app surface";
    }
    return null;
}
