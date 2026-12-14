import * as React from "react";

import Config from "../../config";
import { setCategorySelection } from "../../config/categoryConfig";
import * as CompileConfig from "../../../config.json";
import { Category, CategorySkipOption } from "../../types";

import { getCategorySuffix } from "../../utils/categoryUtils";
import ToggleOptionComponent from "./ToggleOptionComponent";

export interface CategorySkipOptionsProps {
    category: Category;
    defaultColor?: string;
    defaultPreviewColor?: string;
    children?: React.ReactNode;
}

export interface CategorySkipOptionsState {
    color: string;
    previewColor?: string;
}

export interface ToggleOption {
    configKey: string;
    label: string;
    dontDisable?: boolean;
}

class CategorySkipOptionsComponent extends React.Component<CategorySkipOptionsProps, CategorySkipOptionsState> {
    setBarColorTimeout: NodeJS.Timeout;

    constructor(props: CategorySkipOptionsProps) {
        super(props);

        // Setup state
        this.state = {
            color: props.defaultColor || Config.config.barTypes[this.props.category]?.color,
            previewColor: props.defaultPreviewColor || Config.config.barTypes["preview-" + this.props.category]?.color,
        };
    }

    render(): React.ReactElement {
        let defaultOption = "disable";
        // Set the default opton properly
        for (const categorySelection of Config.config.categorySelections) {
            if (categorySelection.name === this.props.category) {
                switch (categorySelection.option) {
                    case CategorySkipOption.ShowOverlay:
                        defaultOption = "showOverlay";
                        break;
                    case CategorySkipOption.ManualSkip:
                        defaultOption = "manualSkip";
                        break;
                    case CategorySkipOption.AutoSkip:
                        defaultOption = "autoSkip";
                        break;
                }

                break;
            }
        }

        return (
            <>
                <tr id={this.props.category + "OptionsRow"} className={`categoryTableElement`}>
                    <td id={this.props.category + "OptionName"} className="categoryTableLabel">
                        {chrome.i18n.getMessage("category_" + this.props.category)}
                    </td>

                    <td className="categoryInlineDescription">
                        <div>{this.renderDescription()}</div>
                    </td>

                    <td id={this.props.category + "SkipOption"} className="skipOption">
                        <select
                            className="optionsSelector"
                            defaultValue={defaultOption}
                            onChange={this.skipOptionSelected.bind(this)}
                        >
                            {this.getCategorySkipOptions()}
                        </select>
                    </td>

                    <td id={this.props.category + "ColorOption"} className="colorOption" data-label={chrome.i18n.getMessage("seekBarColor")}>
                        <input
                            className="categoryColorTextBox option-text-box"
                            type="color"
                            aria-label={chrome.i18n.getMessage("seekBarColor")}
                            onChange={(event) => this.setColorState(event, false)}
                            value={this.state.color}
                        />
                    </td>

                    {!["exclusive_access"].includes(this.props.category) ? (
                        <td id={this.props.category + "PreviewColorOption"} className="previewColorOption" data-label={chrome.i18n.getMessage("previewColor")}>
                            <input
                                className="categoryColorTextBox option-text-box"
                                type="color"
                                aria-label={chrome.i18n.getMessage("previewColor")}
                                onChange={(event) => this.setColorState(event, true)}
                                value={this.state.previewColor}
                            />
                        </td>
                    ) : (
                        <td className="previewColorOption" />
                    )}
                </tr>

                <tr
                    id={this.props.category + "DescriptionRow"}
                    className={`small-description categoryTableDescription`}
                >
                    <td colSpan={2}>
                        {this.renderDescription()}
                    </td>
                </tr>

                {this.getExtraOptionComponents(this.props.category)}
            </>
        );
    }

    renderDescription(): JSX.Element {
        const description = chrome.i18n.getMessage("category_" + this.props.category + "_description");
        return <><span title={description}>{description}</span>{" "}
            <a href={CompileConfig.wikiLinks[this.props.category]} target="_blank" rel="noreferrer">
                {chrome.i18n.getMessage("LearnMore")}
            </a></>;
    }

    skipOptionSelected(event: React.ChangeEvent<HTMLSelectElement>): void {
        let option: CategorySkipOption;

        switch (event.target.value) {
            case "disable":
                option = CategorySkipOption.Disabled;
                break;
            case "showOverlay":
                option = CategorySkipOption.ShowOverlay;

                break;
            case "manualSkip":
                option = CategorySkipOption.ManualSkip;

                break;
            case "autoSkip":
                option = CategorySkipOption.AutoSkip;

                if (this.props.category === "filler" && !Config.config.isVip) {
                    if (!confirm(chrome.i18n.getMessage("FillerWarning"))) {
                        event.target.value = "disable";
                    }
                }

                break;
        }

        Config.config.categorySelections = setCategorySelection(Config.config.categorySelections, this.props.category, option);
    }

    getCategorySkipOptions(): JSX.Element[] {
        const elements: JSX.Element[] = [];

        let optionNames = ["disable", "showOverlay", "manualSkip", "autoSkip"];
        if (this.props.category === "exclusive_access") optionNames = ["disable", "showOverlay"];

        for (const optionName of optionNames) {
            elements.push(
                <option key={optionName} value={optionName}>
                    {chrome.i18n.getMessage(
                        optionName !== "disable" ? optionName + getCategorySuffix(this.props.category) : optionName
                    )}
                </option>
            );
        }

        return elements;
    }

    setColorState(event: React.FormEvent<HTMLInputElement>, preview: boolean): void {
        clearTimeout(this.setBarColorTimeout);
        const nextColor = event.currentTarget.value;
        const targetKey = preview ? "preview-" + this.props.category : this.props.category;

        if (preview) {
            this.setState({
                previewColor: nextColor,
            });
        } else {
            this.setState({
                color: nextColor,
            });
        }

        const existing = Config.config.barTypes[targetKey];
        Config.config.barTypes[targetKey] = {
            color: nextColor,
            opacity: existing?.opacity ?? "0.7",
        };

        // Make listener get called
        this.setBarColorTimeout = setTimeout(() => {
            Config.config.barTypes = Config.config.barTypes;
        }, 50);
    }

    getExtraOptionComponents(category: string): JSX.Element[] {
        const result = [];
        for (const option of this.getExtraOptions(category)) {
            result.push(
                <tr key={option.configKey}>
                    <td id={`${category}_${option.configKey}`} className="categoryExtraOptions" colSpan={5}>
                        <ToggleOptionComponent
                            configKey={option.configKey}
                            label={option.label}
                            style={{ width: "inherit" }}
                        />
                    </td>
                </tr>
            );
        }

        return result;
    }

    getExtraOptions(category: string): ToggleOption[] {
        switch (category) {
            case "music_offtopic":
                return [
                    {
                        configKey: "autoSkipOnMusicVideos",
                        label: chrome.i18n.getMessage("autoSkipOnMusicVideos"),
                    },
                ];
            default:
                return [];
        }
    }
}

export { CategorySkipOptionsComponent };
