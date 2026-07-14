import { fetchWithBackoff } from "../../lib/http-backoff";
import type { RawListing, SourceAdapter } from "./index";
import { resolveCanonicalUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const JOBICY_TIER = 3;
const DISABLED_TAG = "disabled";

export const jobicyAdapter: SourceAdapter = {
  source: "jobicy",
  tier: JOBICY_TIER,
  async fetchAll() {
    const industry = process.env.JOBICY_TAG?.trim();
    if (industry?.toLowerCase() === DISABLED_TAG) {
      console.log("[jobicy]: skipped — disabled via JOBICY_TAG");
      return [];
    }
    return fetchJobicy(industry);
  },
};

// Jobicy's API filters by `industry` slug (e.g. "data-science", "devops"); no
// filter returns the full feed. Bad-slug 404s are logged and swallowed so one
// misconfigured tag doesn't sink the whole pull.
export async function fetchJobicy(industry?: string): Promise<RawListing[]> {
  const url = new URL("https://jobicy.com/api/v2/remote-jobs");
  if (industry) url.searchParams.set("industry", industry);
  url.searchParams.set("count", "50");

  const res = await fetchWithBackoff(url);
  if (!res.ok) {
    console.warn(`[jobicy]: ${res.status} for industry="${industry ?? "(all)"}" — skipping`);
    return [];
  }

  const data = (await res.json()) as JobicyResponse;
  const listings = await Promise.all((data.jobs ?? []).map(toRawListing));
  return listings.filter((listing): listing is RawListing => Boolean(listing));
}

async function toRawListing(job: JobicyJob): Promise<RawListing | null> {
  const extId = job.id ?? job.jobSlug ?? job.url;
  const title = job.jobTitle?.trim();
  const company = job.companyName?.trim() || "Unknown";
  const url = job.url?.trim();
  const location = emptyToUndefined(job.jobGeo);

  if (!extId || !title || !url) return null;

  return {
    source: "jobicy",
    extId: String(extId),
    title,
    company,
    url,
    location,
    jdText: htmlToText(job.jobDescription ?? job.jobExcerpt),
    fingerprint: fingerprintListing(company, title, location),
    canonicalUrl: await resolveCanonicalUrl(url),
    tier: JOBICY_TIER,
  };
}

function emptyToUndefined(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

interface JobicyResponse {
  jobs?: JobicyJob[];
}

interface JobicyJob {
  companyName?: string;
  id?: string | number;
  jobDescription?: string;
  jobExcerpt?: string;
  jobGeo?: string | null;
  jobSlug?: string;
  jobTitle?: string;
  url?: string;
}
