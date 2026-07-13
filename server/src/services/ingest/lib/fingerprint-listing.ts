import { createHash } from "crypto";

export function fingerprintListing(company: string, title: string, location?: string | null): string {
  const normalized = [company, title, location ?? ""].map((s) => s.trim().toLowerCase()).join("|");
  return createHash("sha1").update(normalized).digest("hex");
}
