import "dotenv/config";
import type { Prisma } from "@prisma/client";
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

type ProfileWithRelations = Prisma.ProfileGetPayload<{
  include: { skills: true; bullets: true; preferences: true };
}>;

// Flatten the profile into a compact prompt block the matcher reasons over.
// Skills carry level + weight (how central); bullets are the reusable atoms;
// preferences feed the odds/dealbreaker judgement.
function buildProfileSummary(profile: ProfileWithRelations): string {
  const parts: string[] = [];
  if (profile.headline) parts.push(profile.headline);
  if (profile.summary) parts.push(profile.summary);

  if (profile.skills.length) {
    const skills = profile.skills
      .slice()
      .sort((a, b) => b.weight - a.weight)
      .map((s) => `${s.name} (${s.level}, weight ${s.weight})`)
      .join(", ");
    parts.push(`SKILLS: ${skills}`);
  }

  if (profile.bullets.length) {
    const bullets = profile.bullets.map((b) => `- ${b.role}: ${b.text}`).join("\n");
    parts.push(`EXPERIENCE:\n${bullets}`);
  }

  const p = profile.preferences;
  if (p) {
    const prefs: string[] = [`remote: ${p.remote}`];
    if (p.compFloor) prefs.push(`comp floor: ${p.compFloor}`);
    if (p.industries.length) prefs.push(`industries: ${p.industries.join(", ")}`);
    if (p.companySizes.length) prefs.push(`company sizes: ${p.companySizes.join(", ")}`);
    if (p.dealbreakers.length) prefs.push(`dealbreakers: ${p.dealbreakers.join(", ")}`);
    parts.push(`PREFERENCES: ${prefs.join("; ")}`);
  }

  return parts.join("\n\n");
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
