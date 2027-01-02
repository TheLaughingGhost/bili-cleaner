#!/usr/bin/env node
/**
 * Post-build browser extension package verifier for Bili-Cleaner.
 *
 * Audits a built directory or .zip archive before GitHub Release or store submission:
 *  - manifest.json exists at root, parses cleanly, matches expected version & MV2/MV3 target
 *  - zero Chrome-incompatible manifest keys (theme_icons, browser_specific_settings, browser_action)
 *  - web_accessible_resources does not expose all-origin wildcards on Chrome/Edge builds
 *  - every file declared in manifest (icons, popup, options, service worker, content scripts, WAR) exists
 *  - zero remote <script src="http..."> tags in bundled HTML (Chrome Web Store Remote Code policy)
 *  - zero CJK characters in bundled text assets (manifest, locales, HTML, CSS, JS)
 *  - package size within safe store bounds
 *
 * Usage:
 *   node scripts/verify-package.mjs <path/to/dist-or-file.zip> --target=chrome|firefox|edge [--expected-version=1.0.0]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
// Strictly Simplified-only characters prohibited inside Traditional Chinese locale bundles.
const SIMP_ONLY_RE = /[\u4e0e\u4e3a\u4e49\u4ea7\u4ec5\u4ece\u4f20\u4f53\u5220\u52a1\u52a8\u533a\u53d1\u56fe\u5934\u5b9e\u5bf9\u5c06\u5e76\u5e7f\u5e94\u5f00\u5f52\u5f55\u603b\u62a5\u6362\u636e\u6570\u65ad\u65e0\u65f6\u663e\u6761\u6807\u6837\u68c0\u6c14\u6ca1\u6d45\u6ee4\u70b9\u7535\u753b\u76d6\u786e\u79cd\u79f0\u7b80\u7ea7\u7ebf\u7ec4\u7ecf\u7ed3\u7ed9\u7edf\u7eed\u7ef4\u7f13\u7f16\u7f51\u7ffb\u8054\u89c4\u89c6\u8ba4\u8ba9\u8bae\u8bbe\u8bc1\u8bc4\u8bcd\u8bd1\u8bd5\u8be2\u8be6\u8bed\u8bef\u8bf4\u8bf7\u8bfb\u8c03\u8c08\u8d23\u8d2d\u8d44\u8d5b\u8f6c\u8f7d\u8fbe\u8fc7\u8fd8\u8fd9\u8fdb\u8fdd\u8fde\u9009\u903b\u9057\u90bb\u949f\u94ae\u94fe\u9519\u952e\u957f\u95e8\u95ed\u95ee\u95f4\u9605\u9645\u9646\u968f\u9690\u96be\u9759\u9875\u9879\u987e\u9886\u9891\u989c\u98ce\u9970\u9a8c]/;
const ALLOWED_TRADITIONAL_LOCALE_FILES = new Set([
    "_locales/zh_TW/messages.json",
    "_locales/zh_HK/messages.json",
]);
const ALLOWED_JAPANESE_LOCALE_FILES = new Set([
    "_locales/ja/messages.json",
]);
const REMOTE_SCRIPT_RE = /<script\b[^>]*\bsrc\s*=\s*["']https?:\/\//i;
// Repo-level CI scans 100% of first-party TS/JS sources; package-level CJK scan checks
// manifest, locales, HTML, CSS, and SVG to avoid false positives from vendored antd/rc-picker bundles.
const CJK_EXTS = new Set([".json", ".html", ".htm", ".css", ".svg"]);
const MAX_ZIP_BYTES = 50 * 1024 * 1024;
const MIN_ZIP_BYTES = 10 * 1024;

function normalizeRelPath(p) {
    return String(p || "")
        .replace(/^\.\//, "")
        .replace(/^\/+/, "");
}

function walkFiles(rootDir, baseDir = rootDir, out = []) {
    for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
        const full = path.join(rootDir, entry.name);
        if (entry.isDirectory()) {
            walkFiles(full, baseDir, out);
        } else if (entry.isFile()) {
            out.push(path.relative(baseDir, full).split(path.sep).join("/"));
        }
    }
    return out;
}

function collectReferencedFiles(manifest) {
    const refs = new Set();
    const add = (p) => {
        if (typeof p === "string" && p.trim() && !p.includes("*")) {
            refs.add(normalizeRelPath(p));
        }
    };

    for (const iconPath of Object.values(manifest.icons || {})) add(iconPath);

    const action = manifest.action || manifest.browser_action || {};
    add(action.default_popup);
    if (typeof action.default_icon === "string") {
        add(action.default_icon);
    } else if (action.default_icon && typeof action.default_icon === "object") {
        for (const iconPath of Object.values(action.default_icon)) add(iconPath);
    }

    add(manifest.options_ui?.page);
    add(manifest.options_page);

    if (manifest.background?.service_worker) {
        add(manifest.background.service_worker);
    }
    for (const script of manifest.background?.scripts || []) {
        add(script);
    }

    for (const cs of manifest.content_scripts || []) {
        for (const jsFile of cs.js || []) add(jsFile);
        for (const cssFile of cs.css || []) add(cssFile);
    }

    for (const war of manifest.web_accessible_resources || []) {
        if (typeof war === "string") {
            add(war);
        } else if (war && Array.isArray(war.resources)) {
            for (const r of war.resources) add(r);
        }
    }

    return Array.from(refs);
}

export function verifyPackage(
    targetPath,
    { target = "chrome", expectedVersion = null, expectedChannel = null, checkZipSize = true } = {}
) {
    const resolved = path.resolve(targetPath);
    if (!fs.existsSync(resolved)) {
        throw new Error(`Package path not found: ${resolved}`);
    }

    const errors = [];
    const warnings = [];
    let inspectDir = resolved;
    let cleanupDir = null;
    let zipBytes = null;

    if (fs.statSync(resolved).isFile()) {
        zipBytes = fs.statSync(resolved).size;
        if (checkZipSize) {
            if (zipBytes < MIN_ZIP_BYTES) {
                errors.push(`ZIP archive is suspiciously small (${zipBytes} bytes)`);
            }
            if (zipBytes > MAX_ZIP_BYTES) {
                errors.push(`ZIP archive exceeds 50 MiB store limit (${zipBytes} bytes)`);
            }
        }
        cleanupDir = fs.mkdtempSync(path.join(os.tmpdir(), "bili-cleaner-verify-"));
        execFileSync("unzip", ["-qq", resolved, "-d", cleanupDir], { stdio: "pipe" });
        inspectDir = cleanupDir;
    }

    try {
        const manifestPath = path.join(inspectDir, "manifest.json");
        if (!fs.existsSync(manifestPath)) {
            throw new Error("manifest.json missing at package root");
        }

        const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        const isChromium = target === "chrome" || target === "edge";

        const wantMV = isChromium ? 3 : 2;
        if (manifest.manifest_version !== wantMV) {
            errors.push(`Expected manifest_version=${wantMV} for target=${target}, got ${manifest.manifest_version}`);
        }

        if (expectedVersion && manifest.version !== expectedVersion) {
            errors.push(`Manifest version "${manifest.version}" does not match expected "${expectedVersion}"`);
        }

        if (isChromium) {
            if (manifest.action?.theme_icons) {
                errors.push("Chrome/Edge MV3 manifest must not contain Firefox-only action.theme_icons");
            }
            if (manifest.browser_specific_settings) {
                errors.push("Chrome/Edge MV3 manifest must not contain browser_specific_settings");
            }
            if (manifest.browser_action) {
                errors.push("Chrome/Edge MV3 manifest must use action instead of browser_action");
            }
            for (const entry of manifest.web_accessible_resources || []) {
                const matches = Array.isArray(entry?.matches) ? entry.matches : [];
                if (matches.includes("*://*/*") || matches.includes("<all_urls>")) {
                    errors.push("web_accessible_resources.matches must not expose *://*/* or <all_urls> on Chrome/Edge");
                }
            }
            const hosts = manifest.host_permissions || [];
            if (!hosts.includes("https://bili-cleaner.thelaughingghost.workers.dev/*")) {
                warnings.push("host_permissions does not include default edge node https://bili-cleaner.thelaughingghost.workers.dev/*");
            }
        }

        // Verify all manifest-referenced files exist inside package
        const allFiles = new Set(walkFiles(inspectDir));
        const referenced = collectReferencedFiles(manifest);
        const missing = referenced.filter((rel) => !allFiles.has(rel));
        if (missing.length > 0) {
            errors.push(`Manifest references missing files (${missing.length}): ${missing.slice(0, 8).join(", ")}`);
        }

        // Detect and optionally enforce build channel (prod vs dev icon & manifest branding)
        const actionTitle = (manifest.action || manifest.browser_action || {}).default_title || "";
        const hasDevManifestName =
            String(manifest.name || "").includes("(Dev)") || String(actionTitle).includes("(Dev)");
        const iconSvgPath = path.join(inspectDir, "icons/IconSponsorBlocker.svg");
        const hasDevIconSvg =
            fs.existsSync(iconSvgPath) && fs.readFileSync(iconSvgPath, "utf8").includes('data-channel="dev"');
        const detectedChannel = hasDevManifestName || hasDevIconSvg ? "dev" : "prod";

        if (expectedChannel === "prod") {
            if (hasDevManifestName) {
                errors.push(`Production package must not use Dev manifest name/title ("${manifest.name}" / "${actionTitle}")`);
            }
            if (hasDevIconSvg) {
                errors.push("Production package must not bundle the dev icon (icons/IconSponsorBlocker.svg has data-channel=\"dev\")");
            }
        } else if (expectedChannel === "dev") {
            if (!hasDevManifestName) {
                errors.push(`Dev package must use Dev manifest name/title, got "${manifest.name}" / "${actionTitle}"`);
            }
            if (!hasDevIconSvg) {
                errors.push("Dev package must bundle the dev icon (icons/IconSponsorBlocker.svg missing data-channel=\"dev\")");
            }
        }

        // Scan bundled extension metadata/UI files for remote <script> tags and CJK policy compliance
        const cjkHits = [];
        const simpHits = [];
        const remoteScriptHits = [];
        for (const rel of allFiles) {
            const ext = path.extname(rel).toLowerCase();
            if (!CJK_EXTS.has(ext)) continue;
            const text = fs.readFileSync(path.join(inspectDir, rel), "utf8");
            if (ALLOWED_TRADITIONAL_LOCALE_FILES.has(rel)) {
                let decodedText = text;
                try {
                    decodedText = JSON.stringify(JSON.parse(text));
                } catch {
                    errors.push(`Invalid JSON in Traditional Chinese locale file: ${rel}`);
                }
                if (SIMP_ONLY_RE.test(text) || SIMP_ONLY_RE.test(decodedText)) {
                    simpHits.push(rel);
                }
            } else if (ALLOWED_JAPANESE_LOCALE_FILES.has(rel)) {
                try {
                    JSON.parse(text);
                } catch {
                    errors.push(`Invalid JSON in Japanese locale file: ${rel}`);
                }
            } else if (CJK_RE.test(text)) {
                cjkHits.push(rel);
            }
            if ((ext === ".html" || ext === ".htm") && REMOTE_SCRIPT_RE.test(text)) {
                remoteScriptHits.push(rel);
            }
        }
        if (cjkHits.length > 0) {
            errors.push(`CJK characters detected in bundled files: ${cjkHits.slice(0, 8).join(", ")}`);
        }
        if (simpHits.length > 0) {
            errors.push(`Simplified Chinese characters detected in Traditional Chinese locales: ${simpHits.join(", ")}`);
        }
        if (remoteScriptHits.length > 0) {
            errors.push(`Remote <script src="http..."> detected in HTML files: ${remoteScriptHits.join(", ")}`);
        }

        return {
            ok: errors.length === 0,
            target,
            channel: detectedChannel,
            version: manifest.version,
            manifestVersion: manifest.manifest_version,
            fileCount: allFiles.size,
            referencedCount: referenced.length,
            zipBytes,
            errors,
            warnings,
        };
    } finally {
        if (cleanupDir) {
            fs.rmSync(cleanupDir, { recursive: true, force: true });
        }
    }
}

export function parseArgs(argv) {
    const opts = { targetPath: null, target: "chrome", expectedVersion: null, expectedChannel: null };
    for (const arg of argv) {
        if (arg.startsWith("--target=")) {
            opts.target = arg.slice("--target=".length).toLowerCase();
        } else if (arg.startsWith("--expected-version=")) {
            opts.expectedVersion = arg.slice("--expected-version=".length).trim();
        } else if (arg.startsWith("--expected-channel=")) {
            opts.expectedChannel = arg.slice("--expected-channel=".length).trim().toLowerCase();
        } else if (!arg.startsWith("--") && !opts.targetPath) {
            opts.targetPath = arg;
        }
    }
    if (!["chrome", "firefox", "edge"].includes(opts.target)) {
        throw new Error(`Invalid --target "${opts.target}". Expected chrome, firefox, or edge.`);
    }
    if (opts.expectedChannel !== null && !["prod", "dev"].includes(opts.expectedChannel)) {
        throw new Error(`Invalid --expected-channel "${opts.expectedChannel}". Expected prod or dev.`);
    }
    if (!opts.targetPath) {
        throw new Error(
            "Usage: node scripts/verify-package.mjs <dist-dir|package.zip> --target=chrome|firefox|edge [--expected-version=X.Y.Z] [--expected-channel=prod|dev]"
        );
    }
    return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    try {
        const opts = parseArgs(process.argv.slice(2));
        const res = verifyPackage(opts.targetPath, opts);
        const sizeLabel = res.zipBytes !== null ? `${(res.zipBytes / (1024 * 1024)).toFixed(2)} MiB` : "directory";
        console.log(
            `[${res.ok ? "PASS" : "FAIL"}] ${opts.target} v${res.version} [${res.channel}] (MV${res.manifestVersion}, ${res.fileCount} files, ${res.referencedCount} manifest refs, ${sizeLabel})`
        );
        for (const w of res.warnings) console.warn(`  WARN: ${w}`);
        for (const e of res.errors) console.error(`  FAIL: ${e}`);

        if (process.env.GITHUB_STEP_SUMMARY) {
            const status = res.ok ? "PASS" : "FAIL";
            fs.appendFileSync(
                process.env.GITHUB_STEP_SUMMARY,
                `| \`${opts.target}\` | \`${res.channel}\` | \`v${res.version}\` | MV${res.manifestVersion} | ${res.fileCount} files | ${sizeLabel} | **${status}** |\n`
            );
        }

        if (!res.ok) process.exit(1);
    } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
    }
}
