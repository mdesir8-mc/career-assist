import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// GET /api/matches — scored listings ranked by (fit + stretch + odds), with the
// listing joined. Prisma orderBy can't sum columns, so we fetch a wider pool by
// fit and sort by axis-sum in Node before trimming to LIMIT. Fetch-wide keeps a
// high-sum but medium-fit match from being dropped by the initial cap.
const LIMIT = 500;
const FETCH_POOL = 2000; // > current total; effectively "all" until Match grows big

router.get("/", async (_req, res, next) => {
  try {
    const matches = await prisma.match.findMany({
      orderBy: { fit: "desc" },
      take: FETCH_POOL,
      include: {
        listing: {
          select: {
            id: true, source: true, extId: true, title: true, company: true, url: true,
            location: true, tier: true, fingerprint: true, canonicalUrl: true,
            firstSeenAt: true, pulledAt: true, missedPulls: true,
          },
        },
      },
    });
    matches.sort((a, b) => (b.fit + b.stretch + b.odds) - (a.fit + a.stretch + a.odds));
    res.json(matches.slice(0, LIMIT));
  } catch (e) {
    next(e);
  }
});

export default router;
