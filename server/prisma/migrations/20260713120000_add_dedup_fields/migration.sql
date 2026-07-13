-- Add source-dedup metadata for cross-source listing ingestion.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

ALTER TABLE "Listing" ADD COLUMN "fingerprint" TEXT;
ALTER TABLE "Listing" ADD COLUMN "canonicalUrl" TEXT;
ALTER TABLE "Listing" ADD COLUMN "tier" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "Listing" ADD COLUMN "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "Listing"
SET "fingerprint" = encode(
  digest(
    lower(trim("company")) || '|' || lower(trim("title")) || '|' || lower(coalesce(trim("location"), '')),
    'sha1'
  ),
  'hex'
);

CREATE UNIQUE INDEX "Listing_fingerprint_key" ON "Listing"("fingerprint");
CREATE UNIQUE INDEX "Listing_canonicalUrl_key" ON "Listing"("canonicalUrl");
