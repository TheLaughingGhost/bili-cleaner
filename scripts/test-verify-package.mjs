import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { verifyPackage } from "./verify-package.mjs";
import { computeNextVersion } from "./bump-version.mjs";

function makeTempExt(manifest, extraFiles = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bili-cleaner-pkg-test-"));
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
    for (const [rel, content] of Object.entries(extraFiles)) {
        const abs = path.join(dir, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content);
    }
    return dir;
}

test("verifyPackage passes a clean MV3 Chrome package", () => {
    const dir = makeTempExt(
        {
            manifest_version: 3,
            name: "Bili-Cleaner",
            version: "1.0.0",
            icons: { "128": "icons/icon128.png" },
            action: { default_popup: "popup.html", default_icon: { "128": "icons/icon128.png" } },
            background: { service_worker: "./js/background.js" },
            host_permissions: [
                "https://*.bilibili.com/*",
                "https://bili-cleaner.thelaughingghost.workers.dev/*",
            ],
            web_accessible_resources: [
                { resources: ["js/document.js"], matches: ["https://*.bilibili.com/*"] },
            ],
        },
        {
            "icons/icon128.png": Buffer.from("png"),
            "popup.html": "<!doctype html><script src=\"js/popup.js\"></script>",
            "js/background.js": "console.log('ok');",
            "js/document.js": "console.log('doc');",
        }
    );
    try {
        const res = verifyPackage(dir, { target: "chrome", expectedVersion: "1.0.0" });
        assert.equal(res.ok, true, res.errors.join("; "));
        assert.equal(res.version, "1.0.0");
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("verifyPackage catches theme_icons, wildcard WAR, missing files, remote scripts, and CJK", () => {
    const dir = makeTempExt(
        {
            manifest_version: 3,
            name: "Bili-Cleaner",
            version: "1.0.0",
            action: { default_popup: "popup.html", theme_icons: [{ light: "a.png", dark: "a.png", size: 16 }] },
            background: { service_worker: "js/missing.js" },
            web_accessible_resources: [{ resources: ["js/doc.js"], matches: ["*://*/*"] }],
        },
        {
            "popup.html": "<script src=\"https://evil.example/remote.js\"></script>",
            "_locales/en/messages.json": "{\"msg\":{\"message\":\"\u4e2d\"}}",
            "js/doc.js": "console.log('ok');",
        }
    );
    try {
        const res = verifyPackage(dir, { target: "chrome", expectedVersion: "1.0.1" });
        assert.equal(res.ok, false);
        assert.ok(res.errors.some((e) => e.includes("does not match expected")));
        assert.ok(res.errors.some((e) => e.includes("theme_icons")));
        assert.ok(res.errors.some((e) => e.includes("*://*/*")));
        assert.ok(res.errors.some((e) => e.includes("missing files")));
        assert.ok(res.errors.some((e) => e.includes("Remote <script")));
        assert.ok(res.errors.some((e) => e.includes("CJK")));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("verifyPackage allows zh_TW, zh_HK, and ja locales while rejecting Simplified Chinese in zh_TW/zh_HK and CJK/Kana outside allowed locales", () => {
    const baseManifest = {
        manifest_version: 3,
        name: "Bili-Cleaner",
        version: "1.0.0",
        icons: { "128": "icons/icon128.png" },
        action: { default_popup: "popup.html", default_icon: { "128": "icons/icon128.png" } },
        background: { service_worker: "./js/background.js" },
        host_permissions: [
            "https://*.bilibili.com/*",
            "https://bili-cleaner.thelaughingghost.workers.dev/*",
        ],
    };
    const goodDir = makeTempExt(baseManifest, {
        "icons/icon128.png": Buffer.from("png"),
        "popup.html": "<!doctype html><script src=\"js/popup.js\"></script>",
        "js/background.js": "console.log('ok');",
        "_locales/en/messages.json": JSON.stringify({ fullName: { message: "Bili-Cleaner" } }),
        "_locales/zh_TW/messages.json": JSON.stringify({ optionsTabBehavior: { message: "\u5f71\u7247\u8df3\u904e" } }),
        "_locales/zh_HK/messages.json": JSON.stringify({ optionsTabBehavior: { message: "\u5f71\u7247\u8df3\u904e" } }),
        "_locales/ja/messages.json": JSON.stringify({ optionsTabBehavior: { message: "\u52d5\u753b\u30b9\u30ad\u30c3\u30d7\u6570" } }),
    });
    const badTwDir = makeTempExt(baseManifest, {
        "icons/icon128.png": Buffer.from("png"),
        "popup.html": "<!doctype html><script src=\"js/popup.js\"></script>",
        "js/background.js": "console.log('ok');",
        "_locales/zh_TW/messages.json": JSON.stringify({ optionsTabBehavior: { message: "\u89c6\u9891\u8df3\u8fc7" } }),
    });
    const badHkDir = makeTempExt(baseManifest, {
        "icons/icon128.png": Buffer.from("png"),
        "popup.html": "<!doctype html><script src=\"js/popup.js\"></script>",
        "js/background.js": "console.log('ok');",
        "_locales/zh_HK/messages.json": JSON.stringify({ optionsTabBehavior: { message: "\u89c6\u9891\u8df3\u8fc7" } }),
    });
    const badKanaDir = makeTempExt(baseManifest, {
        "icons/icon128.png": Buffer.from("png"),
        "popup.html": "<!doctype html><title>\u30af\u30ea\u30fc\u30ca\u30fc</title><script src=\"js/popup.js\"></script>",
        "js/background.js": "console.log('ok');",
    });
    try {
        const good = verifyPackage(goodDir, { target: "chrome", expectedVersion: "1.0.0" });
        assert.equal(good.ok, true, good.errors.join("; "));
        const badTw = verifyPackage(badTwDir, { target: "chrome", expectedVersion: "1.0.0" });
        assert.equal(badTw.ok, false);
        assert.ok(badTw.errors.some((e) => e.includes("Simplified Chinese")));
        const badHk = verifyPackage(badHkDir, { target: "chrome", expectedVersion: "1.0.0" });
        assert.equal(badHk.ok, false);
        assert.ok(badHk.errors.some((e) => e.includes("Simplified Chinese")));
        const badKana = verifyPackage(badKanaDir, { target: "chrome", expectedVersion: "1.0.0" });
        assert.equal(badKana.ok, false);
        assert.ok(badKana.errors.some((e) => e.includes("CJK")));
    } finally {
        fs.rmSync(goodDir, { recursive: true, force: true });
        fs.rmSync(badTwDir, { recursive: true, force: true });
        fs.rmSync(badHkDir, { recursive: true, force: true });
        fs.rmSync(badKanaDir, { recursive: true, force: true });
    }
});

test("verifyPackage enforces expectedChannel for prod vs dev packages", () => {
    const prodDir = makeTempExt(
        {
            manifest_version: 3,
            name: "__MSG_fullName__",
            version: "1.0.0",
            icons: { "128": "icons/icon128.png" },
            action: { default_title: "Bili-Cleaner", default_popup: "popup.html", default_icon: { "128": "icons/icon128.png" } },
            background: { service_worker: "./js/background.js" },
            host_permissions: [
                "https://*.bilibili.com/*",
                "https://bili-cleaner.thelaughingghost.workers.dev/*",
            ],
        },
        {
            "icons/icon128.png": Buffer.from("png"),
            "icons/IconSponsorBlocker.svg": '<svg xmlns="http://www.w3.org/2000/svg" aria-label="Bili-Cleaner icon"></svg>',
            "popup.html": '<!doctype html><script src="js/popup.js"></script>',
            "js/background.js": "console.log('ok');",
        }
    );
    const devDir = makeTempExt(
        {
            manifest_version: 3,
            name: "Bili-Cleaner (Dev)",
            version: "1.0.0",
            icons: { "128": "icons/icon128.png" },
            action: { default_title: "Bili-Cleaner (Dev)", default_popup: "popup.html", default_icon: { "128": "icons/icon128.png" } },
            background: { service_worker: "./js/background.js" },
            host_permissions: [
                "https://*.bilibili.com/*",
                "https://bili-cleaner.thelaughingghost.workers.dev/*",
            ],
        },
        {
            "icons/icon128.png": Buffer.from("png"),
            "icons/IconSponsorBlocker.svg": '<svg xmlns="http://www.w3.org/2000/svg" data-channel="dev"></svg>',
            "popup.html": '<!doctype html><script src="js/popup.js"></script>',
            "js/background.js": "console.log('ok');",
        }
    );
    try {
        const prodOk = verifyPackage(prodDir, { target: "chrome", expectedVersion: "1.0.0", expectedChannel: "prod" });
        assert.equal(prodOk.ok, true, prodOk.errors.join("; "));
        assert.equal(prodOk.channel, "prod");

        const prodAsDev = verifyPackage(prodDir, { target: "chrome", expectedVersion: "1.0.0", expectedChannel: "dev" });
        assert.equal(prodAsDev.ok, false);
        assert.ok(prodAsDev.errors.some((e) => e.includes("Dev manifest name/title")));
        assert.ok(prodAsDev.errors.some((e) => e.includes("dev icon")));

        const devOk = verifyPackage(devDir, { target: "chrome", expectedVersion: "1.0.0", expectedChannel: "dev" });
        assert.equal(devOk.ok, true, devOk.errors.join("; "));
        assert.equal(devOk.channel, "dev");

        const devAsProd = verifyPackage(devDir, { target: "chrome", expectedVersion: "1.0.0", expectedChannel: "prod" });
        assert.equal(devAsProd.ok, false);
        assert.ok(devAsProd.errors.some((e) => e.includes("Production package must not use Dev")));
        assert.ok(devAsProd.errors.some((e) => e.includes("Production package must not bundle the dev icon")));
    } finally {
        fs.rmSync(prodDir, { recursive: true, force: true });
        fs.rmSync(devDir, { recursive: true, force: true });
    }
});

test("computeNextVersion handles patch, minor, major, and explicit semver", () => {
    assert.equal(computeNextVersion("1.0.0", "patch"), "1.0.1");
    assert.equal(computeNextVersion("1.0.0", "minor"), "1.1.0");
    assert.equal(computeNextVersion("1.0.0", "major"), "2.0.0");
    assert.equal(computeNextVersion("1.0.0", "1.2.3"), "1.2.3");
    assert.throws(() => computeNextVersion("1.0.0", "invalid"));
});
