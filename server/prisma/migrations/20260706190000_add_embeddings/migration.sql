-- pgvector columns for JD + skill embeddings (Voyage voyage-3.5 = 1024-d).
-- Prisma can't type `vector`, so these live outside the typed client and are
-- set/queried via raw SQL. Nullable: rows land first, embeddings backfill on ingest.
ALTER TABLE "Listing" ADD COLUMN "embedding" vector(1024);
ALTER TABLE "Skill" ADD COLUMN "embedding" vector(1024);

-- HNSW cosine index for nearest-neighbour prefilter (matcher top-N candidates).
CREATE INDEX "Listing_embedding_idx" ON "Listing" USING hnsw ("embedding" vector_cosine_ops);
CREATE INDEX "Skill_embedding_idx" ON "Skill" USING hnsw ("embedding" vector_cosine_ops);
