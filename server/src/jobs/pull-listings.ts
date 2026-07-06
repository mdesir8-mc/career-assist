import { prisma } from "../lib/prisma";
import { adapters } from "../services/ingest";
import { embed } from "../services/embeddings";

// Cron entrypoint: pull every configured board, upsert new listings, embed JDs.
// Run daily. Idempotent via the (source, extId) unique constraint.
export async function pullListings() {
  const boards = (process.env.ASHBY_BOARDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  for (const adapter of adapters) {
    for (const slug of boards) {
      const raw = await adapter.fetchBoard(slug);
      for (const r of raw) {
        const listing = await prisma.listing.upsert({
          where: { source_extId: { source: r.source, extId: r.extId } },
          create: { ...r },
          update: {}, // don't clobber; postings rarely change materially
        });
        void listing;
        void embed; // TODO: embed r.jdText, write to pgvector column via raw SQL
      }
    }
  }
}

if (require.main === module) {
  pullListings().then(() => process.exit(0));
}
