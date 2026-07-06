import { prisma } from "../lib/prisma";
import { scoreListing } from "../services/matcher";

// Cron entrypoint: score listings that don't yet have a Match. Runs after
// pull-listings. In v1 we score all unscored; once volume grows, prefilter by
// embedding similarity (top-N nearest the profile) to bound LLM spend.
export async function scoreMatches() {
  const profile = await prisma.profile.findFirst({
    include: { skills: true, bullets: true, preferences: true },
  });
  if (!profile) throw new Error("no profile — seed one first");

  const summary = buildProfileSummary(profile);
  const unscored = await prisma.listing.findMany({ where: { match: null }, take: 50 });

  for (const listing of unscored) {
    const scored = await scoreListing(summary, listing.jdText);
    await prisma.match.create({ data: { listingId: listing.id, ...scored } });
  }
}

function buildProfileSummary(profile: unknown): string {
  // TODO: flatten skills + bullets + preferences into a compact prompt block.
  void profile;
  return "";
}

if (require.main === module) {
  scoreMatches().then(() => process.exit(0));
}
