import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";

const LEVER_TIER = 1;

export const leverAdapter: SourceAdapter = {
  source: "lever",
  tier: LEVER_TIER,
  async fetchAll() {
    const boards = (process.env.LEVER_BOARDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const listings: RawListing[] = [];
    for (const slug of boards) {
      listings.push(...(await fetchLeverBoard(slug)));
    }
    return listings;
  },
};

export async function fetchLeverBoard(slug: string): Promise<RawListing[]> {
  const url = `https://api.lever.co/v0/postings/${slug}?mode=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`lever ${slug}: ${res.status}`);
  const data = (await res.json()) as LeverPosting[];
  return data.map((j) => {
    const location = j.categories?.location;
    return {
      source: "lever",
      extId: j.id,
      title: j.text,
      company: slug,
      url: j.hostedUrl,
      location,
      jdText: j.descriptionPlain ?? "",
      fingerprint: fingerprintListing(slug, j.text, location),
      canonicalUrl: canonicalizeUrl(j.hostedUrl) ?? j.hostedUrl,
      tier: LEVER_TIER,
    };
  });
}

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  descriptionPlain?: string;
  categories?: {
    location?: string;
  };
}
