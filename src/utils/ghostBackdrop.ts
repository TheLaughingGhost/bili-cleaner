export interface ViewportRect {
    width: number;
    height: number;
}

export interface ContentBounds {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

export interface GhostBackdropStamp {
    x: number;
    y: number;
    size: number;
    rotation: number;
    opacity: number;
}

interface PaddingZone {
    x: number;
    y: number;
    width: number;
    height: number;
}

const SAFE_MARGIN_PX = 8;
const EDGE_INSET_PX = 4;
const MIN_STAMP_SIZE_PX = 22;
const MAX_STAMP_SIZE_PX = 116;
const MAX_STAMPS_PER_ZONE = 20;
const MAX_PLACEMENT_ATTEMPTS = 42;

function randomBetween(min: number, max: number, rng: () => number): number {
    if (max <= min) return min;
    return min + rng() * (max - min);
}

function buildPaddingZones(viewport: ViewportRect, contentBox: ContentBounds): PaddingZone[] {
    const vw = Math.max(0, viewport.width);
    const vh = Math.max(0, viewport.height);
    if (vw === 0 || vh === 0) {
        return [];
    }

    const safeLeft = Math.max(0, Math.min(vw, contentBox.left - SAFE_MARGIN_PX));
    const safeRight = Math.max(0, Math.min(vw, contentBox.right + SAFE_MARGIN_PX));
    const safeTop = Math.max(0, Math.min(vh, contentBox.top - SAFE_MARGIN_PX));
    const safeBottom = Math.max(0, Math.min(vh, contentBox.bottom + SAFE_MARGIN_PX));

    const zones: PaddingZone[] = [
        // Left outer padding gutter
        { x: 0, y: 0, width: safeLeft, height: vh },
        // Right outer padding gutter
        { x: safeRight, y: 0, width: Math.max(0, vw - safeRight), height: vh },
        // Top padding strip between left and right gutters
        { x: safeLeft, y: 0, width: Math.max(0, safeRight - safeLeft), height: safeTop },
        // Bottom padding strip between left and right gutters
        { x: safeLeft, y: safeBottom, width: Math.max(0, safeRight - safeLeft), height: Math.max(0, vh - safeBottom) },
    ];

    return zones.filter((zone) => zone.width >= MIN_STAMP_SIZE_PX + EDGE_INSET_PX * 2 && zone.height >= MIN_STAMP_SIZE_PX + EDGE_INSET_PX * 2);
}

export function generateGhostBackdropStamps(
    viewport: ViewportRect,
    contentBox: ContentBounds,
    rng: () => number = Math.random
): GhostBackdropStamp[] {
    const zones = buildPaddingZones(viewport, contentBox);
    const placed: GhostBackdropStamp[] = [];

    for (const zone of zones) {
        const usableWidth = zone.width - EDGE_INSET_PX * 2;
        const usableHeight = zone.height - EDGE_INSET_PX * 2;
        const narrowDim = Math.min(usableWidth, usableHeight);
        const maxSize = Math.min(MAX_STAMP_SIZE_PX, Math.floor(narrowDim * 0.84));
        if (maxSize < MIN_STAMP_SIZE_PX) {
            continue;
        }
        const minSize = Math.max(MIN_STAMP_SIZE_PX, Math.min(48, Math.floor(maxSize * 0.54)));
        const avgSize = (minSize + maxSize) / 2;
        const area = usableWidth * usableHeight;
        const targetCount = Math.max(1, Math.min(MAX_STAMPS_PER_ZONE, Math.round(area / (avgSize * avgSize * 3.1))));

        for (let i = 0; i < targetCount; i++) {
            for (let attempt = 0; attempt < MAX_PLACEMENT_ATTEMPTS; attempt++) {
                const size = Math.round(randomBetween(minSize, maxSize, rng));
                const maxX = zone.x + zone.width - EDGE_INSET_PX - size;
                const maxY = zone.y + zone.height - EDGE_INSET_PX - size;
                const minX = zone.x + EDGE_INSET_PX;
                const minY = zone.y + EDGE_INSET_PX;
                if (maxX < minX || maxY < minY) {
                    continue;
                }

                const x = Math.round(randomBetween(minX, maxX, rng));
                const y = Math.round(randomBetween(minY, maxY, rng));
                const cx = x + size / 2;
                const cy = y + size / 2;
                const radius = size / 2;

                const collides = placed.some((other) => {
                    const ocx = other.x + other.size / 2;
                    const ocy = other.y + other.size / 2;
                    const minDist = (radius + other.size / 2) * 1.18 + 6;
                    return Math.hypot(cx - ocx, cy - ocy) < minDist;
                });

                if (collides) {
                    continue;
                }

                // Slightly gentler opacity for larger icons so padding stays atmospheric and readable
                const sizeRatio = maxSize > minSize ? (size - minSize) / (maxSize - minSize) : 0.5;
                const baseOpacity = 0.145 - sizeRatio * 0.045;
                const opacity = Number(
                    Math.max(0.08, Math.min(0.18, baseOpacity + randomBetween(-0.02, 0.025, rng))).toFixed(3)
                );
                const rotation = Math.round(randomBetween(-32, 32, rng));

                placed.push({ x, y, size, rotation, opacity });
                break;
            }
        }
    }

    return placed;
}

function measureOptionsContentBounds(): ContentBounds | null {
    const menubar = document.getElementById("menubar");
    const options = document.getElementById("options");
    const rects = [menubar, options]
        .filter((el): el is HTMLElement => Boolean(el))
        .map((el) => el.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0);

    if (rects.length === 0) {
        return null;
    }

    return {
        left: Math.min(...rects.map((r) => r.left)),
        top: Math.min(...rects.map((r) => r.top)),
        right: Math.max(...rects.map((r) => r.right)),
        bottom: Math.max(...rects.map((r) => r.bottom)),
    };
}

export function mountGhostBackdrop(backdropElement: HTMLElement | null, iconUrl = "../icons/TheLaughingGhost.png"): () => void {
    if (!backdropElement) {
        return () => undefined;
    }

    let lastLayoutKey = "";
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const renderBackdrop = (force = false) => {
        const bounds = measureOptionsContentBounds();
        if (!bounds) {
            return;
        }

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        // Bucket by 12px to avoid jitter from scrollbar or sub-pixel shifts while adapting cleanly to real resizes
        const layoutKey = [
            Math.round(vw / 12),
            Math.round(vh / 12),
            Math.round(bounds.left / 12),
            Math.round(bounds.right / 12),
            Math.round(bounds.top / 12),
            Math.round(bounds.bottom / 12),
        ].join(":");

        if (!force && layoutKey === lastLayoutKey) {
            return;
        }
        lastLayoutKey = layoutKey;

        const stamps = generateGhostBackdropStamps({ width: vw, height: vh }, bounds);
        const fragment = document.createDocumentFragment();
        for (const stamp of stamps) {
            const img = document.createElement("img");
            img.className = "bc-ghost-stamp";
            img.src = iconUrl;
            img.alt = "";
            img.setAttribute("aria-hidden", "true");
            img.draggable = false;
            img.style.left = `${stamp.x}px`;
            img.style.top = `${stamp.y}px`;
            img.style.width = `${stamp.size}px`;
            img.style.height = `${stamp.size}px`;
            img.style.transform = `rotate(${stamp.rotation}deg)`;
            img.style.setProperty("--bc-ghost-opacity", String(stamp.opacity));
            fragment.appendChild(img);
        }

        backdropElement.replaceChildren(fragment);
    };

    const scheduleRender = () => {
        if (resizeTimer) {
            clearTimeout(resizeTimer);
        }
        resizeTimer = setTimeout(() => {
            resizeTimer = null;
            renderBackdrop(false);
        }, 140);
    };

    requestAnimationFrame(() => renderBackdrop(true));
    window.addEventListener("resize", scheduleRender, { passive: true });

    return () => {
        if (resizeTimer) {
            clearTimeout(resizeTimer);
            resizeTimer = null;
        }
        window.removeEventListener("resize", scheduleRender);
    };
}
