import { Router } from "express";
import { pullListings } from "../jobs/pull-listings";
import { scoreMatches } from "../jobs/score-matches";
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

router.post("/pull", async (req, res, next) => {
  try {
    requireCron(req.header("x-cron-secret"));
    const summary = await pullListings();
    res.json({ ok: true, ...summary });
  } catch (e) {
    next(e);
  }
});

router.post("/score", async (req, res, next) => {
  try {
    requireCron(req.header("x-cron-secret"));
    const summary = await scoreMatches();
    res.json({ ok: true, ...summary });
  } catch (e) {
    next(e);
  }
});

export default router;
