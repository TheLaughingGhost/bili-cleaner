import CompileConfig from "../../config.json";
import { ActionType, Category, SegmentUUID, SponsorTime } from "../types";

export const DEFAULT_CATEGORY = "chooseACategory";

export function isCategory(value: string): value is Category {
    return value === DEFAULT_CATEGORY || CompileConfig.categoryList.includes(value);
}

export function isSegmentUUID(value: string): value is SegmentUUID {
    return value.length > 0;
}

export function toActionType(value: string): ActionType {
    switch (value) {
        case ActionType.Mute:
            return ActionType.Mute;
        case ActionType.Full:
            return ActionType.Full;
        case ActionType.Poi:
            return ActionType.Poi;
        case ActionType.Skip:
        default:
            return ActionType.Skip;
    }
}

function resolveCategoryLabel(segments: SponsorTime[]): string {
    const category = segments[0].category;
    return (
        chrome.i18n.getMessage(segments.length > 1 ? "multipleSegments" : `category_${category}_short`) ||
        chrome.i18n.getMessage(`category_${category}`) ||
        category
    );
}

function formatSkipNoticeMessage(segments: SponsorTime[], autoSkip: boolean, advance: boolean): string {
    const actionType = segments[0].actionType;
    let messageId = "";
    if (autoSkip) {
        if (actionType === ActionType.Skip) {
            messageId = advance ? "autoSkipped" : "skipped";
        } else if (actionType === ActionType.Mute) {
            messageId = advance ? "autoMuted" : "muted";
        } else if (actionType === ActionType.Poi) {
            messageId = "skipped_to_category";
        }
    } else {
        if (actionType === ActionType.Skip) {
            messageId = "skip_category";
        } else if (actionType === ActionType.Mute) {
            messageId = "mute_category";
        } else if (actionType === ActionType.Poi) {
            messageId = "skip_to_category";
        }
    }
    return chrome.i18n.getMessage(messageId).replace("{0}", resolveCategoryLabel(segments));
}

export function getSkippingText(segments: SponsorTime[], autoSkip: boolean): string {
    return formatSkipNoticeMessage(segments, autoSkip, false);
}

export function getAdvanceSkipText(segments: SponsorTime[], autoSkip: boolean): string {
    return formatSkipNoticeMessage(segments, autoSkip, true);
}

export function getCategorySuffix(category: Category): string {
    if (category.startsWith("poi_")) {
        return "_POI";
    } else if (category === "exclusive_access") {
        return "_full";
    } else {
        return "";
    }
}

export function shortCategoryName(categoryName: string): string {
    return (
        chrome.i18n.getMessage("category_" + categoryName + "_short") ||
        chrome.i18n.getMessage("category_" + categoryName)
    );
}
