import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@rspack/cli";
import { rspack } from "@rspack/core";
import { TsCheckerRspackPlugin } from "ts-checker-rspack-plugin";

const EXTRA_MANIFEST = {
    chrome: "chrome-manifest-extra.json",
    chromium: "chrome-manifest-extra.json",
    edge: "chrome-manifest-extra.json",
    firefox: "firefox-manifest-extra.json",
    safari: "safari-manifest-extra.json",
};

const DEV_ICON_FILES = [
    "IconSponsorBlocker.svg",
    "LogoSponsorBlocker.svg",
    "IconSponsorBlocker16px.png",
    "IconSponsorBlocker32px.png",
    "IconSponsorBlocker64px.png",
    "IconSponsorBlocker128px.png",
    "IconSponsorBlocker256px.png",
    "IconSponsorBlocker512px.png",
    "IconSponsorBlocker1024px.png",
];

function resolveBuildChannel(isProdMode) {
    const raw = (process.env.BUILD_CHANNEL || "").trim().toLowerCase();
    if (raw === "prod" || raw === "production") return "prod";
    if (raw === "dev" || raw === "development" || raw === "test") return "dev";
    if (raw) {
        throw new Error(`Unsupported BUILD_CHANNEL "${raw}". Expected "prod" or "dev".`);
    }
    return isProdMode ? "prod" : "dev";
}

function emitManifestPlugin(browser, isProd, channel) {
    const extraFile = EXTRA_MANIFEST[browser];
    if (!extraFile) {
        throw new Error(`Unsupported BROWSER "${browser}". Expected chrome, edge, firefox, or safari.`);
    }

    return {
        name: "EmitManifestPlugin",
        apply(compiler) {
            const basePath = path.resolve("manifest/manifest.json");
            const extraPath = path.resolve("manifest", extraFile);
            compiler.hooks.thisCompilation.tap("EmitManifestPlugin", (compilation) => {
                compilation.fileDependencies.add(basePath);
                compilation.fileDependencies.add(extraPath);
                compilation.hooks.processAssets.tap(
                    { name: "EmitManifestPlugin", stage: rspack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
                    () => {
                        const manifest = {
                            ...JSON.parse(fs.readFileSync(basePath, "utf8")),
                            ...JSON.parse(fs.readFileSync(extraPath, "utf8")),
                        };
                        if (channel === "dev") {
                            manifest.name = "Bili-Cleaner (Dev)";
                            manifest.short_name = "Bili-Cleaner Dev";
                            if (manifest.action && typeof manifest.action === "object") {
                                manifest.action = { ...manifest.action, default_title: "Bili-Cleaner (Dev)" };
                            }
                            if (manifest.browser_action && typeof manifest.browser_action === "object") {
                                manifest.browser_action = {
                                    ...manifest.browser_action,
                                    default_title: "Bili-Cleaner (Dev)",
                                };
                            }
                        }
                        const json = isProd ? JSON.stringify(manifest, null, 2) : JSON.stringify(manifest);
                        compilation.emitAsset("manifest.json", new rspack.sources.RawSource(json));
                    }
                );
            });
        },
    };
}

export default defineConfig((_env, argv) => {
    const browser = (process.env.BROWSER || "chrome").trim().toLowerCase();
    const isProd = argv.mode !== "development";
    const channel = resolveBuildChannel(isProd);

    const copyPatterns =
        channel === "dev"
            ? [
                  {
                      from: "public",
                      to: ".",
                      globOptions: {
                          ignore: DEV_ICON_FILES.map((file) => `**/icons/${file}`),
                      },
                  },
                  { from: "assets/icons-dev", to: "icons" },
              ]
            : [{ from: "public", to: "." }];

    return {
        mode: isProd ? "production" : "development",
        devtool: isProd ? false : "inline-source-map",
        entry: {
            background: "./src/background.ts",
            content: "./src/content.ts",
            contributions: "./src/contributions/index.tsx",
            document: "./src/document/document.ts",
            help: "./src/help.ts",
            options: "./src/options.ts",
            permissions: "./src/permissions.ts",
            popup: "./src/popup/popupRender.tsx",
            whatsNew: "./src/whatsNew.ts",
        },
        output: {
            path: path.resolve("dist"),
            filename: "js/[name].js",
            clean: !argv.watch,
        },
        resolve: {
            extensions: [".ts", ".tsx", ".js"],
        },
        module: {
            rules: [
                { resourceQuery: /raw/, type: "asset/source" },
                {
                    test: /\.tsx?$/,
                    exclude: /node_modules/,
                    resourceQuery: { not: [/raw/] },
                    loader: "builtin:swc-loader",
                    options: {
                        jsc: {
                            target: "es2020",
                            parser: { syntax: "typescript", tsx: true },
                            transform: { react: { runtime: "automatic" } },
                        },
                    },
                },
            ],
        },
        optimization: {
            splitChunks: false,
        },
        performance: {
            hints: false,
        },
        plugins: [
            new rspack.CopyRspackPlugin({ patterns: copyPatterns }),
            new TsCheckerRspackPlugin({
                typescript: { configFile: isProd ? "tsconfig-production.json" : "tsconfig.json" },
            }),
            emitManifestPlugin(browser, isProd, channel),
        ],
    };
});
