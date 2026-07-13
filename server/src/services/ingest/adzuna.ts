import { fetchWithBackoff } from "../../lib/http-backoff";
import type { RawListing, SourceAdapter } from "./index";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";
import { resolveCanonicalUrl } from "./lib/canonicalize-url";

const ADZUNA_TIER = 3;
const DEFAULT_QUERY = "data analyst";
const DEFAULT_LOCATION = "Washington, DC";
const RESULTS_PER_PAGE = 50;
const DAILY_CALL_LIMIT = 250;

export const adzunaAdapter: SourceAdapter = {
  source: "adzuna",
  tier: ADZUNA_TIER,
  async fetchAll() {
    const missing = requiredMissing({
      ADZUNA_APP_ID: process.env.ADZUNA_APP_ID,
      ADZUNA_APP_KEY: process.env.ADZUNA_APP_KEY,
    });
    if (missing.length > 0) {
      console.log(`[adzuna]: skipped — missing ${missing.join(", ")}`);
      return [];
    }

    return fetchAdzuna(
      process.env.ADZUNA_QUERY?.trim() || DEFAULT_QUERY,
      process.env.ADZUNA_LOCATION?.trim() || DEFAULT_LOCATION,
      process.env.ADZUNA_APP_ID!,
      process.env.ADZUNA_APP_KEY!,
    );
  },
};

export async function fetchAdzuna(query: string, location: string, appId: string, appKey: string): Promise<RawListing[]> {
  const listings: RawListing[] = [];
  let callsThisRun = 0;

  for (let page = 1; ; page++) {
    // TODO: Persist Adzuna usage across runs if hard daily enforcement is needed.
    if (callsThisRun >= DAILY_CALL_LIMIT) {
      console.log("[adzuna]: skipped — daily call limit reached for this run");
      break;
    }

    const url = new URL(`https://api.adzuna.com/v1/api/jobs/us/search/${page}`);
    url.searchParams.set("app_id", appId);
    url.searchParams.set("app_key", appKey);
    url.searchParams.set("what", query);
    url.searchParams.set("where", location);
    url.searchParams.set("results_per_page", String(RESULTS_PER_PAGE));

    callsThisRun++;
    const res = await fetchWithBackoff(url);
    if (!res.ok) throw new Error(`adzuna ${query}: ${res.status}`);

    const data = (await res.json()) as AdzunaResponse;
    if (!data.results || data.results.length === 0) break;

    for (const result of data.results) {
      listings.push(await toRawListing(result));
    }

    if (page * RESULTS_PER_PAGE >= data.count) break;
  }

  return listings;
}

async function toRawListing(job: AdzunaJob): Promise<RawListing> {
  const company = job.company?.display_name ?? "Unknown";
  const location = job.location?.display_name;
  const url = job.redirect_url;

  return {
    source: "adzuna",
    extId: String(job.id),
    title: job.title,
    company,
    url,
    location,
    jdText: htmlToText(job.description),
    fingerprint: fingerprintListing(company, job.title, location),
    canonicalUrl: await resolveCanonicalUrl(url),
    tier: ADZUNA_TIER,
  };
}

function requiredMissing(vars: Record<string, string | undefined>): string[] {
  return Object.entries(vars).filter(([, value]) => !value?.trim()).map(([name]) => name);
}

interface AdzunaResponse {
  count: number;
  results?: AdzunaJob[];
}

interface AdzunaJob {
  company?: {
    display_name?: string;
  };
  description?: string;
  id: string | number;
  location?: {
    display_name?: string;
  };
  redirect_url: string;
  title: string;
}
