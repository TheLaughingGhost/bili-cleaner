import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseCliArgs, publishToChromeWebStore } from "./publish-cws-v2.mjs";

const MOCK_ENV = {
    CWS_PUBLISHER_ID: "pub-123456789",
    CWS_ITEM_ID: "abcdefghijklmnopabcdefghijklmnop",
    CWS_CLIENT_ID: "client-id",
    CWS_CLIENT_SECRET: "client-secret",
    CWS_REFRESH_TOKEN: "refresh-token",
};

function jsonRes(body, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

test("parseCliArgs validates flags and defaults", () => {
    const parsed = parseCliArgs([
        "builds/bili-cleaner-chrome.zip",
        "--publish-type=STAGED_PUBLISH",
        "--deploy-percentage=25",
        "--expected-version=1.0.0",
    ]);
    assert.equal(parsed.zipPath, "builds/bili-cleaner-chrome.zip");
    assert.equal(parsed.publishType, "STAGED_PUBLISH");
    assert.equal(parsed.deployPercentage, 25);
    assert.equal(parsed.expectedVersion, "1.0.0");
    assert.equal(parsed.uploadOnly, false);

    assert.throws(() => parseCliArgs(["--publish-type=INVALID"]));
    assert.throws(() => parseCliArgs(["--deploy-percentage=0"]));
    assert.throws(() => parseCliArgs(["--deploy-percentage=101"]));
});

test("publishToChromeWebStore --check verifies OAuth refresh and fetchStatus", async () => {
    const calls = [];
    const mockFetch = async (url, init) => {
        calls.push({ url, method: init?.method || "GET" });
        if (url.includes("oauth2.googleapis.com/token")) {
            return jsonRes({ access_token: "fresh-token-123" });
        }
        if (url.endsWith(":fetchStatus")) {
            assert.equal(init.headers.Authorization, "Bearer fresh-token-123");
            return jsonRes({
                itemId: MOCK_ENV.CWS_ITEM_ID,
                publishedItemRevisionStatus: {
                    state: "PUBLISHED",
                    distributionChannels: [{ crxVersion: "1.0.0", deployPercentage: 100 }],
                },
            });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    const result = await publishToChromeWebStore(
        { checkOnly: true },
        { env: MOCK_ENV, fetchImpl: mockFetch, log: () => {} }
    );
    assert.equal(result.action, "check");
    assert.equal(calls.length, 2);
});

test("publishToChromeWebStore polls async IN_PROGRESS upload then publishes with deployInfos", async () => {
    const tmpZip = path.join(os.tmpdir(), `bili-cleaner-cws-test-${Date.now()}.zip`);
    fs.writeFileSync(tmpZip, Buffer.from("PK\x03\x04mockzip"));

    let statusCall = 0;
    let publishPayload = null;
    const mockFetch = async (url, init) => {
        if (url.endsWith(":fetchStatus")) {
            statusCall++;
            if (statusCall === 1) {
                return jsonRes({
                    publishedItemRevisionStatus: {
                        state: "PUBLISHED",
                        distributionChannels: [{ crxVersion: "1.0.0" }],
                    },
                });
            }
            return jsonRes({
                lastAsyncUploadState: statusCall === 2 ? "IN_PROGRESS" : "SUCCEEDED",
            });
        }
        if (url.endsWith(":upload")) {
            assert.equal(init.headers["Content-Type"], "application/zip");
            return jsonRes({ uploadState: "IN_PROGRESS", crxVersion: "1.0.1" });
        }
        if (url.endsWith(":publish")) {
            publishPayload = JSON.parse(init.body);
            return jsonRes({ state: "PENDING_REVIEW" });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    try {
        const res = await publishToChromeWebStore(
            {
                checkOnly: false,
                uploadOnly: false,
                zipPath: tmpZip,
                publishType: "STAGED_PUBLISH",
                deployPercentage: 50,
                expectedVersion: "1.0.1",
                pollIntervalMs: 1,
            },
            {
                env: { ...MOCK_ENV, CWS_ACCESS_TOKEN: "direct-token" },
                fetchImpl: mockFetch,
                sleep: async () => {},
                log: () => {},
            }
        );

        assert.equal(res.action, "published");
        assert.equal(statusCall, 3);
        assert.deepEqual(publishPayload, {
            publishType: "STAGED_PUBLISH",
            deployInfos: [{ deployPercentage: 50 }],
        });
    } finally {
        fs.rmSync(tmpZip, { force: true });
    }
});

test("publishToChromeWebStore skips idempotently when expectedVersion is already pending review", async () => {
    const mockFetch = async (url) => {
        if (url.endsWith(":fetchStatus")) {
            return jsonRes({
                submittedItemRevisionStatus: {
                    state: "PENDING_REVIEW",
                    distributionChannels: [{ crxVersion: "1.0.1" }],
                },
            });
        }
        throw new Error(`Should not upload/publish when already pending: ${url}`);
    };

    const res = await publishToChromeWebStore(
        { checkOnly: false, uploadOnly: false, expectedVersion: "1.0.1", zipPath: "unused.zip" },
        { env: { ...MOCK_ENV, CWS_ACCESS_TOKEN: "direct-token" }, fetchImpl: mockFetch, log: () => {} }
    );
    assert.equal(res.action, "skipped");
});

test("publishToChromeWebStore accepts CHROME_* fallback env vars and sanitizes OAuth failures", async () => {
    const chromeAliasEnv = {
        CHROME_PUBLISHER_ID: "pub-9999",
        CHROME_ITEM_ID: "abcdefghijklmnopabcdefghijklmnop",
        CHROME_CLIENT_ID: "cid",
        CHROME_CLIENT_SECRET: "super-secret-value-never-log",
        CHROME_REFRESH_TOKEN: "bad-refresh-token",
    };
    const mockFetch = async () =>
        jsonRes({ error: "invalid_grant", error_description: "super-secret-value-never-log" }, 400);

    await assert.rejects(
        () => publishToChromeWebStore({ checkOnly: true }, { env: chromeAliasEnv, fetchImpl: mockFetch, log: () => {} }),
        (err) => {
            assert.match(err.message, /invalid_grant/);
            assert.match(err.message, /CWS_REFRESH_TOKEN/);
            assert.equal(err.message.includes("super-secret-value-never-log"), false);
            return true;
        }
    );
});

