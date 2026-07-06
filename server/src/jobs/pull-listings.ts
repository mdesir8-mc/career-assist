import "dotenv/config";
import { prisma } from "../lib/prisma";
import { adapters } from "../services/ingest";
import { embedBatch, toVectorLiteral } from "../services/embeddings";

// Cron entrypoint: pull every configured board, upsert new listings, embed JDs.
// Run daily. Idempotent via the (source, extId) unique constraint.
export async function pullListings() {
  const boards = (process.env.ASHBY_BOARDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  let upserted = 0;
  for (const adapter of adapters) {
    for (const slug of boards) {
      const raw = await adapter.fetchBoard(slug);
      for (const r of raw) {
        await prisma.listing.upsert({
          where: { source_extId: { source: r.source, extId: r.extId } },
          create: { ...r },
          update: {}, // don't clobber; postings rarely change materially
        });
        upserted++;
      }
    }
  }

  const embedded = await embedPending();
  return { upserted, embedded };
}

// Backfill embeddings for any listing whose vector is unset. Decoupled from the
// upsert loop so a failed embed run retries next pull instead of losing rows, and
// so we never re-embed (re-spend) a JD we've already vectorized.
async function embedPending(): Promise<number> {
  const pending = await prisma.$queryRaw<{ id: string; jdText: string }[]>`
    SELECT "id", "jdText" FROM "Listing" WHERE "embedding" IS NULL AND "jdText" <> ''
  `;
  if (pending.length === 0) return 0;

  const vectors = await embedBatch(pending.map((p) => p.jdText));
  for (let i = 0; i < pending.length; i++) {
    await prisma.$executeRaw`
      UPDATE "Listing" SET "embedding" = ${toVectorLiteral(vectors[i])}::vector
      WHERE "id" = ${pending[i].id}
    `;
  }
  return pending.length;
}

if (require.main === module) {
  pullListings()
    .then((r) => {
      console.log(`pull-listings: upserted ${r.upserted}, embedded ${r.embedded}`);
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
