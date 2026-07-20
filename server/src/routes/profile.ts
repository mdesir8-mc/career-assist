import { Router } from "express";
import { prisma } from "../lib/prisma";
import { HttpError } from "../utils/http";
import { parseProfile } from "../services/profile-parse";

const router = Router();

const LEVELS = new Set(["learning", "working", "expert"]);
const REMOTE = new Set(["remote", "hybrid", "onsite", "any"]);
const PROFILE_INCLUDE = {
  skills: { orderBy: { order: "asc" } },
  bullets: { orderBy: { order: "asc" } },
  education: true,
  links: true,
  preferences: true,
} as const;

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
      include: PROFILE_INCLUDE,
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
    const { name, headline, summary, locationCity, locationCountry } = req.body;
    const profile = await prisma.profile.update({
      where: { id },
      data: { name, headline, summary, locationCity, locationCountry },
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
    const max = await prisma.skill.aggregate({ where: { profileId }, _max: { order: true } });
    const skill = await prisma.skill.create({
      data: { profileId, name, level, weight, evidenceUrl, order: (max._max.order ?? -1) + 1 },
    });
    res.status(201).json(skill);
  } catch (e) {
    next(e);
  }
});

// PUT /api/profile/skills/order — atomic reorder. Body: { ids: string[] } in
// desired display order. Each id's order is set to its array index. All ids
// must belong to the single-user profile.
router.put("/skills/order", async (req, res, next) => {
  try {
    const { id: profileId } = await ensureProfile();
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== "string")) {
      throw new HttpError(400, "ids must be string[]");
    }
    await prisma.$transaction(
      ids.map((id, i) =>
        prisma.skill.updateMany({ where: { id, profileId }, data: { order: i } }),
      ),
    );
    res.status(204).end();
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
    const max = await prisma.experienceBullet.aggregate({ where: { profileId }, _max: { order: true } });
    const bullet = await prisma.experienceBullet.create({
      data: { profileId, role, text, tags: tags ?? [], order: (max._max.order ?? -1) + 1 },
    });
    res.status(201).json(bullet);
  } catch (e) {
    next(e);
  }
});

router.put("/bullets/order", async (req, res, next) => {
  try {
    const { id: profileId } = await ensureProfile();
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== "string")) {
      throw new HttpError(400, "ids must be string[]");
    }
    await prisma.$transaction(
      ids.map((id, i) =>
        prisma.experienceBullet.updateMany({ where: { id, profileId }, data: { order: i } }),
      ),
    );
    res.status(204).end();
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

// --- Education ---
router.post("/education", async (req, res, next) => {
  try {
    const { id: profileId } = await ensureProfile();
    const { title, org, startDate, endDate, current, description, order } = req.body;
    if (!title || !org) throw new HttpError(400, "title and org required");
    const education = await prisma.education.create({
      data: {
        profileId,
        title,
        org,
        startDate,
        endDate,
        current: Boolean(current),
        description,
        order: numericOrder(order),
      },
    });
    res.status(201).json(education);
  } catch (e) {
    next(e);
  }
});

router.patch("/education/:id", async (req, res, next) => {
  try {
    const { title, org, startDate, endDate, current, description, order } = req.body;
    const education = await prisma.education.update({
      where: { id: req.params.id },
      data: { title, org, startDate, endDate, current, description, order },
    });
    res.json(education);
  } catch (e) {
    next(e);
  }
});

router.delete("/education/:id", async (req, res, next) => {
  try {
    await prisma.education.delete({ where: { id: req.params.id } });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

// --- Links ---
router.post("/links", async (req, res, next) => {
  try {
    const { id: profileId } = await ensureProfile();
    const { type, name, url, description, order } = req.body;
    if (!name || !url) throw new HttpError(400, "name and url required");
    const link = await prisma.profileLink.create({
      data: {
        profileId,
        type: type || "website",
        name,
        url,
        description,
        order: numericOrder(order),
      },
    });
    res.status(201).json(link);
  } catch (e) {
    next(e);
  }
});

router.patch("/links/:id", async (req, res, next) => {
  try {
    const { type, name, url, description, order } = req.body;
    const link = await prisma.profileLink.update({
      where: { id: req.params.id },
      data: { type, name, url, description, order },
    });
    res.json(link);
  } catch (e) {
    next(e);
  }
});

router.delete("/links/:id", async (req, res, next) => {
  try {
    await prisma.profileLink.delete({ where: { id: req.params.id } });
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

function numericOrder(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export default router;
