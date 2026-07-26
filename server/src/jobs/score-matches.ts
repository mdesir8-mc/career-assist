import "dotenv/config";
import type Anthropic from "@anthropic-ai/sdk";
import { prisma } from "../lib/prisma";
import {
  accumulateCacheUsage,
  anthropic,
  buildScoreMessageParams,
  parseScoreMessage,
  type CacheUsage,
} from "../services/matcher";
import { buildProfileSummary } from "../services/profile-summary";
import { embed, toVectorLiteral } from "../services/embeddings";

// Score at most this many listings per run — the Sonnet-spend ceiling.
const SCORE_LIMIT = Number(process.env.SCORE_LIMIT ?? 50);
// Inline poll cadence for a pending Message Batch. Anthropic batches often
// complete in seconds-to-minutes, so wait up to ~3 min inside the request. If
// the batch is still in_progress after that, we bail and let the next cron pick
// up the pending BatchRun row.
const BATCH_POLL_INTERVAL_MS = Number(process.env.BATCH_POLL_INTERVAL_MS ?? 15_000);
const BATCH_POLL_TIMEOUT_MS = Number(process.env.BATCH_POLL_TIMEOUT_MS ?? 180_000);

export interface ScoreSummary {
  harvested: number;
  failed: number;
  kicked: string | null; // batchId newly kicked this run
  stillPending: string | null; // batchId that hasn't ended yet
  requested: number; // requests included in the newly kicked batch
  usage: CacheUsage;
}

export interface HarvestSummary {
  harvested: number;
  failed: number;
  stillPending: string | null; // pending batch that hasn't ended yet
  usage: CacheUsage;
}

// Harvest the oldest pending score batch, if any. Cheap and kick-free: a no-op
// (single indexed query) when nothing is pending, so it's safe to run on a tight
// cron. Idempotent — harvestBatch upserts by listingId and the status flip is a
// plain update, so racing the daily score's own Phase 1 just duplicates reads.
// Bounded by the 3-min poll cap, so callers can run it synchronously.
export async function harvestPending(usage: CacheUsage): Promise<HarvestSummary> {
  const summary: HarvestSummary = { harvested: 0, failed: 0, stillPending: null, usage };

  const pending = await prisma.batchRun.findFirst({
    where: { status: "pending", purpose: "score" },
    orderBy: { createdAt: "asc" },
  });
  if (!pending) return summary;

  const state = await pollBatch(pending.batchId, BATCH_POLL_TIMEOUT_MS);
  if (state.processing_status !== "ended") {
    // Still processing after the poll budget — leave it pending for the next run.
    summary.stillPending = pending.batchId;
    return summary;
  }

  const h = await harvestBatch(pending.batchId, usage);
  summary.harvested += h.harvested;
  summary.failed += h.failed;
  await prisma.batchRun.update({
    where: { id: pending.id },
    data: { status: "ended", endedAt: new Date() },
  });
  return summary;
}

// Cron entrypoint: score listings that don't yet have a Match. Runs after
// pull-listings. Uses Anthropic's Message Batches API (50% off input+output)
// with prompt caching baked into each request. One BatchRun row tracks the
// in-flight batch so an unfinished batch can be harvested on the next cron.
//
// Prefilter: embed the profile as a query vector and score the SCORE_LIMIT
// listings nearest it in embedding space so the LLM budget is spent on the most
// profile-relevant postings (un-embedded rows sort last).
export async function scoreMatches(): Promise<ScoreSummary> {
  const usage: CacheUsage = { cacheCreationInputTokens: 0, cacheReadInputTokens: 0, freshInputTokens: 0 };
  const summary: ScoreSummary = { harvested: 0, failed: 0, kicked: null, stillPending: null, requested: 0, usage };

  // Phase 1 — harvest any pending batch from a prior run. If it hasn't ended
  // yet, punt to the next run rather than kicking a second batch alongside it.
  const h = await harvestPending(usage);
  summary.harvested += h.harvested;
  summary.failed += h.failed;
  if (h.stillPending) {
    summary.stillPending = h.stillPending;
    return summary;
  }

  // Phase 2 — kick a new batch for any unscored listings.
  const profile = await prisma.profile.findFirst({
    include: { skills: true, bullets: true, education: true, links: true, preferences: true },
  });
  if (!profile) throw new Error("no profile — seed one first");

  const summaryText = buildProfileSummary(profile);
  const profileVec = toVectorLiteral(await embed(summaryText, "query"));
  // MATERIALIZED CTE stops Postgres from pushing the HNSW index below the
  // NOT EXISTS filter. Without it, HNSW returns its ef_search candidates first
  // and then NOT EXISTS drops all of them once the top-N nearest are already
  // scored, yielding zero rows even when hundreds of unscored embedded
  // listings remain.
  const unscored = await prisma.$queryRaw<{ id: string; title: string; jdText: string }[]>`
    WITH unscored_listings AS MATERIALIZED (
      SELECT id, title, "jdText", embedding FROM "Listing" l
      WHERE NOT EXISTS (SELECT 1 FROM "Match" m WHERE m."listingId" = l.id)
    )
    SELECT id, title, "jdText" FROM unscored_listings
    ORDER BY embedding <=> ${profileVec}::vector NULLS LAST
    LIMIT ${SCORE_LIMIT}
  `;
  if (unscored.length === 0) return summary;

  const requests = unscored.map((l) => ({
    custom_id: l.id,
    params: buildScoreMessageParams(summaryText, l.jdText),
  }));
  const batch = await anthropic.messages.batches.create({ requests });
  await prisma.batchRun.create({
    data: { batchId: batch.id, purpose: "score", requestCount: requests.length },
  });
  summary.kicked = batch.id;
  summary.requested = requests.length;

  // Inline-poll the freshly kicked batch. If it finishes inside the budget,
  // harvest now so the cron run returns a complete summary.
  const state = await pollBatch(batch.id, BATCH_POLL_TIMEOUT_MS);
  if (state.processing_status === "ended") {
    const h = await harvestBatch(batch.id, usage);
    summary.harvested += h.harvested;
    summary.failed += h.failed;
    await prisma.batchRun.update({
      where: { batchId: batch.id },
      data: { status: "ended", endedAt: new Date() },
    });
  } else {
    summary.stillPending = batch.id;
  }
  return summary;
}

async function pollBatch(batchId: string, timeoutMs: number): Promise<Anthropic.Messages.MessageBatch> {
  const deadline = Date.now() + timeoutMs;
  // First fetch is immediate — Anthropic often finishes small batches within
  // a few seconds, so avoid an interval wait before the first check.
  let b = await anthropic.messages.batches.retrieve(batchId);
  while (b.processing_status !== "ended" && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, BATCH_POLL_INTERVAL_MS));
    b = await anthropic.messages.batches.retrieve(batchId);
  }
  return b;
}

// Profile summary is stable within a process run; memoize so a burst of retries
// in one harvest doesn't re-query + rebuild it each time.
let cachedSummary: string | null = null;
async function profileSummary(): Promise<string | null> {
  if (cachedSummary) return cachedSummary;
  const profile = await prisma.profile.findFirst({
    include: { skills: true, bullets: true, education: true, links: true, preferences: true },
  });
  if (!profile) return null;
  cachedSummary = buildProfileSummary(profile);
  return cachedSummary;
}

// One-shot direct (non-batch) rescore for a listing whose batch result failed to
// parse. A batch entry can't be re-run in place, so rather than leave the listing
// unscored until the next cron's prefilter happens to re-pick it, pay for a single
// un-batched call now. Parse fails are rare (~1-2%), so the lost batch discount is
// negligible. Returns true if it scored + persisted.
async function retryScoreDirect(listingId: string, usage: CacheUsage): Promise<boolean> {
  try {
    const listing = await prisma.listing.findUnique({
      where: { id: listingId },
      select: { jdText: true },
    });
    const summary = await profileSummary();
    if (!listing?.jdText || !summary) return false;
    const msg = await anthropic.messages.create(buildScoreMessageParams(summary, listing.jdText));
    accumulateCacheUsage(usage, msg);
    const score = parseScoreMessage(msg);
    await prisma.match.upsert({
      where: { listingId },
      create: { listingId, ...score },
      update: score,
    });
    return true;
  } catch (e) {
    console.error(`retry rescore failed ${listingId}:`, (e as Error).message);
    return false;
  }
}

async function harvestBatch(batchId: string, usage: CacheUsage): Promise<{ harvested: number; failed: number }> {
  let harvested = 0;
  let failed = 0;
  const results = await anthropic.messages.batches.results(batchId);
  for await (const entry of results) {
    if (entry.result.type !== "succeeded") {
      failed++;
      console.error(`batch ${batchId} entry ${entry.custom_id} status=${entry.result.type}`);
      continue;
    }
    try {
      accumulateCacheUsage(usage, entry.result.message);
      const score = parseScoreMessage(entry.result.message);
      // Upsert defensively — the prefilter selects only unscored listings, but
      // if a Match already exists for some reason, don't crash the harvest.
      await prisma.match.upsert({
        where: { listingId: entry.custom_id },
        create: { listingId: entry.custom_id, ...score },
        update: score,
      });
      harvested++;
    } catch (e) {
      console.error(`harvest parse failed ${entry.custom_id}:`, (e as Error).message);
      // One retry via a direct call before giving up — resolves the failure this
      // run instead of waiting for the next cron to re-pick the listing.
      if (await retryScoreDirect(entry.custom_id, usage)) {
        console.error(`harvest retry rescored ${entry.custom_id}`);
        harvested++;
      } else {
        failed++;
      }
    }
  }
  return { harvested, failed };
}

if (require.main === module) {
  scoreMatches()
    .then((r) => {
      const u = r.usage;
      console.log(
        `score-matches: harvested ${r.harvested}, failed ${r.failed}` +
          (r.kicked ? `, kicked ${r.kicked} (n=${r.requested})` : "") +
          (r.stillPending ? `, still pending ${r.stillPending}` : "") +
          `; cache write=${u.cacheCreationInputTokens} read=${u.cacheReadInputTokens} fresh=${u.freshInputTokens}`,
      );
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
