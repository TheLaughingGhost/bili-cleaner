import * as React from "react";
import Config from "../config";
import { StorageChangesObject } from "../config/config";
import { Message, PopupMessage } from "../messageTypes";
import {
    applyThemeToDocument,
    persistThemeModeHint,
    readThemeModeHint,
    resolveEffectiveTheme,
    subscribeSystemTheme,
} from "../utils/theme";
import { resolvePendingWhatsNewVersion } from "../utils/whatsNewCore";
import ChargingFilterBox, { ChargingFilterBoxHandle } from "./ChargingFilterBox";
import ControlMenu from "./ControlMenu";
import CreatorTypesBox, { CreatorTypesBoxHandle } from "./CreatorTypesBox";
import HiddenItemsBox, { ChargingHiddenState, HiddenItemsBoxHandle } from "./HiddenItemsBox";
import { MessageHandler } from "./PopupMessageHandler";

function App(): JSX.Element {
    const chargingFilterRef = React.useRef<ChargingFilterBoxHandle>(null);
    const creatorTypesRef = React.useRef<CreatorTypesBoxHandle>(null);
    const hiddenItemsRef = React.useRef<HiddenItemsBoxHandle>(null);
    const [chargingHidden, setChargingHidden] = React.useState<ChargingHiddenState>({
        supported: false,
        items: [],
    });
    const [creatorTypesHidden, setCreatorTypesHidden] = React.useState<ChargingHiddenState>({
        supported: false,
        items: [],
    });
    const [pendingWhatsNewVersion, setPendingWhatsNewVersion] = React.useState<string | null>(() =>
        Config.local
            ? resolvePendingWhatsNewVersion(
                  Config.local.pendingWhatsNewVersion,
                  Config.local.lastSeenWhatsNewVersion
              )
            : null
    );
    const messageHandlerRef = React.useRef<MessageHandler | null>(null);
    if (!messageHandlerRef.current) {
        messageHandlerRef.current = new MessageHandler();
    }

    React.useEffect(() => {
        let active = true;
        const syncWhatsNew = () => {
            if (!active || !Config.local) return;
            setPendingWhatsNewVersion(
                resolvePendingWhatsNewVersion(
                    Config.local.pendingWhatsNewVersion,
                    Config.local.lastSeenWhatsNewVersion
                )
            );
        };
        void Config.ready.then(syncWhatsNew);
        const handleLocalChanges = (changes: StorageChangesObject) => {
            if ("pendingWhatsNewVersion" in changes || "lastSeenWhatsNewVersion" in changes) {
                syncWhatsNew();
            }
        };
        Config.configLocalListeners.push(handleLocalChanges);
        return () => {
            active = false;
            const idx = Config.configLocalListeners.indexOf(handleLocalChanges);
            if (idx >= 0) Config.configLocalListeners.splice(idx, 1);
        };
    }, []);

    React.useEffect(() => {
        const syncTheme = (changes?: StorageChangesObject) => {
            if (changes && "language" in changes) {
                window.location.reload();
                return;
            }
            const mode = Config.config?.themeMode ?? readThemeModeHint() ?? "system";
            if (Config.config) {
                persistThemeModeHint(Config.config.themeMode, Config.config.darkMode);
            }
            const resolved = resolveEffectiveTheme(mode, Config.config?.darkMode);
            applyThemeToDocument(resolved);
        };
        syncTheme();
        Config.configSyncListeners.push(syncTheme);
        const unsub = subscribeSystemTheme(() => syncTheme());
        return () => {
            const idx = Config.configSyncListeners.indexOf(syncTheme);
            if (idx >= 0) Config.configSyncListeners.splice(idx, 1);
            unsub();
        };
    }, []);

    React.useEffect(() => {
        let active = true;
        let port: chrome.runtime.Port | null = null;

        const handlePortMessage = (msg: PopupMessage) => {
            switch (msg.message) {
                case "infoUpdated":
                case "videoChanged":
                    chargingFilterRef.current?.refreshUploader();
                    creatorTypesRef.current?.refreshUploader();
                    hiddenItemsRef.current?.refresh();
                    break;
                case "hiddenItemsUpdated":
                    hiddenItemsRef.current?.refresh();
                    break;
                case "time":
                    break;
            }
        };

        const connectPort = () => {
            if (!active) return;
            port = chrome.runtime.connect({ name: "popup" });
            port.onMessage.addListener(handlePortMessage);
            port.onDisconnect.addListener(() => {
                if (active) {
                    connectPort();
                }
            });
        };

        connectPort();
        return () => {
            active = false;
            try {
                port?.disconnect();
            } catch {
                // Ignore disconnect error on teardown
            }
        };
    }, []);

    const openOptionsAt = React.useCallback((location: string) => {
        chrome.runtime.sendMessage({ message: "openConfig", hash: location });
    }, []);

    const openWhatsNew = React.useCallback(() => {
        chrome.runtime.sendMessage({ message: "openWhatsNew" });
    }, []);

    const sendTabMessage = React.useCallback((data: Message, callback?: (response: unknown) => void) => {
        const handler = messageHandlerRef.current;
        if (!handler) {
            callback?.(undefined);
            return;
        }
        handler.query(
            {
                active: true,
                currentWindow: true,
            },
            (tabs: Array<{ id?: number }>) => {
                if (!tabs?.[0]?.id) {
                    callback?.(undefined);
                    return;
                }
                handler.sendMessage(tabs[0].id, data, callback);
            }
        );
    }, []);

    return (
        <div id="sponsorblockPopup" className="sponsorBlockPageBody sb-preload">
            <header className="sbPopupHeader">
                <div className="sbPopupBrand">
                    <img
                        src="icons/IconSponsorBlocker.svg"
                        alt="Bili-Cleaner"
                        width="24"
                        height="24"
                        id="sponsorBlockPopupLogo"
                    />
                    <h1 className="u-mZ sbPopupBrandTitle">{chrome.i18n.getMessage("fullName")}</h1>
                </div>

                <div className="sbPopupHeaderActions">
                    <ControlMenu
                        openOptionsAt={openOptionsAt}
                        openWhatsNew={openWhatsNew}
                        pendingWhatsNewVersion={pendingWhatsNewVersion}
                    />
                </div>
            </header>

            <main className="sbPopupContent">
                <HiddenItemsBox
                    ref={hiddenItemsRef}
                    sendTabMessage={sendTabMessage}
                    openOptionsAt={openOptionsAt}
                    onChargingItemsChange={setChargingHidden}
                    onCreatorTypesItemsChange={setCreatorTypesHidden}
                />

                <ChargingFilterBox
                    ref={chargingFilterRef}
                    sendTabMessage={sendTabMessage}
                    openOptionsAt={openOptionsAt}
                    hiddenSupported={chargingHidden.supported}
                    hiddenItems={chargingHidden.items}
                />

                <CreatorTypesBox
                    ref={creatorTypesRef}
                    sendTabMessage={sendTabMessage}
                    openOptionsAt={openOptionsAt}
                    hiddenSupported={creatorTypesHidden.supported}
                    hiddenItems={creatorTypesHidden.items}
                />
            </main>
        </div>
    );
}

export default App;
