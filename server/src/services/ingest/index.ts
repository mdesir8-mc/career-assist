import type { Listing } from "../../../shared/types";
import { ashbyAdapter } from "./ashby";
import { greenhouseAdapter } from "./greenhouse";
import { leverAdapter } from "./lever";
import { personioAdapter } from "./personio";
import { recruiteeAdapter } from "./recruitee";
import { smartrecruitersAdapter } from "./smartrecruiters";
import { workableAdapter } from "./workable";

// A source adapter turns one configured listing source into normalized listings.
// Direct ATS adapters read their own board env; aggregators read query/key env.
export type ListingTier = 1 | 2 | 3;

export type RawListing = Omit<Listing, "id" | "pulledAt"> & {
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
].sort((a, b) => a.tier - b.tier);
