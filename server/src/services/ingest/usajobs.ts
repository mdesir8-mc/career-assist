import { fetchWithBackoff } from "../../lib/http-backoff";
import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const USAJOBS_TIER = 2;
const DEFAULT_QUERY = "data analyst";
const DEFAULT_LOCATION = "Washington, DC";
const RESULTS_PER_PAGE = 250;

export const usajobsAdapter: SourceAdapter = {
  source: "usajobs",
  tier: USAJOBS_TIER,
  async fetchAll() {
    const missing = requiredMissing({
      USAJOBS_API_KEY: process.env.USAJOBS_API_KEY,
      USAJOBS_UA: process.env.USAJOBS_UA,
    });
    if (missing.length > 0) {
      console.log(`[usajobs]: skipped — missing ${missing.join(", ")}`);
      return [];
    }

    return fetchUSAJobs(
      process.env.USAJOBS_QUERY?.trim() || DEFAULT_QUERY,
      process.env.USAJOBS_LOCATION?.trim() || DEFAULT_LOCATION,
      process.env.USAJOBS_API_KEY!,
      process.env.USAJOBS_UA!,
    );
  },
};

export async function fetchUSAJobs(query: string, location: string, apiKey: string, userAgent: string): Promise<RawListing[]> {
  const listings: RawListing[] = [];

  for (let page = 1; ; page++) {
    const url = new URL("https://data.usajobs.gov/api/search");
    url.searchParams.set("Keyword", query);
    url.searchParams.set("LocationName", location);
    url.searchParams.set("ResultsPerPage", String(RESULTS_PER_PAGE));
    url.searchParams.set("Page", String(page));

    const res = await fetchWithBackoff(url, {
      headers: {
        "authorization-key": apiKey,
        host: "data.usajobs.gov",
        "user-agent": userAgent,
      },
    });
    if (!res.ok) throw new Error(`usajobs ${query}: ${res.status}`);

    const data = (await res.json()) as USAJobsResponse;
    const items = data.SearchResult?.SearchResultItems ?? [];
    if (items.length === 0) break;

    listings.push(...items.map(toRawListing));
    if (items.length < RESULTS_PER_PAGE) break;
  }

  return listings;
}

function toRawListing(item: USAJobsItem): RawListing {
  const job = item.MatchedObjectDescriptor;
  const title = job.PositionTitle;
  const company = job.OrganizationName;
  const location = formatLocation(job.PositionLocation);
  const jdText = usajobsDescription(job.UserArea?.Details);
  const url = job.PositionURI;

  return {
    source: "usajobs",
    extId: String(item.MatchedObjectId),
    title,
    company,
    url,
    location,
    jdText,
    fingerprint: fingerprintListing(company, title, location),
    canonicalUrl: canonicalizeUrl(url),
    tier: USAJOBS_TIER,
  };
}

function usajobsDescription(details?: USAJobsDetails): string {
  if (!details) return "";
  return [
    details.JobSummary,
    details.MajorDuties?.join("\n"),
    details.Qualifications,
    details.Evaluations,
    details.Education,
  ]
    .map(htmlToText)
    .filter(Boolean)
    .join("\n\n");
}

function formatLocation(locations?: USAJobsLocation[]): string | undefined {
  const values = (locations ?? []).map((location) => location.LocationName?.trim()).filter(Boolean);
  return values.length > 0 ? values.join("; ") : undefined;
}

function requiredMissing(vars: Record<string, string | undefined>): string[] {
  return Object.entries(vars).filter(([, value]) => !value?.trim()).map(([name]) => name);
}

interface USAJobsResponse {
  SearchResult?: {
    SearchResultItems?: USAJobsItem[];
  };
}

interface USAJobsItem {
  MatchedObjectId: string;
  MatchedObjectDescriptor: {
    OrganizationName: string;
    PositionLocation?: USAJobsLocation[];
    PositionTitle: string;
    PositionURI: string;
    UserArea?: {
      Details?: USAJobsDetails;
    };
  };
}

interface USAJobsDetails {
  Education?: string;
  Evaluations?: string;
  JobSummary?: string;
  MajorDuties?: string[];
  Qualifications?: string;
}

interface USAJobsLocation {
  LocationName?: string;
}
