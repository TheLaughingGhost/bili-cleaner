#!/usr/bin/env node
/**
 * Local OAuth 2.0 helper to mint a Chrome Web Store API v2 refresh token.
 *
 * Step 1 (get authorization URL):
 *   CWS_CLIENT_ID=... node scripts/cws-auth-helper.mjs
 *
 * Step 2 (exchange code for refresh token):
 *   CWS_CLIENT_ID=... CWS_CLIENT_SECRET=... node scripts/cws-auth-helper.mjs --code="<auth-code>"
 */

const SCOPE = "https://www.googleapis.com/auth/chromewebstore";
const REDIRECT_URI = process.env.CWS_REDIRECT_URI || "https://developers.google.com/oauthplayground";

const clientId = process.env.CWS_CLIENT_ID?.trim();
const clientSecret = process.env.CWS_CLIENT_SECRET?.trim();
const codeArg = process.argv.find((a) => a.startsWith("--code="));
const code = codeArg ? codeArg.slice("--code=".length).trim() : null;

if (!clientId) {
    console.error("Set CWS_CLIENT_ID before running this helper.");
    process.exit(1);
}

if (!code) {
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", REDIRECT_URI);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", SCOPE);
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");

    console.log("1. Open this URL in your browser and authorize with your Chrome Web Store publisher account:\n");
    console.log(url.toString());
    console.log("\n2. Copy the authorization code and run:");
    console.log("   CWS_CLIENT_ID=... CWS_CLIENT_SECRET=... node scripts/cws-auth-helper.mjs --code=\"<CODE>\"");
    process.exit(0);
}

if (!clientSecret) {
    console.error("Set CWS_CLIENT_SECRET alongside --code to exchange for a refresh token.");
    process.exit(1);
}

const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: REDIRECT_URI,
    }),
});

const data = await resp.json();
if (!resp.ok || !data.refresh_token) {
    console.error(`Token exchange failed (${resp.status}):`, JSON.stringify(data, null, 2));
    process.exit(1);
}

console.log("Success! Save the following value as GitHub Actions secret CWS_REFRESH_TOKEN:\n");
console.log(data.refresh_token);
