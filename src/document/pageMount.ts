export interface PageMountState {
    vue2: boolean;
    vue3: boolean;
    next: boolean;
    reactHydrated: boolean;
    playerMounted: boolean;
}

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
    return Boolean(readRecordProp(el, "__vue_app__"));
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
    let vue2 = hasVue2Mount(app);
    let vue3 = hasVue3Mount(app);

    if (!vue2 && !vue3) {
        const vueAppNodes = document.querySelectorAll("[data-v-app]");
        for (let i = 0; i < vueAppNodes.length; i++) {
            const node = vueAppNodes[i];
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

    return { vue2, vue3, next, reactHydrated, playerMounted };
}

export function isPageMountReady(state: PageMountState): boolean {
    return state.next ? state.reactHydrated : state.vue2 || state.vue3 || state.playerMounted;
}
