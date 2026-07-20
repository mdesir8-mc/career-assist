import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// GET /api/matches — scored listings ranked by fit, with the listing joined.
router.get("/", async (_req, res, next) => {
  try {
    const matches = await prisma.match.findMany({
      orderBy: { fit: "desc" },
      take: 500,
      include: {
        // Same JD-omit trim as /api/listings — a match's listing.jdText adds KB
        // per row and isn't rendered in the ranked feed.
        listing: {
          select: {
            id: true, source: true, extId: true, title: true, company: true, url: true,
            location: true, tier: true, fingerprint: true, canonicalUrl: true,
            firstSeenAt: true, pulledAt: true,
          },
        },
      },
    });
    res.json(matches);
  } catch (e) {
    next(e);
  }
});

export default router;
