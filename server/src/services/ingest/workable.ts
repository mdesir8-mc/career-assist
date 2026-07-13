import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const WORKABLE_TIER = 1;

export const workableAdapter: SourceAdapter = {
  source: "workable",
  tier: WORKABLE_TIER,
  async fetchAll() {
    const boards = (process.env.WORKABLE_BOARDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const listings: RawListing[] = [];
    for (const slug of boards) {
      listings.push(...(await fetchWorkableBoard(slug)));
    }
    return listings;
  },
};

export async function fetchWorkableBoard(slug: string): Promise<RawListing[]> {
  const url = `https://apply.workable.com/api/v3/accounts/${slug}/jobs?state=published`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`workable ${slug}: ${res.status}`);
  const data = (await res.json()) as { results?: WorkableJob[] };
  return (data.results ?? []).map((j) => {
    const location = formatLocation(j.location);
    const jobUrl = j.application_url ?? j.url ?? `https://apply.workable.com/${slug}/j/${j.shortcode ?? j.id}/`;
    return {
      source: "workable",
      extId: String(j.id),
      title: j.title,
      company: slug,
      url: jobUrl,
      location,
      jdText: htmlToText(j.description),
      fingerprint: fingerprintListing(slug, j.title, location),
      canonicalUrl: canonicalizeUrl(jobUrl) ?? jobUrl,
      tier: WORKABLE_TIER,
    };
  });
}

function formatLocation(location?: WorkableLocation | null): string | undefined {
  if (!location) return undefined;
  const parts = [location.city, location.region, location.country].map((s) => s?.trim()).filter(Boolean);
  if (parts.length > 0) return parts.join(", ");
  return location.telecommuting ? "Remote" : undefined;
}

interface WorkableJob {
  id: string | number;
  title: string;
  description?: string;
  application_url?: string;
  url?: string;
  shortcode?: string;
  location?: WorkableLocation | null;
}

interface WorkableLocation {
  city?: string;
  country?: string;
  region?: string;
  telecommuting?: boolean;
}
