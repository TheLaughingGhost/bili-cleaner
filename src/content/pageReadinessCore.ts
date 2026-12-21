export const COMPLETE_SETTLE_DELAY_MS = 1200;
export const INTERACTIVE_SURFACE_DELAY_MS = 3500;
export const RENDERED_APP_SURFACE_SELECTOR =
    ".right-container-inner, .right-container, .playlist-container--right, .festival-right-container, .plp-r, .bpx-player-container, [data-v-app]";

export interface SettledPageReadyInput {
    elapsedMs: number;
    completeElapsedMs: number | null;
    readyState: string;
    hasFrameworkRoot: boolean;
    hasRenderedAppSurface: boolean;
}

export function resolveSettledPageReadyReason(input: SettledPageReadyInput): string | null {
    if (input.readyState === "complete") {
        if (!input.hasFrameworkRoot && input.elapsedMs >= COMPLETE_SETTLE_DELAY_MS) {
            return "document fallback: no supported framework root";
        }
        if (input.completeElapsedMs !== null && input.completeElapsedMs >= COMPLETE_SETTLE_DELAY_MS) {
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
