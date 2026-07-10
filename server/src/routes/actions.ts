import { Router } from "express";
import { prisma } from "../lib/prisma";
import { actionFilename, actionToMarkdown } from "../services/action-markdown";
import { generateAction } from "../services/actions";
import { HttpError } from "../utils/http";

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

// GET /api/actions/:actionId/download — Markdown attachment for a generated action.
router.get("/:actionId/download", async (req, res, next) => {
  try {
    const action = await prisma.action.findUnique({
      where: { id: req.params.actionId },
      include: { listing: true },
    });
    if (!action) throw new HttpError(404, "action not found");

    res.attachment(actionFilename(action));
    res.type("text/markdown").send(actionToMarkdown(action));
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
