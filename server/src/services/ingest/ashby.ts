import type { RawListing } from "./index";

// Ashby exposes a public posting API per board:
//   https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true
// No auth, clean JSON. Same pattern works for Lever (api.lever.co) and Greenhouse
// (boards-api.greenhouse.io) — cheapest, most reliable source vs scraping.
export async function fetchAshbyBoard(slug: string): Promise<RawListing[]> {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`ashby ${slug}: ${res.status}`);
  const data = (await res.json()) as { jobs?: AshbyJob[] };
  return (data.jobs ?? []).map((j) => ({
    source: "ashby",
    extId: j.id,
    title: j.title,
    company: slug,
    url: j.jobUrl,
    location: j.location,
    jdText: j.descriptionPlain ?? "",
  }));
}

interface AshbyJob {
  id: string;
  title: string;
  location: string;
  jobUrl: string;
  descriptionPlain?: string;
}
