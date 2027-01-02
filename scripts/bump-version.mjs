#!/usr/bin/env node
/**
 * Bump Bili-Cleaner version consistently across manifest/manifest.json and package.json.
 *
 * Usage:
 *   node scripts/bump-version.mjs patch|minor|major|<X.Y.Z> [--dry-run] [--print-next]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?$/;

export function computeNextVersion(currentVersion, spec) {
    const m = SEMVER_RE.exec(String(currentVersion || "").trim());
    if (!m) {
        throw new Error(`Current version "${currentVersion}" is not valid semver.`);
    }
    const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const clean = String(spec || "").trim();
    if (clean === "patch") return `${major}.${minor}.${patch + 1}`;
    if (clean === "minor") return `${major}.${minor + 1}.0`;
    if (clean === "major") return `${major + 1}.0.0`;
    if (SEMVER_RE.test(clean)) return clean;
    throw new Error(`Invalid bump spec "${spec}". Expected patch, minor, major, or X.Y.Z.`);
}

export function isFeatureBumpVersion(previousVersion, nextVersion) {
    const prev = SEMVER_RE.exec(String(previousVersion || "").trim());
    const next = SEMVER_RE.exec(String(nextVersion || "").trim());
    if (!prev || !next) return false;
    const [pMaj, pMin] = [Number(prev[1]), Number(prev[2])];
    const [nMaj, nMin] = [Number(next[1]), Number(next[2])];
    return nMaj > pMaj || (nMaj === pMaj && nMin > pMin);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const args = process.argv.slice(2);
    const spec = args.find((a) => !a.startsWith("--"));
    const dryRun = args.includes("--dry-run");
    const printNext = args.includes("--print-next");

    if (!spec) {
        console.error("Usage: node scripts/bump-version.mjs <patch|minor|major|X.Y.Z> [--dry-run] [--print-next]");
        process.exit(1);
    }

    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const manifestPath = path.join(root, "manifest/manifest.json");
    const currentVersion = JSON.parse(fs.readFileSync(manifestPath, "utf8")).version;
    const nextVersion = computeNextVersion(currentVersion, spec);

    if (printNext) {
        process.stdout.write(nextVersion + "\n");
        process.exit(0);
    }

    for (const rel of ["manifest/manifest.json", "package.json"]) {
        const abs = path.join(root, rel);
        const json = JSON.parse(fs.readFileSync(abs, "utf8"));
        const prev = json.version;
        if (!dryRun) {
            json.version = nextVersion;
            fs.writeFileSync(abs, JSON.stringify(json, null, rel.startsWith("manifest/") ? 4 : 2) + "\n", "utf8");
        }
        console.log(`${dryRun ? "[dry-run] " : ""}Updated ${rel}: ${prev} -> ${nextVersion}`);
    }

    if (isFeatureBumpVersion(currentVersion, nextVersion)) {
        const whatsNewPath = path.join(root, "src/utils/whatsNewCore.ts");
        const hasReleaseEntry =
            fs.existsSync(whatsNewPath) &&
            fs.readFileSync(whatsNewPath, "utf8").includes(`version: "${nextVersion}"`);
        if (!hasReleaseEntry) {
            console.log(
                `\n[What's New] Feature/major release v${nextVersion} detected:\n` +
                    `  - Add release highlights for "${nextVersion}" in src/utils/whatsNewCore.ts\n` +
                    `  - Add matching en, zh_TW, zh_HK & ja keys in public/_locales/{en,zh_TW,zh_HK,ja}/messages.json\n` +
                    `  - Update CHANGELOG.md before tagging v${nextVersion}`
            );
        }
    }

    if (!dryRun) {
        console.log(
            `\nNext steps to trigger auto-release:\n  git add manifest/manifest.json package.json\n  git commit -m "chore: release v${nextVersion}"\n  git tag v${nextVersion}\n  git push origin main --tags`
        );
    }
}
