CREATE TABLE "ResumeDocument" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "listingId" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "targetRole" TEXT,
    "content" JSONB NOT NULL,
    "selectedSkillIds" TEXT[],
    "selectedBulletIds" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResumeDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ResumeDocument_profileId_listingId_kind_key" ON "ResumeDocument"("profileId", "listingId", "kind");
CREATE INDEX "ResumeDocument_profileId_idx" ON "ResumeDocument"("profileId");
CREATE INDEX "ResumeDocument_listingId_idx" ON "ResumeDocument"("listingId");

ALTER TABLE "ResumeDocument" ADD CONSTRAINT "ResumeDocument_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResumeDocument" ADD CONSTRAINT "ResumeDocument_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
