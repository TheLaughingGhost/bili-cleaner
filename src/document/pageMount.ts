export interface PageMountState {
    vue2: boolean;
    vue3: boolean;
    next: boolean;
    reactHydrated: boolean;
    playerMounted: boolean;
    hasAppRoot: boolean;
    hasServerRenderedApp: boolean;
}

const HEADER_MICRO_APP_SELECTOR = "#biliMainHeader, .bili-header, .bili-header__bar";
const MAIN_APP_SUBTREE_SELECTORS: readonly string[] = [
    "#mirror-vdcon",
    ".video-container-v1",
    ".right-container-inner",
    ".up-panel-container",
    ".bili-dyn-home--member",
    ".bili-dyn-list",
    ".space-main",
    ".bili-feed4",
];

function readRecordProp(target: unknown, key: string): unknown {
    if ((typeof target !== "object" && typeof target !== "function") || target === null) {
        return undefined;
    }
    return Reflect.get(target, key);
}

function hasVue2Mount(el: Element | null): boolean {
    return Boolean(readRecordProp(el, "__vue__"));
}

function hasVue3Mount(el: Element | null): boolean {
    return Boolean(
        readRecordProp(el, "__vue_app__") ||
        readRecordProp(el, "__vueParentComponent") ||
        readRecordProp(el, "__vnode") ||
        readRecordProp(el, "_vnode")
    );
}

function hasServerRenderedAttribute(el: Element | null): boolean {
    if (!el) return false;
    if (typeof el.hasAttribute === "function") {
        return el.hasAttribute("data-server-rendered");
    }
    if (typeof el.getAttribute === "function") {
        return el.getAttribute("data-server-rendered") !== null;
    }
    return false;
}

function isInsideHeaderMicroApp(el: Element): boolean {
    if (el.id === "biliMainHeader") return true;
    if (typeof el.closest === "function") {
        return Boolean(el.closest(HEADER_MICRO_APP_SELECTOR));
    }
    if (typeof el.matches === "function") {
        return el.matches(HEADER_MICRO_APP_SELECTOR);
    }
    return false;
}

function readReactDehydratedState(nextRoot: Element): boolean {
    const key = Object.keys(nextRoot).find((name) => name.startsWith("__reactContainer$"));
    if (!key) return false;
    const fiber = readRecordProp(nextRoot, key);
    const stateNode = readRecordProp(fiber, "stateNode");
    const current = readRecordProp(stateNode, "current");
    const memoizedState = readRecordProp(current, "memoizedState");
    return readRecordProp(memoizedState, "isDehydrated") === false;
}

function isBilibiliPlayerMounted(): boolean {
    if (typeof window === "undefined") return false;
    const playerObj = readRecordProp(window, "player");
    const getManifest = readRecordProp(playerObj, "getManifest");
    return typeof getManifest === "function" && Boolean(document.querySelector(".bpx-player-container"));
}

/** Must run in the MAIN world: framework properties are hidden from content scripts. */
export function readPageMountState(): PageMountState {
    const app = document.querySelector("#app");
    const hasAppRoot = Boolean(app);
    const hasServerRenderedApp = hasServerRenderedAttribute(app);
    let vue2 = hasVue2Mount(app);
    let vue3 = hasVue3Mount(app);

    // When #app exists and is no longer waiting on Vue 2 SSR root hydration, check main-app subtrees
    // (excluding independent header micro-apps like #biliMainHeader[data-v-app]).
    if (!vue2 && !vue3 && app && !hasServerRenderedApp) {
        for (let i = 0; i < MAIN_APP_SUBTREE_SELECTORS.length; i++) {
            const node = document.querySelector(MAIN_APP_SUBTREE_SELECTORS[i]);
            if (!node || isInsideHeaderMicroApp(node)) continue;
            if (hasVue2Mount(node)) {
                vue2 = true;
                break;
            }
            if (hasVue3Mount(node)) {
                vue3 = true;
                break;
            }
        }
    }

    // Only treat standalone [data-v-app] roots as the page root when #app is absent,
    // and never confuse #biliMainHeader with the page's primary application root.
    if (!vue2 && !vue3 && !hasAppRoot) {
        const vueAppNodes = document.querySelectorAll("[data-v-app]");
        for (let i = 0; i < vueAppNodes.length; i++) {
            const node = vueAppNodes[i];
            if (isInsideHeaderMicroApp(node)) continue;
            if (hasVue3Mount(node)) {
                vue3 = true;
                break;
            }
            if (hasVue2Mount(node)) {
                vue2 = true;
                break;
            }
        }
    }

    const nextRoot = document.querySelector("#__next");
    const next = Boolean(nextRoot) || Boolean(document.querySelector("#__NEXT_DATA__"));
    // Next's SSR data and router.isReady can exist before hydration. React
    // attaches this private key when hydrateRoot starts; only the committed
    // FiberRoot.current changing isDehydrated to false signals root hydration.
    // Do not inspect the attached fiber's own state: it can be the stale alternate.
    const reactHydrated = nextRoot ? readReactDehydratedState(nextRoot) : false;
    const playerMounted = isBilibiliPlayerMounted();

    return { vue2, vue3, next, reactHydrated, playerMounted, hasAppRoot, hasServerRenderedApp };
}

export function isPageMountReady(state: PageMountState): boolean {
    if (state.next) return state.reactHydrated;
    // Vue 2 SSR removes data-server-rendered when $mount("#app") finishes hydrating.
    if (state.hasServerRenderedApp) return false;
    if (state.vue2 || state.vue3) return true;
    // Never let standalone window.player bypass an unhydrated #app SSR root:
    // Bilibili initializes window.player before video.*.js finishes hydrating #app.
    return !state.hasAppRoot && state.playerMounted;
}
