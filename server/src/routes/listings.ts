import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// GET /api/listings — recent listings, newest first.
router.get("/", async (_req, res, next) => {
  try {
    const listings = await prisma.listing.findMany({
      orderBy: { pulledAt: "desc" },
      take: 500,
      // Omit jdText from the list payload — it's not in the shared Listing type
      // and can be several KB per row. Frontend fetches it on demand elsewhere.
      select: {
        id: true, source: true, extId: true, title: true, company: true, url: true,
        location: true, tier: true, fingerprint: true, canonicalUrl: true,
        firstSeenAt: true, pulledAt: true, missedPulls: true,
      },
    });
    res.json(listings);
  } catch (e) {
    next(e);
  }
});

export default router;
