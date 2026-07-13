import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const SMARTRECRUITERS_TIER = 1;

export const smartrecruitersAdapter: SourceAdapter = {
  source: "smartrecruiters",
  tier: SMARTRECRUITERS_TIER,
  async fetchAll() {
    const boards = (process.env.SMARTRECRUITERS_BOARDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const listings: RawListing[] = [];
    for (const slug of boards) {
      listings.push(...(await fetchSmartRecruitersBoard(slug)));
    }
    return listings;
  },
};

export async function fetchSmartRecruitersBoard(slug: string): Promise<RawListing[]> {
  const url = `https://api.smartrecruiters.com/v1/companies/${slug}/postings`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`smartrecruiters ${slug}: ${res.status}`);
  const data = (await res.json()) as { content?: SmartRecruitersPosting[] };
  const listings: RawListing[] = [];

  for (const posting of data.content ?? []) {
    const detail = await fetchSmartRecruitersPosting(slug, posting.id);
    const title = detail.name ?? posting.name;
    const location = formatLocation(detail.location ?? posting.location);
    const jobUrl = detail.postingUrl ?? detail.applyUrl ?? posting.postingUrl ?? `https://jobs.smartrecruiters.com/${slug}/${posting.id}`;
    const jdText = smartRecruitersDescription(detail);

    listings.push({
      source: "smartrecruiters",
      extId: posting.id,
      title,
      company: slug,
      url: jobUrl,
      location,
      jdText,
      fingerprint: fingerprintListing(slug, title, location),
      canonicalUrl: canonicalizeUrl(jobUrl) ?? jobUrl,
      tier: SMARTRECRUITERS_TIER,
    });
  }

  return listings;
}

async function fetchSmartRecruitersPosting(slug: string, postingId: string): Promise<SmartRecruitersPostingDetail> {
  const url = `https://api.smartrecruiters.com/v1/companies/${slug}/postings/${postingId}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`smartrecruiters ${slug}/${postingId}: ${res.status}`);
  return (await res.json()) as SmartRecruitersPostingDetail;
}

function smartRecruitersDescription(posting: SmartRecruitersPostingDetail): string {
  const sections = posting.jobAd?.sections;
  if (!sections) return "";

  return [
    sections.companyDescription,
    sections.jobDescription,
    sections.qualifications,
    sections.additionalInformation,
  ]
    .map((section) => htmlToText([section?.title, section?.text].filter(Boolean).join("\n")))
    .filter(Boolean)
    .join("\n\n");
}

function formatLocation(location?: SmartRecruitersLocation | null): string | undefined {
  if (!location) return undefined;
  const parts = [location.city, location.region, location.country].map((s) => s?.trim()).filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : undefined;
}

interface SmartRecruitersPosting {
  id: string;
  name: string;
  postingUrl?: string;
  location?: SmartRecruitersLocation | null;
}

interface SmartRecruitersPostingDetail extends SmartRecruitersPosting {
  applyUrl?: string;
  jobAd?: {
    sections?: {
      companyDescription?: SmartRecruitersSection;
      jobDescription?: SmartRecruitersSection;
      qualifications?: SmartRecruitersSection;
      additionalInformation?: SmartRecruitersSection;
    };
  };
}

interface SmartRecruitersSection {
  title?: string;
  text?: string;
}

interface SmartRecruitersLocation {
  city?: string;
  country?: string;
  region?: string;
}
