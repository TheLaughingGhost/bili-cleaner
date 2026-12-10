#!/usr/bin/env node
/**
 * Chrome Web Store API v2 publisher for Bili-Cleaner.
 *
 * Implements Google's official Chrome Web Store API v2 lifecycle:
 *   1. Resolve OAuth 2.0 access token (CWS_ACCESS_TOKEN or refresh_token exchange)
 *   2. Pre-flight GET :fetchStatus (checks connection, policy flags, and version idempotency)
 *   3. POST /upload/v2/...:upload with extension ZIP
 *   4. Poll GET :fetchStatus if uploadState === "IN_PROGRESS" until SUCCEEDED
 *   5. POST /v2/...:publish with publishType & optional deployInfos
 *
 * Usage:
 *   node scripts/publish-cws-v2.mjs --check
 *   node scripts/publish-cws-v2.mjs builds/bili-cleaner-chrome.zip [--upload-only] [--publish-type=DEFAULT_PUBLISH|STAGED_PUBLISH] [--deploy-percentage=100] [--expected-version=1.0.0]
 *
 * Required environment variables (CWS_* preferred; CHROME_* accepted as fallback):
 *   CWS_PUBLISHER_ID
 *   CWS_ITEM_ID
 *   Either CWS_ACCESS_TOKEN OR (CWS_CLIENT_ID + CWS_CLIENT_SECRET + CWS_REFRESH_TOKEN)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API_BASE = "https://chromewebstore.googleapis.com";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const VALID_PUBLISH_TYPES = new Set(["DEFAULT_PUBLISH", "STAGED_PUBLISH"]);
const SUCCESS_PUBLISH_STATES = new Set([
    "PENDING_REVIEW",
    "PUBLISHED",
    "PUBLISHED_TO_TESTERS",
    "STAGED",
]);
const JSON_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 120_000;

function readEnv(env, primary, fallback) {
    return (env[primary] || (fallback ? env[fallback] : "") || "").trim();
}

export function parseCliArgs(argv) {
    const opts = {
        checkOnly: false,
        uploadOnly: process.env.CWS_UPLOAD_ONLY === "1" || process.env.CWS_UPLOAD_ONLY === "true",
        publishType: process.env.CWS_PUBLISH_TYPE || "DEFAULT_PUBLISH",
        deployPercentage: process.env.CWS_DEPLOY_PERCENTAGE ? Number(process.env.CWS_DEPLOY_PERCENTAGE) : null,
        expectedVersion: process.env.CWS_EXPECTED_VERSION || null,
        zipPath: null,
    };

    for (const arg of argv) {
        if (arg === "--check") {
            opts.checkOnly = true;
        } else if (arg === "--upload-only") {
            opts.uploadOnly = true;
        } else if (arg.startsWith("--publish-type=")) {
            opts.publishType = arg.slice("--publish-type=".length);
        } else if (arg.startsWith("--deploy-percentage=")) {
            opts.deployPercentage = Number(arg.slice("--deploy-percentage=".length));
        } else if (arg.startsWith("--expected-version=")) {
            opts.expectedVersion = arg.slice("--expected-version=".length);
        } else if (!arg.startsWith("--") && !opts.zipPath) {
            opts.zipPath = arg;
        }
    }

    if (!VALID_PUBLISH_TYPES.has(opts.publishType)) {
        throw new Error(`Invalid publishType "${opts.publishType}". Expected DEFAULT_PUBLISH or STAGED_PUBLISH.`);
    }
    if (
        opts.deployPercentage !== null &&
        (!Number.isInteger(opts.deployPercentage) || opts.deployPercentage < 1 || opts.deployPercentage > 100)
    ) {
        throw new Error(`Invalid deployPercentage "${opts.deployPercentage}". Expected integer between 1 and 100.`);
    }
    return opts;
}

export async function resolveAccessToken(env = process.env, fetchImpl = fetch) {
    const direct = readEnv(env, "CWS_ACCESS_TOKEN", "CHROME_ACCESS_TOKEN");
    if (direct) {
        return direct;
    }

    const clientId = readEnv(env, "CWS_CLIENT_ID", "CHROME_CLIENT_ID");
    const clientSecret = readEnv(env, "CWS_CLIENT_SECRET", "CHROME_CLIENT_SECRET");
    const refreshToken = readEnv(env, "CWS_REFRESH_TOKEN", "CHROME_REFRESH_TOKEN");

    if (!clientId || !clientSecret || !refreshToken) {
        throw new Error(
            "Missing Chrome Web Store credentials. Provide CWS_ACCESS_TOKEN, or CWS_CLIENT_ID + CWS_CLIENT_SECRET + CWS_REFRESH_TOKEN."
        );
    }

    const resp = await fetchImpl(OAUTH_TOKEN_URL, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(JSON_TIMEOUT_MS),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: refreshToken,
            grant_type: "refresh_token",
        }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || typeof data.access_token !== "string" || !data.access_token.trim()) {
        // Never dump raw OAuth response bodies; emit actionable guidance only.
        const errCode = typeof data.error === "string" ? data.error : "unknown_error";
        let hint = "Verify OAuth credentials and Chrome Web Store API enablement in Google Cloud Console.";
        if (errCode === "invalid_grant") {
            hint = "Re-authorize in Google OAuth Playground (or npm run cws:auth) and update CWS_REFRESH_TOKEN.";
        } else if (errCode === "invalid_client") {
            hint = "Verify CWS_CLIENT_ID and CWS_CLIENT_SECRET match your Google Cloud OAuth client.";
        }
        throw new Error(`Google OAuth token refresh failed (HTTP ${resp.status}, error=${errCode}). ${hint}`);
    }
    return data.access_token.trim();
}

function validateIds(publisherId, itemId) {
    if (!publisherId || !/^[A-Za-z0-9_-]{4,128}$/.test(publisherId)) {
        throw new Error("Missing or invalid CWS_PUBLISHER_ID.");
    }
    if (!itemId || !/^[a-p]{32}$/.test(itemId)) {
        throw new Error("Missing or invalid CWS_ITEM_ID (expected 32 lowercase characters a-p).");
    }
}

function itemResourceName(publisherId, itemId) {
    return `publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}`;
}

async function fetchJson(url, options, fetchImpl, timeoutMs = JSON_TIMEOUT_MS) {
    const resp = await fetchImpl(url, {
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
        ...options,
    });
    const text = await resp.text();
    let data = {};
    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = { raw: text.slice(0, 200) };
    }
    if (!resp.ok) {
        const msg = data?.error?.message || data?.error?.status || `HTTP ${resp.status}`;
        throw new Error(`CWS API ${resp.status} ${url}: ${msg}`);
    }
    return data;
}

export async function fetchItemStatus(itemName, token, fetchImpl = fetch) {
    return fetchJson(
        `${API_BASE}/v2/${itemName}:fetchStatus`,
        {
            method: "GET",
            headers: { Authorization: `Bearer ${token}` },
        },
        fetchImpl
    );
}

function getRevisionVersions(status) {
    const published = (status?.publishedItemRevisionStatus?.distributionChannels || [])
        .map((c) => c.crxVersion)
        .filter(Boolean);
    const submitted = (status?.submittedItemRevisionStatus?.distributionChannels || [])
        .map((c) => c.crxVersion)
        .filter(Boolean);
    return {
        publishedState: status?.publishedItemRevisionStatus?.state || "UNPUBLISHED",
        submittedState: status?.submittedItemRevisionStatus?.state || "NONE",
        publishedVersions: published,
        submittedVersions: submitted,
    };
}

function writeStepSummary(env, lines) {
    if (!env.GITHUB_STEP_SUMMARY) return;
    try {
        fs.appendFileSync(env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n", "utf8");
    } catch {
        // Ignore non-critical summary write errors
    }
}

export async function pollUploadComplete(
    itemName,
    token,
    { maxAttempts = 30, pollIntervalMs = 5000, fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log } = {}
) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        await sleep(pollIntervalMs);
        const status = await fetchItemStatus(itemName, token, fetchImpl);
        const state = status.lastAsyncUploadState;
        log(`Async upload poll ${attempt}/${maxAttempts}: lastAsyncUploadState=${state || "UNKNOWN"}`);
        if (state === "SUCCEEDED") {
            return status;
        }
        if (state === "FAILED" || state === "NOT_FOUND") {
            throw new Error(`Async upload failed with state=${state}`);
        }
    }
    throw new Error(`Timed out waiting for async upload to finish after ${maxAttempts} polls.`);
}

export async function publishToChromeWebStore(
    options,
    { env = process.env, fetchImpl = fetch, sleep, log = console.log } = {}
) {
    const publisherId = readEnv(env, "CWS_PUBLISHER_ID", "CHROME_PUBLISHER_ID");
    const itemId = readEnv(env, "CWS_ITEM_ID", "CHROME_ITEM_ID");
    validateIds(publisherId, itemId);

    const token = await resolveAccessToken(env, fetchImpl);
    const itemName = itemResourceName(publisherId, itemId);

    // 1. Pre-flight status check
    const initialStatus = await fetchItemStatus(itemName, token, fetchImpl);
    if (initialStatus.itemId && initialStatus.itemId !== itemId) {
        throw new Error(`CWS :fetchStatus returned unexpected itemId "${initialStatus.itemId}" (expected "${itemId}").`);
    }
    const summary = getRevisionVersions(initialStatus);
    log(
        `Store status: published=${summary.publishedState} [${summary.publishedVersions.join(", ") || "none"}], ` +
            `submitted=${summary.submittedState} [${summary.submittedVersions.join(", ") || "none"}]`
    );

    if (initialStatus.takenDown) {
        throw new Error("Item is currently taken down for a policy violation. Resolve it in the Developer Dashboard first.");
    }
    if (initialStatus.warned) {
        log("WARNING: Item has an active policy warning in the Chrome Web Store Developer Dashboard.");
    }

    if (options.checkOnly) {
        writeStepSummary(env, [
            "### Chrome Web Store API v2 Status Check",
            `- **Item ID:** \`${itemId}\``,
            `- **Published:** \`${summary.publishedState}\` (${summary.publishedVersions.join(", ") || "none"})`,
            `- **Submitted:** \`${summary.submittedState}\` (${summary.submittedVersions.join(", ") || "none"})`,
            `- **Policy Warning:** ${initialStatus.warned ? "YES" : "No"}`,
        ]);
        return { action: "check", status: initialStatus };
    }

    if (
        options.expectedVersion &&
        (summary.publishedVersions.includes(options.expectedVersion) ||
            summary.submittedVersions.includes(options.expectedVersion))
    ) {
        log(`Version ${options.expectedVersion} is already published or pending review on Chrome Web Store. Skipping upload.`);
        writeStepSummary(env, [
            "### Chrome Web Store Publish Skipped (Idempotent)",
            `- Version \`${options.expectedVersion}\` is already published or pending review on item \`${itemId}\`.`,
        ]);
        return { action: "skipped", version: options.expectedVersion, status: initialStatus };
    }

    if (!options.zipPath) {
        throw new Error("Missing path to Chrome extension ZIP file.");
    }
    const resolvedZip = path.resolve(options.zipPath);
    if (!fs.existsSync(resolvedZip)) {
        throw new Error(`Extension ZIP not found: ${resolvedZip}`);
    }

    // 2. Upload ZIP
    const zipBytes = fs.readFileSync(resolvedZip);
    log(`Uploading ${path.basename(resolvedZip)} (${zipBytes.length} bytes) to Chrome Web Store API v2...`);
    const uploadResult = await fetchJson(
        `${API_BASE}/upload/v2/${itemName}:upload`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/zip",
            },
            body: zipBytes,
        },
        fetchImpl,
        UPLOAD_TIMEOUT_MS
    );
    log(`Upload response: uploadState=${uploadResult.uploadState}, crxVersion=${uploadResult.crxVersion || "unknown"}`);

    if (uploadResult.uploadState === "IN_PROGRESS") {
        await pollUploadComplete(itemName, token, {
            fetchImpl,
            sleep,
            log,
            pollIntervalMs: options.pollIntervalMs ?? 5000,
            maxAttempts: options.maxAttempts ?? 30,
        });
    } else if (uploadResult.uploadState && uploadResult.uploadState !== "SUCCEEDED") {
        throw new Error(`Upload did not succeed (uploadState=${uploadResult.uploadState})`);
    }

    if (options.uploadOnly) {
        log("Upload-only mode active; skipping :publish submission.");
        writeStepSummary(env, [
            "### Chrome Web Store Draft Uploaded",
            `- **Item ID:** \`${itemId}\``,
            `- **Version:** \`${uploadResult.crxVersion || options.expectedVersion || "unknown"}\``,
            "- **Action:** Uploaded draft only (`--upload-only`).",
        ]);
        return { action: "uploaded", upload: uploadResult };
    }

    // 3. Submit for publish / review
    const publishBody = {
        publishType: options.publishType || "DEFAULT_PUBLISH",
    };
    if (options.deployPercentage !== null && options.deployPercentage !== undefined) {
        publishBody.deployInfos = [{ deployPercentage: options.deployPercentage }];
    }

    log(`Submitting item for publish (publishType=${publishBody.publishType})...`);
    const publishResult = await fetchJson(
        `${API_BASE}/v2/${itemName}:publish`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(publishBody),
        },
        fetchImpl
    );

    log(`Publish response: state=${publishResult.state || "UNKNOWN"}`);
    if (publishResult.state && !SUCCESS_PUBLISH_STATES.has(publishResult.state)) {
        throw new Error(`Unexpected publish state "${publishResult.state}"`);
    }

    writeStepSummary(env, [
        "### Chrome Web Store Submission Complete",
        `- **Item ID:** \`${itemId}\``,
        `- **Version:** \`${uploadResult.crxVersion || options.expectedVersion || "unknown"}\``,
        `- **Publish Type:** \`${publishBody.publishType}\``,
        `- **State:** \`${publishResult.state || "SUBMITTED"}\``,
    ]);

    return { action: "published", upload: uploadResult, publish: publishResult };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    try {
        const opts = parseCliArgs(process.argv.slice(2));
        await publishToChromeWebStore(opts);
    } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
    }
}
