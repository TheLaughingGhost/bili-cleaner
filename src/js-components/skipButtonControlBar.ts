import Config from "../config";
import { SegmentUUID, SponsorTime } from "../types";

export interface SkipButtonControlBarProps {
    skip: (segment: SponsorTime) => void;
    selectSegment: (UUID: SegmentUUID) => void;
}

/**
 * Tracks the active Highlight (POI) segment for keyboard shortcuts (`skipToHighlightKeybind`)
 * without injecting any icon into the Bilibili bottom player control bar.
 * The visible Highlight jump control lives inside the right-sidebar VideoFragmentPanel.
 */
export class SkipButtonControlBar {
    segment: SponsorTime | null = null;
    showKeybindHint = true;
    enabled = false;

    private readonly skip: (segment: SponsorTime) => void;

    constructor(props: SkipButtonControlBarProps) {
        this.skip = props.skip;
    }

    attachToPage(): void {
        document.querySelectorAll(".skipButtonControlBarContainer").forEach((container) => {
            container.remove();
        });
    }

    enable(segment: SponsorTime): void {
        this.segment = segment;

        if (Config.config.hideSkipButtonPlayerControls) {
            this.disable();
            return;
        }

        this.enabled = true;
    }

    setShowKeybindHint(show: boolean): void {
        this.showKeybindHint = show;
    }

    disable(): void {
        this.enabled = false;
        this.segment = null;
    }

    isEnabled(): boolean {
        return this.enabled;
    }

    getSegment(): SponsorTime | null {
        return this.enabled ? this.segment : null;
    }

    toggleSkip(): void {
        if (this.segment && this.enabled) {
            this.skip(this.segment);
        }
    }
}
