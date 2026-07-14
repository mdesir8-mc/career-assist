import { fetchWithBackoff } from "../../lib/http-backoff";
import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const REMOTEOK_TIER = 3;
const DEFAULT_TAG = "data";
const DISABLED_TAG = "disabled";
const USER_AGENT = "career-assist/0.1";

export const remoteokAdapter: SourceAdapter = {
  source: "remoteok",
  tier: REMOTEOK_TIER,
  async fetchAll() {
    const configuredTag = process.env.REMOTEOK_TAG?.trim();
    if (configuredTag?.toLowerCase() === DISABLED_TAG) {
      console.log("[remoteok]: skipped — disabled via REMOTEOK_TAG");
      return [];
    }

    return fetchRemoteOK(configuredTag || DEFAULT_TAG);
  },
};

export async function fetchRemoteOK(tag: string): Promise<RawListing[]> {
  const url = new URL("https://remoteok.com/api");
  url.searchParams.set("tags", tag);

  const res = await fetchWithBackoff(url, {
    headers: {
      accept: "application/json",
      "user-agent": USER_AGENT,
    },
  });
  if (!res.ok) throw new Error(`remoteok ${tag}: ${res.status}`);

  const data = (await res.json()) as RemoteOKResponse;
  if (!Array.isArray(data)) throw new Error("remoteok: unexpected response");

  return data.slice(1).map(toRawListing).filter((listing): listing is RawListing => Boolean(listing));
}

function toRawListing(job: RemoteOKJob): RawListing | null {
  const extId = job.id ?? job.slug ?? job.url;
  const title = job.position?.trim();
  const company = job.company?.trim() || "Unknown";
  const url = (job.apply_url ?? job.url)?.trim();
  const location = emptyToUndefined(job.location);

  if (!extId || !title || !url) return null;

  return {
    source: "remoteok",
    extId: String(extId),
    title,
    company,
    url,
    location,
    jdText: htmlToText(job.description),
    fingerprint: fingerprintListing(company, title, location),
    canonicalUrl: canonicalizeUrl(url),
    tier: REMOTEOK_TIER,
  };
}

function emptyToUndefined(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

type RemoteOKResponse = Array<RemoteOKMetadata | RemoteOKJob>;

interface RemoteOKMetadata {
  legal?: string;
  slug?: never;
}

interface RemoteOKJob {
  apply_url?: string;
  company?: string;
  description?: string;
  id?: string | number;
  location?: string | null;
  position?: string;
  slug?: string;
  url?: string;
}
