import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const TEAMTAILOR_TIER = 1;

export const teamtailorAdapter: SourceAdapter = {
  source: "teamtailor",
  tier: TEAMTAILOR_TIER,
  async fetchAll() {
    const missing = requiredMissing({
      TEAMTAILOR_TOKEN: process.env.TEAMTAILOR_TOKEN,
      TEAMTAILOR_BOARDS: process.env.TEAMTAILOR_BOARDS,
    });
    if (missing.length > 0) {
      console.log(`[teamtailor]: skipped — missing ${missing.join(", ")}`);
      return [];
    }

    const boards = (process.env.TEAMTAILOR_BOARDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const listings: RawListing[] = [];
    for (const slug of boards) {
      listings.push(...(await fetchTeamtailorBoard(slug, process.env.TEAMTAILOR_TOKEN!)));
    }
    return listings;
  },
};

export async function fetchTeamtailorBoard(slug: string, token: string): Promise<RawListing[]> {
  const url = new URL("https://api.teamtailor.com/v1/jobs");
  url.searchParams.set("filter[company][slug]", slug);

  const listings: RawListing[] = [];
  let nextUrl: string | null = url.toString();

  while (nextUrl) {
    const res = await fetch(nextUrl, {
      headers: {
        Authorization: `Token token=${token}`,
      },
    });
    if (!res.ok) throw new Error(`teamtailor ${slug}: ${res.status}`);

    const data = (await res.json()) as TeamtailorResponse;
    listings.push(...(data.data ?? []).map((job) => toRawListing(slug, job, data.included)));
    nextUrl = data.links?.next ?? null;
  }

  return listings;
}

function toRawListing(slug: string, job: TeamtailorJob, included?: TeamtailorIncluded[]): RawListing {
  const attrs = job.attributes ?? {};
  const title = attrs.title ?? job.id;
  const location = formatLocation(job, included);
  const jobUrl = attrs["careersite-job-url"] ?? attrs["external-application-url"] ?? job.links?.self ?? `https://api.teamtailor.com/v1/jobs/${job.id}`;
  const jdText = [attrs.pitch, attrs.body].map(htmlToText).filter(Boolean).join("\n\n");

  return {
    source: "teamtailor",
    extId: job.id,
    title,
    company: slug,
    url: jobUrl,
    location,
    jdText,
    fingerprint: fingerprintListing(slug, title, location),
    canonicalUrl: canonicalizeUrl(jobUrl) ?? jobUrl,
    tier: TEAMTAILOR_TIER,
  };
}

function formatLocation(job: TeamtailorJob, included?: TeamtailorIncluded[]): string | undefined {
  const attrs = job.attributes ?? {};
  const direct = attrs.location ?? attrs.locations;
  if (typeof direct === "string" && direct.trim()) return direct;
  if (Array.isArray(direct)) return direct.map((location) => location?.trim()).filter(Boolean).join("; ") || undefined;

  const locationIds = (job.relationships?.locations?.data ?? []).map((location) => location.id);
  if (locationIds.length === 0) return undefined;

  const locations = (included ?? [])
    .filter((item) => item.type === "locations" && locationIds.includes(item.id))
    .map((item) => formatIncludedLocation(item.attributes))
    .filter(Boolean);

  return locations.length > 0 ? locations.join("; ") : undefined;
}

function formatIncludedLocation(location?: TeamtailorLocationAttributes): string {
  if (!location) return "";
  return [location.city, location.region, location.country].map((s) => s?.trim()).filter(Boolean).join(", ") || location.name || "";
}

function requiredMissing(vars: Record<string, string | undefined>): string[] {
  return Object.entries(vars).filter(([, value]) => !value?.trim()).map(([name]) => name);
}

interface TeamtailorResponse {
  data?: TeamtailorJob[];
  included?: TeamtailorIncluded[];
  links?: {
    next?: string | null;
  };
}

interface TeamtailorJob {
  attributes?: TeamtailorJobAttributes;
  id: string;
  links?: {
    self?: string;
  };
  relationships?: {
    locations?: {
      data?: TeamtailorRelationshipRef[];
    };
  };
}

interface TeamtailorJobAttributes {
  body?: string;
  "careersite-job-url"?: string;
  "external-application-url"?: string;
  location?: string;
  locations?: string[];
  pitch?: string;
  title?: string;
}

interface TeamtailorIncluded {
  attributes?: TeamtailorLocationAttributes;
  id: string;
  type: string;
}

interface TeamtailorLocationAttributes {
  city?: string;
  country?: string;
  name?: string;
  region?: string;
}

interface TeamtailorRelationshipRef {
  id: string;
}
