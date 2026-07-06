import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// GET /api/matches — scored listings ranked by fit, with the listing joined.
router.get("/", async (_req, res, next) => {
  try {
    const matches = await prisma.match.findMany({
      orderBy: { fit: "desc" },
      include: { listing: true },
      take: 100,
    });
    res.json(matches);
  } catch (e) {
    next(e);
  }
});

export default router;
