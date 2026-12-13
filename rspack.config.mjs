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

function emitManifestPlugin(browser, isProd) {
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
            new rspack.CopyRspackPlugin({ patterns: [{ from: "public", to: "." }] }),
            new TsCheckerRspackPlugin({
                typescript: { configFile: isProd ? "tsconfig-production.json" : "tsconfig.json" },
            }),
            emitManifestPlugin(browser, isProd),
        ],
    };
});
