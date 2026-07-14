-- Anthropic Message Batches API state. One row per submitted batch tracks
-- kick → poll → harvest across cron runs.
CREATE TABLE "BatchRun" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'score',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "requestCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "BatchRun_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BatchRun_batchId_key" ON "BatchRun"("batchId");
