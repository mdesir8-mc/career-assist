import { Router } from "express";
import { pullListings } from "../jobs/pull-listings";
import { scoreMatches, harvestPending } from "../jobs/score-matches";
import type { CacheUsage } from "../services/matcher";
import { HttpError } from "../utils/http";

// Guarded cron endpoints. The external scheduler (GitHub Action / Railway cron)
// POSTs here with a shared secret; jobs run inside the same process as the API
// so we don't ship a second container. Single-user v1: one profile, no fan-out.
const router = Router();

// Timing-safe constant compare would be nicer, but the risk model is a personal
// cron secret over TLS — a startup log warning is enough to catch a missing/empty
// value in dev.
function requireCron(header: unknown) {
  const expected = process.env.CRON_SECRET;
  if (!expected) throw new HttpError(503, "CRON_SECRET not configured");
  if (header !== expected) throw new HttpError(401, "bad cron secret");
}

// pull/embed and score can each run longer than Railway's ~5-min edge request
// cap, so we ACK with 202 and run the job detached instead of holding the
// connection open (which 502s and makes the cron caller report failure even
// though the work is fine). Progress is durable: pull-listings persists
// embeddings per chunk and both jobs filter on unfinished rows (embedding IS
// NULL / match IS NULL), so a container restart mid-run just resumes next cron.
// Trade-off: the HTTP response no longer carries the run summary — it's logged.
function runDetached(name: string, job: () => Promise<unknown>) {
  job()
    .then((summary) => console.log(`[${name}] done`, summary))
    .catch((e) => console.error(`[${name}] failed`, e));
}

router.post("/pull", (req, res, next) => {
  try {
    requireCron(req.header("x-cron-secret"));
    runDetached("pull-listings", pullListings);
    res.status(202).json({ ok: true, started: true });
  } catch (e) {
    next(e);
  }
});

router.post("/score", (req, res, next) => {
  try {
    requireCron(req.header("x-cron-secret"));
    runDetached("score-matches", scoreMatches);
    res.status(202).json({ ok: true, started: true });
  } catch (e) {
    next(e);
  }
});

// Harvest-only: pull results for a pending score batch, no kick. Cheap enough to
// run on a tight cron (hourly) so batch results land within the hour instead of
// waiting for the next daily score. Bounded by the 3-min poll cap (< the ~5-min
// edge timeout), so it stays synchronous and returns honest counts to the caller.
router.post("/harvest", async (req, res, next) => {
  try {
    requireCron(req.header("x-cron-secret"));
    const usage: CacheUsage = { cacheCreationInputTokens: 0, cacheReadInputTokens: 0, freshInputTokens: 0 };
    const summary = await harvestPending(usage);
    res.json({ ok: true, ...summary });
  } catch (e) {
    next(e);
  }
});

export default router;
