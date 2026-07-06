import { Router } from "express";
import { prisma } from "../lib/prisma";
import { generateAction } from "../services/actions";

const router = Router();

// GET /api/actions — suggested actions across listings.
router.get("/", async (_req, res, next) => {
  try {
    const actions = await prisma.action.findMany({
      where: { status: "suggested" },
      include: { listing: true },
    });
    res.json(actions);
  } catch (e) {
    next(e);
  }
});

// POST /api/actions/:listingId/generate  { type }
// On-demand Opus generation (resume/cover/next_step) for a saved listing.
router.post("/:listingId/generate", async (req, res, next) => {
  try {
    const action = await generateAction(req.params.listingId, req.body.type);
    res.json(action);
  } catch (e) {
    next(e);
  }
});

export default router;
