import { Router } from "express";
import { prisma } from "../lib/prisma";
import { HttpError } from "../utils/http";
import { parseProfile } from "../services/profile-parse";

const router = Router();

const LEVELS = new Set(["learning", "working", "expert"]);
const REMOTE = new Set(["remote", "hybrid", "onsite", "any"]);

// v1 is single-user: one Profile row, created on first access.
async function ensureProfile() {
  const existing = await prisma.profile.findFirst();
  if (existing) return existing;
  return prisma.profile.create({ data: { name: "" } });
}

// GET /api/profile — the profile with everything nested.
router.get("/", async (_req, res, next) => {
  try {
    const { id } = await ensureProfile();
    const profile = await prisma.profile.findUnique({
      where: { id },
      include: { skills: true, bullets: true, preferences: true },
    });
    res.json(profile);
  } catch (e) {
    next(e);
  }
});

// PUT /api/profile — identity fields.
router.put("/", async (req, res, next) => {
  try {
    const { id } = await ensureProfile();
    const { name, headline, summary } = req.body;
    const profile = await prisma.profile.update({
      where: { id },
      data: { name, headline, summary },
    });
    res.json(profile);
  } catch (e) {
    next(e);
  }
});

// --- Skills ---
router.post("/skills", async (req, res, next) => {
  try {
    const { id: profileId } = await ensureProfile();
    const { name, level, weight, evidenceUrl } = req.body;
    if (!name) throw new HttpError(400, "name required");
    if (level && !LEVELS.has(level)) throw new HttpError(400, "invalid level");
    const skill = await prisma.skill.create({
      data: { profileId, name, level, weight, evidenceUrl },
    });
    res.status(201).json(skill);
  } catch (e) {
    next(e);
  }
});

router.patch("/skills/:id", async (req, res, next) => {
  try {
    const { name, level, weight, evidenceUrl } = req.body;
    if (level && !LEVELS.has(level)) throw new HttpError(400, "invalid level");
    const skill = await prisma.skill.update({
      where: { id: req.params.id },
      data: { name, level, weight, evidenceUrl },
    });
    res.json(skill);
  } catch (e) {
    next(e);
  }
});

router.delete("/skills/:id", async (req, res, next) => {
  try {
    await prisma.skill.delete({ where: { id: req.params.id } });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

// --- Experience bullets ---
router.post("/bullets", async (req, res, next) => {
  try {
    const { id: profileId } = await ensureProfile();
    const { role, text, tags } = req.body;
    if (!role || !text) throw new HttpError(400, "role and text required");
    const bullet = await prisma.experienceBullet.create({
      data: { profileId, role, text, tags: tags ?? [] },
    });
    res.status(201).json(bullet);
  } catch (e) {
    next(e);
  }
});

router.patch("/bullets/:id", async (req, res, next) => {
  try {
    const { role, text, tags } = req.body;
    const bullet = await prisma.experienceBullet.update({
      where: { id: req.params.id },
      data: { role, text, tags },
    });
    res.json(bullet);
  } catch (e) {
    next(e);
  }
});

router.delete("/bullets/:id", async (req, res, next) => {
  try {
    await prisma.experienceBullet.delete({ where: { id: req.params.id } });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

// --- Preferences (upsert; one per profile) ---
router.put("/preferences", async (req, res, next) => {
  try {
    const { id: profileId } = await ensureProfile();
    const { remote, compFloor, industries, companySizes, dealbreakers } = req.body;
    if (remote && !REMOTE.has(remote)) throw new HttpError(400, "invalid remote");
    const data = { remote, compFloor, industries, companySizes, dealbreakers };
    const prefs = await prisma.preference.upsert({
      where: { profileId },
      create: { profileId, ...data },
      update: data,
    });
    res.json(prefs);
  } catch (e) {
    next(e);
  }
});

// POST /api/profile/parse — Opus parses resume/LinkedIn text into a draft.
// Returns the draft for review; the client persists via the CRUD routes above.
router.post("/parse", async (req, res, next) => {
  try {
    const { resumeText, linkedinText } = req.body;
    if (!resumeText) throw new HttpError(400, "resumeText required");
    const draft = await parseProfile(resumeText, linkedinText);
    res.json(draft);
  } catch (e) {
    next(e);
  }
});

export default router;
