import type { Listing } from "../../../../shared/types";
import { fetchAshbyBoard } from "./ashby";

// A board adapter turns a company's public ATS board into normalized listings.
// v1 ships Ashby; Lever and Greenhouse have the same shape (public JSON endpoint).
export type RawListing = Omit<Listing, "id" | "pulledAt"> & { extId: string; jdText: string };

export interface BoardAdapter {
  source: string;
  fetchBoard(slug: string): Promise<RawListing[]>;
}

export const adapters: BoardAdapter[] = [
  { source: "ashby", fetchBoard: fetchAshbyBoard },
  // { source: "lever", fetchBoard: fetchLeverBoard },
  // { source: "greenhouse", fetchBoard: fetchGreenhouseBoard },
];
