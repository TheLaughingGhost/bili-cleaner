import Config from "../../config";
import { callAPI } from "../background-request-proxy";
import { OTA_MAX_BYTES, parseOtaConfig } from "../../config/otaConfig";
import type { ValidatedOtaConfig } from "../../config/otaConfig";
import type { RulesConfig } from "../../config/sponsorRegexConfig";
import type { SponsorRegexCheckResult } from "../../config/sponsorRegexOTA";
import type { DynamicSponsorRegexRule } from "../../utils/sponsorRegex";
import * as shippedSponsorRegexFile from "../../../ota/sponsorRegex.json";
import { getOfficialServers } from "../../config/serverPreferences";
import { normalizeOfficialServers } from "../../config/officialServers";

const CHECK_INTERVAL = 24 * 60 * 60 * 1000;
const RETRY_INTERVAL = 6 * 60 * 60 * 1000;
const MANUAL_INTERVAL = 5 * 60 * 1000;
let inFlight: Promise<SponsorRegexCheckResult> | null = null;

async function fetchAndApplyOtaConfig(): Promise<SponsorRegexCheckResult> {
    try {
        const response = await callAPI("GET", "/api/ota", {}, false, {}, {
            httpsOnly: true,
            retry: true,
            maxResponseBytes: OTA_MAX_BYTES,
            recordFailure: false,
            switchOnRetrySuccess: false,
            validateResponse: (response) => {
                if (!response.ok) return false;
                try {
                    parseOtaConfig(response.responseText);
                    return true;
                } catch {
                    return false;
                }
            },
        });
        if (!response.ok) return { status: "failed" };

        // ok  true  OTA ; , .
        const config = JSON.parse(response.responseText) as ValidatedOtaConfig;
        const sponsorRegex = config.configs.sponsorRegex;
        const rulesResult = sponsorRegex ? applyRulesConfig(sponsorRegex.data) : { status: "up-to-date" };
        const servers = config.configs.servers;
        let serversUpdated = false;
        if (servers && servers.data.version > getOfficialServers().version) {
            Config.local.officialServers = normalizeOfficialServers(servers.data);
            serversUpdated = true;
        }
        return { status: serversUpdated || rulesResult.status === "updated" ? "updated" : "up-to-date" };
    } catch (error) {
        console.warn("[BSB] OTA config check failed", error);
        return { status: "failed" };
    }
}

export async function checkSponsorRegexConfigUpdate(force = false): Promise<SponsorRegexCheckResult> {
    await Config.ready;
    if (inFlight) return inFlight;
    const interval = Config.local.lastSponsorRegexConfigCheckFailed ? RETRY_INTERVAL : CHECK_INTERVAL;
    const minimumInterval = force ? MANUAL_INTERVAL : interval;
    if (Date.now() - Config.local.lastSponsorRegexConfigCheck < minimumInterval) {
        return { status: Config.local.lastSponsorRegexConfigCheckFailed ? "failed" : "up-to-date" };
    }
    Config.local.lastSponsorRegexConfigCheck = Date.now();
    Config.local.lastSponsorRegexConfigCheckFailed = true;

    inFlight = fetchAndApplyOtaConfig();
    try {
        const result = await inFlight;
        Config.local.lastSponsorRegexConfigCheckFailed = result.status === "failed";
        return result;
    } finally {
        inFlight = null;
    }
}

/**
 * ,  id .
 * ; .
 */
export function applyRulesConfig(remote: RulesConfig): SponsorRegexCheckResult {
    const current: DynamicSponsorRegexRule[] = Config.local.sponsorRegexRemoteConfig?.rules ?? shippedSponsorRegexFile.data.rules;
    const byId = new Map(current.map((rule) => [rule.id, rule]));

    let updated = false;
    const rules = remote.rules.map((rule) => {
        const local = byId.get(rule.id);
        if (local && (local.version ?? 0) >= rule.version) return { ...local };

        updated = true;
        return { ...rule };
    });

    if (!updated) return { status: "up-to-date" };

    Config.local.sponsorRegexRemoteConfig = { rules };

    return { status: "updated" };
}
