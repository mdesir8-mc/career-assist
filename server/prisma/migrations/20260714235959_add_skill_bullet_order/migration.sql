-- Skill + ExperienceBullet gain an `order` field so the profile UI can arrange
-- cards deliberately. Backfill by id lexicographic order (cuid ~ creation time)
-- per profile so the initial ordering matches roughly-chronological insertion.

ALTER TABLE "Skill" ADD COLUMN "order" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ExperienceBullet" ADD COLUMN "order" INTEGER NOT NULL DEFAULT 0;

WITH ranked AS (
  SELECT id, (ROW_NUMBER() OVER (PARTITION BY "profileId" ORDER BY id) - 1) AS rn
  FROM "Skill"
)
UPDATE "Skill" s SET "order" = ranked.rn FROM ranked WHERE s.id = ranked.id;

WITH ranked AS (
  SELECT id, (ROW_NUMBER() OVER (PARTITION BY "profileId" ORDER BY id) - 1) AS rn
  FROM "ExperienceBullet"
)
UPDATE "ExperienceBullet" b SET "order" = ranked.rn FROM ranked WHERE b.id = ranked.id;

CREATE INDEX "Skill_profileId_order_idx" ON "Skill"("profileId", "order");
CREATE INDEX "ExperienceBullet_profileId_order_idx" ON "ExperienceBullet"("profileId", "order");
