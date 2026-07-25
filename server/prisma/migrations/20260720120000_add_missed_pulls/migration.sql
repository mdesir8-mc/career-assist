-- Staleness signal: consecutive pulls of a listing's source in which it was not
-- re-seen. 0 = present in the most recent pull. The pull job increments this for
-- rows of a source that ran but did not return them, and resets it to 0 on re-seen.
ALTER TABLE "Listing" ADD COLUMN "missedPulls" INTEGER NOT NULL DEFAULT 0;
