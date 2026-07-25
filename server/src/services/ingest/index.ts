import type { Listing } from "../../../shared/types";
import { adzunaAdapter } from "./adzuna";
import { ashbyAdapter } from "./ashby";
import { greenhouseAdapter } from "./greenhouse";
import { jobicyAdapter } from "./jobicy";
import { leverAdapter } from "./lever";
import { museAdapter } from "./muse";
import { personioAdapter } from "./personio";
import { recruiteeAdapter } from "./recruitee";
import { remoteokAdapter } from "./remoteok";
import { smartrecruitersAdapter } from "./smartrecruiters";
import { teamtailorAdapter } from "./teamtailor";
import { usajobsAdapter } from "./usajobs";
import { workableAdapter } from "./workable";

// A source adapter turns one configured listing source into normalized listings.
// Direct ATS adapters read their own board env; aggregators read query/key env.
export type ListingTier = 1 | 2 | 3;

// missedPulls is DB-managed (defaults to 0, bumped/reset by the pull job), so
// adapters never set it — omit it alongside the other server-owned fields.
export type RawListing = Omit<Listing, "id" | "pulledAt" | "missedPulls"> & {
  extId: string;
  jdText: string;
  fingerprint: string;
  canonicalUrl: string | null;
  tier: ListingTier;
};

export interface SourceAdapter {
  source: string;
  tier: 1 | 2 | 3;
  fetchAll(): Promise<RawListing[]>;
}

export const adapters: SourceAdapter[] = [
  ashbyAdapter,
  leverAdapter,
  greenhouseAdapter,
  workableAdapter,
  smartrecruitersAdapter,
  recruiteeAdapter,
  personioAdapter,
  teamtailorAdapter,
  usajobsAdapter,
  museAdapter,
  adzunaAdapter,
  jobicyAdapter,
  remoteokAdapter,
].sort((a, b) => a.tier - b.tier);
