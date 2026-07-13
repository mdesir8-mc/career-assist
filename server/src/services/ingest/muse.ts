import { fetchWithBackoff } from "../../lib/http-backoff";
import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const MUSE_TIER = 2;
const DEFAULT_CATEGORIES = ["Data Science", "Data and Analytics"];

export const museAdapter: SourceAdapter = {
  source: "muse",
  tier: MUSE_TIER,
  async fetchAll() {
    const missing = requiredMissing({ MUSE_API_KEY: process.env.MUSE_API_KEY });
    if (missing.length > 0) {
      console.log(`[muse]: skipped — missing ${missing.join(", ")}`);
      return [];
    }

    const categories = (process.env.MUSE_CATEGORIES ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    return fetchMuse(categories.length > 0 ? categories : DEFAULT_CATEGORIES, process.env.MUSE_API_KEY!);
  },
};

export async function fetchMuse(categories: string[], apiKey: string): Promise<RawListing[]> {
  const listings: RawListing[] = [];

  for (const category of categories) {
    for (let page = 1; ; page++) {
      const url = new URL("https://www.themuse.com/api/public/jobs");
      url.searchParams.set("api_key", apiKey);
      url.searchParams.set("category", category);
      url.searchParams.set("page", String(page));

      const res = await fetchWithBackoff(url);
      if (!res.ok) throw new Error(`muse ${category}: ${res.status}`);

      const data = (await res.json()) as MuseResponse;
      if (!data.results || data.results.length === 0) break;

      listings.push(...data.results.map(toRawListing));
      if (page >= data.page_count) break;
    }
  }

  return listings;
}

function toRawListing(job: MuseJob): RawListing {
  const company = job.company?.name ?? "Unknown";
  const location = formatLocation(job.locations);
  const url = job.refs?.landing_page ?? `https://www.themuse.com/jobs/${job.id}`;

  return {
    source: "muse",
    extId: String(job.id),
    title: job.name,
    company,
    url,
    location,
    jdText: htmlToText(job.contents),
    fingerprint: fingerprintListing(company, job.name, location),
    canonicalUrl: canonicalizeUrl(url),
    tier: MUSE_TIER,
  };
}

function formatLocation(locations?: MuseLocation[]): string | undefined {
  const values = (locations ?? []).map((location) => location.name?.trim()).filter(Boolean);
  return values.length > 0 ? values.join("; ") : undefined;
}

function requiredMissing(vars: Record<string, string | undefined>): string[] {
  return Object.entries(vars).filter(([, value]) => !value?.trim()).map(([name]) => name);
}

interface MuseResponse {
  page_count: number;
  results?: MuseJob[];
}

interface MuseJob {
  company?: {
    name?: string;
  };
  contents?: string;
  id: string | number;
  locations?: MuseLocation[];
  name: string;
  refs?: {
    landing_page?: string;
  };
}

interface MuseLocation {
  name?: string;
}
