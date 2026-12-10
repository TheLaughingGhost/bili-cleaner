/**
 *  [0, 1],  fallback
 */
export function clamp01(value: number, fallback: number): number {
    return isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

/**
 *  audio  fadeStartFraction .
 * fadeStartFraction  1(), .
 * ; / audio .
 */
export function applyFadeOut(
    audio: HTMLAudioElement,
    baseVolume: number,
    fadeStartFraction: number
): () => void {
    const fadeStart = clamp01(fadeStartFraction, 1);
    if (fadeStart >= 1) {
        return () => { };
    }

    const stepMs = 40;
    const timer = setInterval(() => {
        const { duration, currentTime } = audio;
        if (!isFinite(duration) || duration <= 0 || !isFinite(currentTime)) {
            return;
        }
        if (audio.ended || currentTime >= duration) {
            clearInterval(timer);
            return;
        }

        const fadeStartTime = duration * fadeStart;
        if (currentTime < fadeStartTime) {
            return;
        }

        const fadeRemain = duration - fadeStartTime;
        const fadeProgress = fadeRemain > 0 ? (currentTime - fadeStartTime) / fadeRemain : 1;
        audio.volume = Math.max(0, baseVolume * (1 - fadeProgress));
    }, stepMs);

    return () => clearInterval(timer);
}
