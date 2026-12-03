import { ApiError } from "../../utils/ApiError.js";

const PHISHTANK_API_URL = "https://checkurl.phishtank.com/checkurl/";
const DEFAULT_USER_AGENT = "phishtank/cybersense";

function parseFlag(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  if (typeof value === "string") {
    const normalized = value.toLowerCase();
    if (["y", "true", "1"].includes(normalized)) return true;
    if (["n", "false", "0"].includes(normalized)) return false;
  }
  return null;
}

function getDetailUrl(value, phishId) {
  if (typeof value === "string") {
    try {
      const parsed = new URL(value);
      if (
        parsed.protocol === "https:" &&
        ["phishtank.com", "www.phishtank.com"].includes(parsed.hostname)
      ) {
        return parsed.href;
      }
    } catch {
      // Fall back to the known PhishTank detail URL format below.
    }
  }

  if (phishId && /^[a-zA-Z0-9_-]+$/.test(phishId)) {
    return `https://www.phishtank.com/phish_detail.php?phish_id=${encodeURIComponent(phishId)}`;
  }
  return null;
}

export async function checkPhishTank(normalizedUrl) {
  const endpoint = process.env.PHISHTANK_API_URL?.trim() || PHISHTANK_API_URL;
  let parsedEndpoint;
  try {
    parsedEndpoint = new URL(endpoint);
  } catch {
    throw new ApiError(500, "PHISHTANK_API_URL must be a valid HTTPS URL.");
  }
  if (
    parsedEndpoint.protocol !== "https:" ||
    parsedEndpoint.hostname !== "checkurl.phishtank.com" ||
    parsedEndpoint.username ||
    parsedEndpoint.password
  ) {
    throw new ApiError(
      500,
      "PHISHTANK_API_URL must use the official HTTPS PhishTank endpoint.",
    );
  }

  const body = new URLSearchParams({ url: normalizedUrl, format: "json" });
  const apiKey = process.env.PHISHTANK_API_KEY?.trim();
  if (apiKey) body.set("app_key", apiKey);

  let response;
  try {
    // response = await fetch(parsedEndpoint, {
    //   method: 'POST',
    //   headers: {
    //     'Content-Type': 'application/x-www-form-urlencoded',
    //     'User-Agent': 'CyberSense/1.0 (URL Security Checker)'
    //   },
    //   body,
    //   signal: AbortSignal.timeout(10000)
    // })
    const userAgent =
      process.env.PHISHTANK_USER_AGENT?.trim() || DEFAULT_USER_AGENT;

    response = await fetch(parsedEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": userAgent,
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw new ApiError(
        504,
        "PhishTank request timed out. Please try again later.",
      );
    }
    throw new ApiError(
      502,
      "Could not connect to PhishTank. Please try again later.",
    );
  }

  if (response.status === 509) {
    throw new ApiError(
      503,
      "PhishTank rate limit reached. Please try again later.",
    );
  }
  if (response.status === 401 || response.status === 403) {
    throw new ApiError(
      502,
      apiKey
        ? "PhishTank rejected the API credentials. Check PHISHTANK_API_KEY."
        : `PhishTank blocked the request (HTTP ${response.status}). Check the User-Agent or network.`,
    );
  }
  if (!response.ok) {
    throw new ApiError(502, `PhishTank returned HTTP ${response.status}.`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(502, "PhishTank returned an invalid JSON response.");
  }

  const providerMessage =
    typeof payload?.meta?.message === "string" ? payload.meta.message : "";
  if (/app.?key|api.?key|credential|auth/i.test(providerMessage)) {
    throw new ApiError(
      502,
      "PhishTank rejected the API credentials. Check PHISHTANK_API_KEY.",
    );
  }
  if (
    typeof payload?.meta?.status === "string" &&
    payload.meta.status.toLowerCase() !== "success"
  ) {
    throw new ApiError(502, "PhishTank reported a provider error.");
  }

  const providerResult = payload?.results;
  if (
    !providerResult ||
    typeof providerResult !== "object" ||
    Array.isArray(providerResult)
  ) {
    throw new ApiError(502, "PhishTank returned an invalid response.");
  }

  const inDatabase = parseFlag(providerResult.in_database);
  if (inDatabase === null) {
    throw new ApiError(502, "PhishTank returned an invalid response.");
  }

  const verified = inDatabase ? parseFlag(providerResult.verified) : null;
  const valid = inDatabase ? parseFlag(providerResult.valid) : null;
  const phishId =
    providerResult.phish_id == null ? null : String(providerResult.phish_id);
  const detailUrl = inDatabase
    ? getDetailUrl(providerResult.phish_detail_page, phishId)
    : null;
  // const providerStatus = !inDatabase
  //   ? "NOT_LISTED"
  //   : verified === true && valid === true
  //     ? "MALICIOUS"
  //     : "SUSPICIOUS";
let providerStatus;

if (!inDatabase) {
  providerStatus = "NOT_LISTED";
} else if (verified === true && valid === true) {
  providerStatus = "MALICIOUS";
} else if (valid === false) {
  providerStatus = "INCONCLUSIVE";
} else if (verified === false) {
  providerStatus = "PENDING_REVIEW";
} else {
  providerStatus = "INCONCLUSIVE";
}
  const safeRawResponse = {
    url:
      typeof providerResult.url === "string"
        ? providerResult.url
        : normalizedUrl,
    in_database: inDatabase,
    phish_id: phishId,
    phish_detail_page: detailUrl,
    verified: verified === null ? null : verified ? "y" : "n",
    valid: valid === null ? null : valid ? "y" : "n",
  };

  return {
    provider: "PhishTank",
    in_database: inDatabase,
    detected: providerStatus === "MALICIOUS",
    verified,
    valid,
    phish_id: phishId,
    detail_url: detailUrl,
    provider_status: providerStatus,
    threat_type: providerStatus === "MALICIOUS" ? "PHISHING" : null,
    raw_response: safeRawResponse,
  };
}
