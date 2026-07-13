import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const RECRUITEE_TIER = 1;

export const recruiteeAdapter: SourceAdapter = {
  source: "recruitee",
  tier: RECRUITEE_TIER,
  async fetchAll() {
    const boards = (process.env.RECRUITEE_BOARDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const listings: RawListing[] = [];
    for (const slug of boards) {
      listings.push(...(await fetchRecruiteeBoard(slug)));
    }
    return listings;
  },
};

export async function fetchRecruiteeBoard(slug: string): Promise<RawListing[]> {
  const url = `https://${slug}.recruitee.com/api/offers/`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`recruitee ${slug}: ${res.status}`);
  const data = (await res.json()) as { offers?: RecruiteeOffer[] };

  return (data.offers ?? []).map((offer) => {
    const location = formatLocation(offer.location);
    const jdText = [offer.description, offer.requirements].map(htmlToText).filter(Boolean).join("\n\n");
    return {
      source: "recruitee",
      extId: String(offer.id),
      title: offer.title,
      company: slug,
      url: offer.careers_url,
      location,
      jdText,
      fingerprint: fingerprintListing(slug, offer.title, location),
      canonicalUrl: canonicalizeUrl(offer.careers_url) ?? offer.careers_url,
      tier: RECRUITEE_TIER,
    };
  });
}

function formatLocation(location?: RecruiteeLocation | string | null): string | undefined {
  if (!location) return undefined;
  if (typeof location === "string") return location;

  const parts = [location.city, location.state, location.country].map((s) => s?.trim()).filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : location.name;
}

interface RecruiteeOffer {
  id: string | number;
  title: string;
  description?: string;
  requirements?: string;
  careers_url: string;
  location?: RecruiteeLocation | string | null;
}

interface RecruiteeLocation {
  city?: string;
  country?: string;
  name?: string;
  state?: string;
}
