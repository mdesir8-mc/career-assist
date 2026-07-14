import "dotenv/config";
import { prisma } from "../lib/prisma";
import { scoreListing, type CacheUsage } from "../services/matcher";
import { buildProfileSummary } from "../services/profile-summary";
import { embed, toVectorLiteral } from "../services/embeddings";

// Score at most this many listings per run — the Sonnet-spend ceiling.
const SCORE_LIMIT = Number(process.env.SCORE_LIMIT ?? 50);

// Cron entrypoint: score listings that don't yet have a Match. Runs after
// pull-listings. Prefilter: embed the profile as a query vector and score the
// SCORE_LIMIT listings nearest it in embedding space, so a large feed spends the
// LLM budget on the most relevant postings first (un-embedded rows sort last).
export async function scoreMatches() {
  const profile = await prisma.profile.findFirst({
    include: { skills: true, bullets: true, education: true, links: true, preferences: true },
  });
  if (!profile) throw new Error("no profile — seed one first");

  const summary = buildProfileSummary(profile);
  const profileVec = toVectorLiteral(await embed(summary, "query"));
  const unscored = await prisma.$queryRaw<{ id: string; title: string; jdText: string }[]>`
    SELECT id, title, "jdText" FROM "Listing" l
    WHERE NOT EXISTS (SELECT 1 FROM "Match" m WHERE m."listingId" = l.id)
    ORDER BY l.embedding <=> ${profileVec}::vector NULLS LAST
    LIMIT ${SCORE_LIMIT}
  `;

  let scored = 0;
  let failed = 0;
  const usage: CacheUsage = { cacheCreationInputTokens: 0, cacheReadInputTokens: 0, freshInputTokens: 0 };
  for (const listing of unscored) {
    try {
      const result = await scoreListing(summary, listing.jdText, usage);
      await prisma.match.create({ data: { listingId: listing.id, ...result } });
      scored++;
    } catch (e) {
      // One bad listing/response shouldn't sink the whole batch; log and move on.
      failed++;
      console.error(`score failed for ${listing.id} (${listing.title}):`, (e as Error).message);
    }
  }
  return { scored, failed, skipped: unscored.length - scored - failed, usage };
}

if (require.main === module) {
  scoreMatches()
    .then((r) => {
      const u = r.usage;
      console.log(
        `score-matches: scored ${r.scored}, failed ${r.failed}, skipped ${r.skipped}; ` +
          `cache write=${u.cacheCreationInputTokens} read=${u.cacheReadInputTokens} fresh=${u.freshInputTokens}`,
      );
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
