export interface MainWorldScriptingApi<TScript extends { id: string }> {
    getRegisteredContentScripts: (filter: { ids: string[] }) => Promise<ReadonlyArray<{ id: string }>>;
    registerContentScripts: (scripts: TScript[]) => Promise<void>;
    updateContentScripts: (scripts: TScript[]) => Promise<void>;
}

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }
    return String(error ?? "");
}

function isDuplicateScriptIdError(error: unknown): boolean {
    return /duplicate script id/i.test(getErrorMessage(error));
}

function isMissingScriptIdError(error: unknown): boolean {
    return /nonexistent script id|does not exist|not found/i.test(getErrorMessage(error));
}

/**
 * Creates a single-flight, idempotent registrar for a dynamic MV3 MAIN-world content script.
 * Coalesces concurrent startup + onInstalled calls and handles cross-worker register/update races.
 */
export function createMainWorldScriptEnsurer<TScript extends { id: string }>(
    getApi: () => MainWorldScriptingApi<TScript> | null,
    script: TScript
): () => Promise<void> {
    let inFlight: Promise<void> | null = null;

    const run = async (): Promise<void> => {
        const api = getApi();
        if (!api) {
            return;
        }
        const existing = await api.getRegisteredContentScripts({ ids: [script.id] });
        if (existing.length > 0) {
            try {
                await api.updateContentScripts([script]);
            } catch (error) {
                if (isMissingScriptIdError(error)) {
                    await api.registerContentScripts([script]);
                } else {
                    throw error;
                }
            }
        } else {
            try {
                await api.registerContentScripts([script]);
            } catch (error) {
                if (isDuplicateScriptIdError(error)) {
                    await api.updateContentScripts([script]);
                } else {
                    throw error;
                }
            }
        }
    };

    return (): Promise<void> => {
        if (inFlight !== null) {
            return inFlight;
        }
        const pending = run().finally(() => {
            if (inFlight === pending) {
                inFlight = null;
            }
        });
        inFlight = pending;
        return pending;
    };
}
