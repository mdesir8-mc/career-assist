import { Router } from "express";
import { prisma } from "../lib/prisma";

const router = Router();

// GET /api/profile — the single profile (v1 is single-user).
router.get("/", async (_req, res, next) => {
  try {
    const profile = await prisma.profile.findFirst({
      include: { skills: true, bullets: true, preferences: true },
    });
    res.json(profile);
  } catch (e) {
    next(e);
  }
});

// TODO: PUT /api/profile, POST /api/profile/skills, /bullets, PUT /preferences

export default router;
