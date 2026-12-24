import Config from "../config";
import { getSegmentsByVideoID } from "../requests/segments";
import { getVideoLabel } from "../requests/videoLabels";
import { BVID, NewVideoID } from "../types";
import { waitFor } from "../utils/";
import { getBvIDFromURL } from "../utils/parseVideoID";
import { getLabelAnchorSelector, getLinkAttribute, getLinkSelectors } from "./thumbnail-selectors";
import { HideFullVideoLabels } from "../types";

export async function labelThumbnails(thumbnails: HTMLElement[], containerType: string): Promise<void> {
    await Promise.all(thumbnails.map((t) => labelThumbnail(t as HTMLElement, containerType)));
}

const labelingThumbnails = new Set<HTMLElement>();
const thumbnailsNeedingRerun = new WeakMap<HTMLElement, string>();
export async function labelThumbnail(thumbnail: HTMLElement, containerType: string): Promise<HTMLElement | null> {
    if (labelingThumbnails.has(thumbnail)) {
        thumbnailsNeedingRerun.set(thumbnail, containerType);
        return null;
    }
    labelingThumbnails.add(thumbnail);

    try {
        return await labelThumbnailProcess(thumbnail, containerType);
    } finally {
        labelingThumbnails.delete(thumbnail);
        const rerunContainerType = thumbnailsNeedingRerun.get(thumbnail);
        thumbnailsNeedingRerun.delete(thumbnail);
        if (rerunContainerType && thumbnail.isConnected) {
            void labelThumbnail(thumbnail, rerunContainerType).catch(() => undefined);
        }
    }
}

export async function labelThumbnailProcess(
    thumbnail: HTMLElement,
    containerType: string
): Promise<HTMLElement | null> {
    if (
        !Config.config?.fullVideoSegments ||
        Config.config?.fullVideoLabelsOnThumbnailsMode === HideFullVideoLabels.Disabled
    ) {
        await hideThumbnailLabel(thumbnail);
        return null;
    }

    // find all links in the thumbnail, reduce to only one video ID
    const links: HTMLAnchorElement[] = thumbnail.matches(getLinkSelectors(containerType))
        ? [thumbnail as HTMLAnchorElement]
        : [];
    links.push(
        ...Array.from(thumbnail.querySelectorAll(getLinkSelectors(containerType)) as NodeListOf<HTMLAnchorElement>)
    );
    const videoIDs = new Set(
        (
            await Promise.allSettled(
                links.map((link) => getBvIDFromURL(link.getAttribute(getLinkAttribute(containerType))))
            )
        )
            .filter((result) => result.status === "fulfilled")
            .map((result) => result.value)
            .filter((id) => !!id)
    );
    if (videoIDs.size !== 1) {
        // none or multiple video IDs found
        await hideThumbnailLabel(thumbnail);
        return null;
    }
    const [videoID] = videoIDs;

    const thumbnailElements = await createOrGetThumbnail(thumbnail, containerType, videoID);
    if (!thumbnailElements) return null;
    const { overlay, text } = thumbnailElements;

    const category = await getVideoLabel(videoID);
    if (!thumbnail.isConnected || thumbnail.getAttribute("data-bsb-bvid") !== videoID) return null;
    if (!category) {
        await hideThumbnailLabel(thumbnail);
        return null;
    }

    if (overlay.getAttribute("data-category") !== category) {
        overlay.setAttribute("data-category", category);

        overlay.style.setProperty(
            "--category-color",
            `var(--sb-category-preview-${category}, var(--sb-category-${category}))`
        );
        overlay.style.setProperty(
            "--category-text-color",
            `var(--sb-category-text-preview-${category}, var(--sb-category-text-${category}))`
        );
        text.innerText = chrome.i18n.getMessage(`category_${category}`);
        overlay.classList.add("sponsorThumbnailLabelVisible");

        if (
            [
                HideFullVideoLabels.Hide,
                HideFullVideoLabels.BlurAlways,
                HideFullVideoLabels.BlurRevealOnHover,
                HideFullVideoLabels.SolidCover,
            ].includes(Config.config.fullVideoLabelsOnThumbnailsMode)
        )
            hideVideoCard(thumbnail, containerType);
    }

    return overlay;
}

async function getOldThumbnailLabel(thumbnail: HTMLElement): Promise<HTMLElement> {
    return waitFor(() => thumbnail.querySelector(".sponsorThumbnailLabel"), 50, 5).catch(() => null);
}

async function hideThumbnailLabel(thumbnail: HTMLElement): Promise<void> {
    const oldLabel = await getOldThumbnailLabel(thumbnail);
    if (oldLabel) {
        oldLabel.classList.remove("sponsorThumbnailLabelVisible");
        oldLabel.removeAttribute("data-category");
    }
}

const preloadSegments = (e: MouseEvent) => {
    const bvID = (e.currentTarget as HTMLElement).getAttribute("data-bsb-bvid") as BVID | null;
    if (bvID) getSegmentsByVideoID((bvID + "+") as NewVideoID);
};

async function createOrGetThumbnail(
    thumbnail: HTMLElement,
    containerType: string,
    videoID: BVID
): Promise<{ overlay: HTMLElement; text: HTMLElement } | null> {
    // only add evnet listener once, add preloadSegments to thumbnail when pointerenter
    if (thumbnail.getAttribute("data-bsb-bvid") != videoID) {
        thumbnail.setAttribute("data-bsb-bvid", videoID);
        thumbnail.removeEventListener("click", preloadSegments);
        thumbnail.addEventListener("click", preloadSegments);
    }

    const oldLabelElement = await getOldThumbnailLabel(thumbnail);
    if (oldLabelElement) {
        const oldTextElement = oldLabelElement.querySelector("span") as HTMLElement | null;
        if (oldTextElement) {
            return {
                overlay: oldLabelElement as HTMLElement,
                text: oldTextElement,
            };
        }
        oldLabelElement.remove();
    }

    const overlay = document.createElement("div") as HTMLElement;
    overlay.classList.add("sponsorThumbnailLabel");
    // Disable hover autoplay
    overlay.addEventListener("pointerenter", (e) => {
        e.stopPropagation();
        thumbnail.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true }));
    });
    overlay.addEventListener("pointerleave", (e) => {
        e.stopPropagation();
        thumbnail.dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
    });

    const icon = createSBIconElement();
    const text = document.createElement("span");
    overlay.appendChild(icon);
    overlay.appendChild(text);

    // try append after image element, exclude avatar in feed popup
    // wait until there is an anchor point, or the label might get inserted elsewhere and break the header
    const labelAnchor =
        (await waitFor(() => thumbnail.querySelector(getLabelAnchorSelector(containerType)), 10000, 100).catch(() => null)) ??
        thumbnail.lastElementChild;
    if (!labelAnchor?.parentNode || !thumbnail.isConnected) return null;
    if (containerType === "playerListPod") {
        labelAnchor.before(overlay);
    } else {
        labelAnchor.after(overlay);
    }

    return {
        overlay,
        text,
    };
}

function createSBIconElement(): SVGSVGElement {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#SponsorBlockIcon");
    svg.appendChild(use);
    return svg;
}

// Inserts the icon svg definition, so it can be used elsewhere
export function insertSBIconDefinition(element: HTMLElement | ShadowRoot = document.body) {
    if (!element || element.querySelector("[data-bsb-icon-definition]")) return;

    const container = document.createElement("span");
    container.setAttribute("data-bsb-icon-definition", "");

    container.innerHTML = `
<svg viewBox="0 0 24 24" style="display: none">
  <defs>
    <g id="SponsorBlockIcon">
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 5.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/>
    </g>
  </defs>
</svg>`;
    element.appendChild(container);
}

function hideVideoCard(thumbnail: HTMLElement, containerType: string) {
    let card: HTMLElement;
    switch (containerType) {
        case "channelDynamic":
            card = thumbnail.parentNode.parentNode.parentNode.parentNode as HTMLElement;
            break;
        case "dynamic":
        case "spaceUpload":
            card = thumbnail.parentNode.parentNode.parentNode as HTMLElement;
            break;
        case "bewlybewlyMainPage":
            card = thumbnail.parentNode.parentNode as HTMLElement;
            break;
        case "mainPageRecommendation":
        case "search":
        case "spaceMain":
            card = thumbnail.parentNode as HTMLElement;
            break;
        case "dynamicPopup":
        case "favPopup":
        case "historyPopup":
        case "playerListPod":
        case "playerListPodVideo":
        case "listPlayerSideRecommendation":
        case "playerSideRecommendation":
        case "history":
        case "bilibiliGateMainPage":
            card = thumbnail;
            break;
    }

    if (
        [
            HideFullVideoLabels.BlurAlways,
            HideFullVideoLabels.BlurRevealOnHover,
            HideFullVideoLabels.SolidCover,
        ].includes(Config.config.fullVideoLabelsOnThumbnailsMode)
    ) {
        Blur(card);
    } else {
        Hide(card);
    }

    function Blur(card: HTMLElement) {
        if (!card || card.querySelector(".bsb-blur-mask")) return;

        const mask = document.createElement("div");
        mask.innerText = chrome.i18n.getMessage("fullVideoBlock");
        mask.className = "bsb-blur-mask";
        mask.style.cssText = `
        position: absolute;
        pointer-events: none;
        z-index: 99;
        opacity: 1;
        transition: all 0.5s ease;
        border-radius: 6px;
        inset: -0.1em;
        color: var(--text2);
        display: flex;
        align-items: center;
        justify-content: center;
        text-align: center;
        pointer-events: none;
        `;
        if (Config.config.fullVideoLabelsOnThumbnailsMode === HideFullVideoLabels.SolidCover) {
            mask.style.backgroundColor = "var(--graph_bg_regular)";
            mask.style.pointerEvents = "all";
        } else if (Config.config.fullVideoLabelsOnThumbnailsMode === HideFullVideoLabels.BlurAlways) {
            mask.style.backdropFilter = "blur(8px)";
            mask.style.pointerEvents = "all";
        } else {
            mask.style.backdropFilter = "blur(8px)";
        }

        card.style.position = "relative";
        card.appendChild(mask);

        const label = card.querySelector(".sponsorThumbnailLabel").cloneNode(true) as HTMLElement;
        label.style.zIndex = "100";
        label.style.transition = "all 0.5s ease";
        label.style.position = "absolute";
        if (Config.config.fullVideoLabelsOnThumbnailsMode === HideFullVideoLabels.BlurRevealOnHover) {
            label.style.pointerEvents = "none";
        } else {
            label.style.pointerEvents = "all";
        }

        card.appendChild(label);

        if (Config.config.fullVideoLabelsOnThumbnailsMode === HideFullVideoLabels.BlurRevealOnHover) {
            card.addEventListener("mouseenter", () => {
                mask.style.opacity = "0";
                label.style.opacity = "0";
            });
            card.addEventListener("mouseleave", () => {
                mask.style.opacity = "1";
                label.style.opacity = "0.7";
            });
        }
    }

    function Hide(card: HTMLElement) {
        card.style.setProperty("display", "none", "important");
    }
}
