import "dotenv/config";
import { prisma } from "../lib/prisma";
import { scoreListing } from "../services/matcher";
import { buildProfileSummary } from "../services/profile-summary";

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

  let scored = 0;
  let failed = 0;
  for (const listing of unscored) {
    try {
      const result = await scoreListing(summary, listing.jdText);
      await prisma.match.create({ data: { listingId: listing.id, ...result } });
      scored++;
    } catch (e) {
      // One bad listing/response shouldn't sink the whole batch; log and move on.
      failed++;
      console.error(`score failed for ${listing.id} (${listing.title}):`, (e as Error).message);
    }
  }
  return { scored, failed, skipped: unscored.length - scored - failed };
}

if (require.main === module) {
  scoreMatches()
    .then((r) => {
      console.log(`score-matches: scored ${r.scored}, failed ${r.failed}, skipped ${r.skipped}`);
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
