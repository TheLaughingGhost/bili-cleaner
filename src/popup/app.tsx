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
import ChargingFilterBox, { ChargingFilterBoxHandle } from "./ChargingFilterBox";
import ControlMenu from "./ControlMenu";
import HiddenItemsBox, { ChargingHiddenState, HiddenItemsBoxHandle } from "./HiddenItemsBox";
import { MessageHandler } from "./PopupMessageHandler";

function App(): JSX.Element {
    const chargingFilterRef = React.useRef<ChargingFilterBoxHandle>(null);
    const hiddenItemsRef = React.useRef<HiddenItemsBoxHandle>(null);
    const [chargingHidden, setChargingHidden] = React.useState<ChargingHiddenState>({
        supported: false,
        items: [],
    });
    const messageHandlerRef = React.useRef<MessageHandler | null>(null);
    if (!messageHandlerRef.current) {
        messageHandlerRef.current = new MessageHandler();
    }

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
                    <ControlMenu openOptionsAt={openOptionsAt} />
                </div>
            </header>

            <main className="sbPopupContent">
                <HiddenItemsBox
                    ref={hiddenItemsRef}
                    sendTabMessage={sendTabMessage}
                    onChargingItemsChange={setChargingHidden}
                />

                <ChargingFilterBox
                    ref={chargingFilterRef}
                    sendTabMessage={sendTabMessage}
                    openOptionsAt={openOptionsAt}
                    hiddenSupported={chargingHidden.supported}
                    hiddenItems={chargingHidden.items}
                />
            </main>
        </div>
    );
}

export default App;
