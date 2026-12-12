import fs from "node:fs";
import path from "node:path";
import { createRsbuild, defineConfig, logger, type RsbuildPlugin } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";
import { pluginTypeCheck } from "@rsbuild/plugin-type-check";

type BrowserTarget = "chrome" | "chromium" | "edge" | "firefox" | "safari";

const MANIFEST_EXTRA_BY_BROWSER: Record<BrowserTarget, string> = {
    chrome: "chrome-manifest-extra.json",
    chromium: "chrome-manifest-extra.json",
    edge: "chrome-manifest-extra.json",
    firefox: "firefox-manifest-extra.json",
    safari: "safari-manifest-extra.json",
};

const IGNORED_CONFIG_DIFF_KEYS = new Set([
    "serverAddress",
    "testingServerAddress",
    "serverAddressComment",
    "freeChapterAccess",
]);

const DOC_CACHE_REL_DIR = "node_modules/.cache/bili-cleaner";

function mergeManifest(target: Record<string, unknown>, extra: Record<string, unknown>): Record<string, unknown> {
    for (const [key, extraVal] of Object.entries(extra)) {
        const curVal = target[key];
        if (Array.isArray(curVal) && Array.isArray(extraVal)) {
            target[key] = [...curVal, ...extraVal];
        } else if (
            curVal !== null &&
            extraVal !== null &&
            typeof curVal === "object" &&
            typeof extraVal === "object" &&
            !Array.isArray(curVal) &&
            !Array.isArray(extraVal)
        ) {
            mergeManifest(curVal as Record<string, unknown>, extraVal as Record<string, unknown>);
        } else {
            target[key] = extraVal;
        }
    }
    return target;
}

function hasMissingConfigKeys(actual: Record<string, unknown>, expected: Record<string, unknown>): boolean {
    let missing = false;
    for (const [key, expectedVal] of Object.entries(expected)) {
        if (IGNORED_CONFIG_DIFF_KEYS.has(key)) continue;
        const actualVal = actual?.[key];
        if (Array.isArray(expectedVal)) {
            if (!Array.isArray(actualVal) || !expectedVal.every((item) => actualVal.includes(item))) {
                missing = true;
            }
        } else if (expectedVal !== null && typeof expectedVal === "object") {
            if (
                actualVal === null ||
                typeof actualVal !== "object" ||
                hasMissingConfigKeys(actualVal as Record<string, unknown>, expectedVal as Record<string, unknown>)
            ) {
                missing = true;
            }
        } else if (actualVal !== expectedVal) {
            missing = true;
        }
    }
    return missing;
}

function resolveBrowserTarget(raw: string | undefined): BrowserTarget {
    const normalized = (raw || "chrome").trim().toLowerCase();
    if (normalized in MANIFEST_EXTRA_BY_BROWSER) {
        return normalized as BrowserTarget;
    }
    throw new Error(`Unsupported BROWSER target "${raw}". Expected chrome, edge, firefox, or safari.`);
}

function resolveCliMode(defaultEnv: string): "production" | "development" {
    const args = process.argv;
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if ((arg === "--mode" || arg === "-m") && args[i + 1]) {
            return args[i + 1] === "development" ? "development" : "production";
        }
        if (arg.startsWith("--mode=")) {
            return arg.slice("--mode=".length) === "development" ? "development" : "production";
        }
    }
    if (process.env.NODE_ENV === "development" || defaultEnv === "development") {
        return "development";
    }
    return "production";
}

function pluginWebExtension(browser: BrowserTarget, isProd: boolean): RsbuildPlugin {
    return {
        name: "bili-cleaner:web-extension",
        setup(api) {
            let activeCompiler: { modifiedFiles?: ReadonlySet<string> } | null = null;

            api.onAfterCreateCompiler(({ compiler }) => {
                activeCompiler = compiler as unknown as { modifiedFiles?: ReadonlySet<string> };
            });

            api.onBeforeBuild(async ({ isFirstCompile }) => {
                const docCachePath = path.resolve(api.context.rootPath, DOC_CACHE_REL_DIR, "document.js");
                const prevDocBytes = fs.existsSync(docCachePath) ? fs.readFileSync(docCachePath, "utf8") : null;

                // Pre-bundle MAIN-world document.ts so MV2 content script can inline it via ?raw
                const docRsbuild = await createRsbuild({
                    cwd: api.context.rootPath,
                    rsbuildConfig: {
                        logLevel: "error",
                        mode: isProd ? "production" : "development",
                        dev: {
                            hmr: false,
                            liveReload: false,
                        },
                        source: {
                            entry: { document: "./src/document/document.ts" },
                        },
                        output: {
                            target: "web",
                            distPath: { root: DOC_CACHE_REL_DIR, js: "" },
                            filenameHash: false,
                            cleanDistPath: true,
                            sourceMap: { js: false },
                        },
                        performance: {
                            chunkSplit: { strategy: "all-in-one" },
                        },
                        server: { publicDir: false },
                        tools: { htmlPlugin: false },
                    },
                });
                await docRsbuild.build();

                // In --watch rebuilds, notify Rspack if cached document.js changed so content.js invalidates ?raw
                if (!isFirstCompile && activeCompiler && fs.existsSync(docCachePath)) {
                    const nextDocBytes = fs.readFileSync(docCachePath, "utf8");
                    if (nextDocBytes !== prevDocBytes && activeCompiler.modifiedFiles) {
                        const updated = new Set(activeCompiler.modifiedFiles);
                        updated.add(docCachePath);
                        activeCompiler.modifiedFiles = updated;
                    }
                }

                if (isFirstCompile) {
                    const examplePath = path.resolve(api.context.rootPath, "config.json.example");
                    const currentPath = path.resolve(api.context.rootPath, "config.json");
                    if (fs.existsSync(examplePath) && fs.existsSync(currentPath)) {
                        const exampleCfg = JSON.parse(fs.readFileSync(examplePath, "utf8"));
                        const currentCfg = JSON.parse(fs.readFileSync(currentPath, "utf8"));
                        if (hasMissingConfigKeys(currentCfg, exampleCfg)) {
                            logger.warn("config.json differs from config.json.example");
                        }
                    }
                }
            });

            api.onAfterBuild(({ environments }) => {
                const distRoot = Object.values(environments)[0]?.distPath ?? path.resolve(api.context.rootPath, "dist");
                const baseManifest = JSON.parse(
                    fs.readFileSync(path.resolve(api.context.rootPath, "manifest/manifest.json"), "utf8")
                );
                const extraManifest = JSON.parse(
                    fs.readFileSync(
                        path.resolve(api.context.rootPath, "manifest", MANIFEST_EXTRA_BY_BROWSER[browser]),
                        "utf8"
                    )
                );
                const merged = mergeManifest(baseManifest, extraManifest);
                fs.mkdirSync(distRoot, { recursive: true });
                fs.writeFileSync(
                    path.join(distRoot, "manifest.json"),
                    isProd ? JSON.stringify(merged, null, 2) : JSON.stringify(merged)
                );
            });
        },
    };
}

export default defineConfig(({ env }) => {
    const browser = resolveBrowserTarget(process.env.BROWSER);
    const mode = resolveCliMode(env);
    const isProd = mode === "production";
    const isWatch = process.argv.includes("--watch") || process.argv.includes("-w");

    return {
        mode,
        dev: {
            hmr: false,
            liveReload: false,
        },
        plugins: [
            pluginReact({
                fastRefresh: false,
            }),
            pluginTypeCheck({
                tsCheckerOptions: {
                    typescript: {
                        configFile: isProd ? "tsconfig-production.json" : "tsconfig.json",
                    },
                },
            }),
            pluginWebExtension(browser, isProd),
        ],
        source: {
            // Include pre-bundled document.js cache path so Rsbuild's native ?raw rule treats it as asset/source
            include: [/node_modules[\\/]\.cache[\\/]bili-cleaner/],
            entry: {
                background: "./src/background.ts",
                content: "./src/content.ts",
                contributions: "./src/contributions/index.tsx",
                document: "./src/document/document.ts",
                help: "./src/help.ts",
                options: "./src/options.ts",
                permissions: "./src/permissions.ts",
                popup: "./src/popup/popupRender.tsx",
            },
        },
        output: {
            target: "web",
            distPath: {
                root: "dist",
                js: "js",
            },
            filenameHash: false,
            cleanDistPath: !isWatch,
            sourceMap: {
                js: isProd ? false : "inline-source-map",
            },
        },
        performance: {
            chunkSplit: {
                strategy: "all-in-one",
            },
            printFileSize: true,
        },
        tools: {
            htmlPlugin: false,
        },
    };
});
