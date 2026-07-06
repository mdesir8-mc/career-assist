import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// GET /api/listings — recent listings, newest first.
router.get("/", async (_req, res, next) => {
  try {
    const listings = await prisma.listing.findMany({
      orderBy: { pulledAt: "desc" },
      take: 100,
    });
    res.json(listings);
  } catch (e) {
    next(e);
  }
});

export default router;
