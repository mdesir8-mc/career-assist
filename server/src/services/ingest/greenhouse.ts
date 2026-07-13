import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const GREENHOUSE_TIER = 1;

export const greenhouseAdapter: SourceAdapter = {
  source: "greenhouse",
  tier: GREENHOUSE_TIER,
  async fetchAll() {
    const boards = (process.env.GREENHOUSE_BOARDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const listings: RawListing[] = [];
    for (const slug of boards) {
      listings.push(...(await fetchGreenhouseBoard(slug)));
    }
    return listings;
  },
};

export async function fetchGreenhouseBoard(slug: string): Promise<RawListing[]> {
  const url = `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`greenhouse ${slug}: ${res.status}`);
  const data = (await res.json()) as { jobs?: GreenhouseJob[] };
  return (data.jobs ?? []).map((j) => {
    const location = j.location?.name;
    return {
      source: "greenhouse",
      extId: String(j.id),
      title: j.title,
      company: slug,
      url: j.absolute_url,
      location,
      jdText: htmlToText(j.content),
      fingerprint: fingerprintListing(slug, j.title, location),
      canonicalUrl: canonicalizeUrl(j.absolute_url) ?? j.absolute_url,
      tier: GREENHOUSE_TIER,
    };
  });
}

interface GreenhouseJob {
  id: number | string;
  title: string;
  absolute_url: string;
  content?: string;
  location?: {
    name?: string;
  } | null;
}
