import type { RawListing, SourceAdapter } from "./index";
import { canonicalizeUrl } from "./lib/canonicalize-url";
import { fingerprintListing } from "./lib/fingerprint-listing";
import { htmlToText } from "./lib/html-to-text";

const PERSONIO_TIER = 1;

export const personioAdapter: SourceAdapter = {
  source: "personio",
  tier: PERSONIO_TIER,
  async fetchAll() {
    const boards = (process.env.PERSONIO_BOARDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const listings: RawListing[] = [];
    for (const slug of boards) {
      listings.push(...(await fetchPersonioBoard(slug)));
    }
    return listings;
  },
};

export async function fetchPersonioBoard(slug: string): Promise<RawListing[]> {
  const url = `https://${slug}.jobs.personio.de/xml`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`personio ${slug}: ${res.status}`);
  const xml = await res.text();

  return parsePositions(xml).map((position) => {
    const title = textForTag(position, "name");
    const extId = textForTag(position, "id");
    const location = textForTag(position, "office") || undefined;
    const jobUrl = textForTag(position, "url") || `https://${slug}.jobs.personio.de/job/${extId}`;
    const jdText = personioDescription(position);

    return {
      source: "personio",
      extId,
      title,
      company: slug,
      url: jobUrl,
      location,
      jdText,
      fingerprint: fingerprintListing(slug, title, location),
      canonicalUrl: canonicalizeUrl(jobUrl) ?? jobUrl,
      tier: PERSONIO_TIER,
    };
  });
}

function parsePositions(xml: string): string[] {
  return [...xml.matchAll(/<position\b[^>]*>([\s\S]*?)<\/position>/gi)].map((match) => match[1]);
}

function personioDescription(position: string): string {
  const values = [...position.matchAll(/<jobDescription\b[^>]*>[\s\S]*?<value\b[^>]*>([\s\S]*?)<\/value>[\s\S]*?<\/jobDescription>/gi)]
    .map((match) => xmlToText(match[1]))
    .filter(Boolean);

  return values.join("\n\n");
}

function textForTag(xml: string, tagName: string): string {
  const match = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i").exec(xml);
  return match ? xmlToText(match[1]) : "";
}

function xmlToText(xml: string): string {
  return htmlToText(xml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
}
