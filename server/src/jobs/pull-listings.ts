import "dotenv/config";
import { prisma } from "../lib/prisma";
import { adapters, type RawListing } from "../services/ingest";
import { chunkForEmbedding, embedBatch, toVectorLiteral } from "../services/embeddings";

// Cron entrypoint: pull every configured listing source, upsert new listings, embed JDs.
// Run daily. Idempotent via the (source, extId) unique constraint.
export async function pullListings() {
  let upserted = 0;
  let staled = 0;
  for (const adapter of adapters) {
    const raw = await adapter.fetchAll();
    for (const r of raw) {
      if (await upsertOne(r)) upserted++;
    }
    staled += await markStale(adapter.source, raw);
  }

  const embedded = await embedPending();
  return { upserted, embedded, staled };
}

// Increment missedPulls for rows of this source that ran but weren't returned,
// so a filled/removed posting accrues a staleness signal. Skip entirely when the
// source returned nothing — an empty fetch can't be distinguished from a
// silent-skipped (unconfigured) source, and we don't want to falsely age its rows.
// Re-seen rows are reset to missedPulls = 0 inside upsertOne.
async function markStale(source: string, raw: RawListing[]): Promise<number> {
  if (raw.length === 0) return 0;
  const seenExtIds = raw.map((r) => r.extId);
  const res = await prisma.listing.updateMany({
    where: { source, extId: { notIn: seenExtIds } },
    data: { missedPulls: { increment: 1 } },
  });
  return res.count;
}

async function upsertOne(raw: RawListing): Promise<boolean> {
  const existingSourceRow = await prisma.listing.findUnique({
    where: { source_extId: { source: raw.source, extId: raw.extId } },
  });
  if (existingSourceRow) {
    await prisma.listing.update({
      where: { id: existingSourceRow.id },
      data: { pulledAt: new Date(), missedPulls: 0 },
    });
    return true;
  }

  if (raw.canonicalUrl) {
    const existingCanonicalRow = await prisma.listing.findUnique({
      where: { canonicalUrl: raw.canonicalUrl },
    });
    if (existingCanonicalRow) {
      return replaceIfBetterTier(existingCanonicalRow.id, existingCanonicalRow.tier, raw);
    }
  }

  const existingFingerprintRow = await prisma.listing.findUnique({
    where: { fingerprint: raw.fingerprint },
  });
  if (existingFingerprintRow) {
    return replaceIfBetterTier(existingFingerprintRow.id, existingFingerprintRow.tier, raw);
  }

  await prisma.listing.create({ data: { ...raw } });
  return true;
}

async function replaceIfBetterTier(id: string, existingTier: number, raw: RawListing): Promise<boolean> {
  if (raw.tier >= existingTier) return false;

  await prisma.listing.update({
    where: { id },
    data: {
      source: raw.source,
      extId: raw.extId,
      title: raw.title,
      company: raw.company,
      jdText: raw.jdText,
      url: raw.url,
      location: raw.location,
      fingerprint: raw.fingerprint,
      canonicalUrl: raw.canonicalUrl,
      tier: raw.tier,
      pulledAt: new Date(),
      missedPulls: 0,
    },
  });
  return true;
}

// Backfill embeddings for any listing whose vector is unset. Decoupled from the
// upsert loop so a failed embed run retries next pull instead of losing rows, and
// so we never re-embed (re-spend) a JD we've already vectorized.
//
// Persist per Voyage-sized chunk: a mid-run failure (rate limit, token cap) keeps
// every chunk already written, and the `embedding IS NULL` filter means the next
// run resumes from exactly where this one stopped — no lost work, no re-spend.
async function embedPending(): Promise<number> {
  const pending = await prisma.$queryRaw<{ id: string; jdText: string }[]>`
    SELECT "id", "jdText" FROM "Listing" WHERE "embedding" IS NULL AND "jdText" <> ''
  `;
  if (pending.length === 0) return 0;

  let embedded = 0;
  for (const chunk of chunkForEmbedding(pending, (p) => p.jdText)) {
    const vectors = await embedBatch(chunk.map((p) => p.jdText));
    for (let i = 0; i < chunk.length; i++) {
      await prisma.$executeRaw`
        UPDATE "Listing" SET "embedding" = ${toVectorLiteral(vectors[i])}::vector
        WHERE "id" = ${chunk[i].id}
      `;
    }
    embedded += chunk.length;
  }
  return embedded;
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
