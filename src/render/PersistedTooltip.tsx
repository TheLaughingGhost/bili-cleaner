import { TooltipProps } from "../components/Tooltip";
import { Tooltip } from "./Tooltip";


/**
 * `PersistedTooltip` ,  `TooltipProps`.
 */
interface PersistedTooltipProps extends TooltipProps {
    /**
     * ,  Tooltip (), 500.
     */
    persistTime?: number;
}

/**
 * `PersistedTooltip`  Tooltip, 
 *  Tooltip , .
 *
 * ### 
 * - Tooltip .
 * -  Tooltip , .
 * -  Tooltip .
 */
class PersistedTooltip {
    /**
     *  Tooltip 
     */
    tooltip: Tooltip;

    /**
     * 
     */
    persistEndTimer: NodeJS.Timeout | null = null;

    /**
     * : props, , 500
     */
    persistTime: number;

    constructor(props: PersistedTooltipProps) {
        this.tooltip = new Tooltip(props);
        this.persistEndTimer = null;
        this.persistTime = props.persistTime ?? 500;
        this.tooltipHideNow();

        this.tooltip.container.addEventListener("mouseenter", () => {
            this.tooltipToVisible();
        });

        this.tooltip.container.addEventListener("mouseleave", () => {
            this.tooltipToHidden();
        });
    }

    /**
     *  Tooltip , .
     */
    private tooltipToVisible() {
        if (this.persistEndTimer) {
            clearTimeout(this.persistEndTimer);
            this.persistEndTimer = null;
        }
        this.tooltip.container.style.transition = "";
        this.tooltip.container.style.display = "";
        this.tooltip.container.style.opacity = "1";
    }

    /**
     *  Tooltip , , .
     */
    private tooltipToHidden() {
        if (!this.persistEndTimer) {
            this.tooltip.container.style.transition = `opacity ${this.persistTime}ms`;
            this.tooltip.container.style.opacity = "0";
            this.persistEndTimer = setTimeout(() => {
                this.tooltipHideNow();
            }, this.persistTime);
        }
    }

    /**
     * , .
     */
    private tooltipHideNow() {
        this.tooltip.container.style.display = "none";
        this.tooltip.container.style.transition = "";
    }

    /**
     *  Tooltip. Tooltip , .
     */
    open() {
        this.tooltipToVisible();
    }

    /**
     *  Tooltip.Tooltip . Tooltip , .
     */
    close() {
        this.tooltipToHidden();
    }

    destroy(): void {
        if (this.persistEndTimer) {
            clearTimeout(this.persistEndTimer);
            this.persistEndTimer = null;
        }
        this.tooltip.container.remove();
        // This tooltip owns a separate React root; unmount it after the parent finishes unmounting.
        queueMicrotask(() => this.tooltip.close());
    }
}

export default PersistedTooltip;
