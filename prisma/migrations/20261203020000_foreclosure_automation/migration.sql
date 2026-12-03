-- CreateTable
CREATE TABLE "PipelineImportBatch" (
    "id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'preview',
    "payload" JSONB NOT NULL,
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PipelineImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineRegistrySnapshot" (
    "id" TEXT NOT NULL,
    "registry" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "areas" TEXT[],
    "asOf" TIMESTAMP(3) NOT NULL,
    "baseId" TEXT,
    "sourceRef" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "expectedRows" INTEGER NOT NULL,
    "expectedParts" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'uploading',
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMP(3),

    CONSTRAINT "PipelineRegistrySnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineRegistryEntry" (
    "snapshotId" TEXT NOT NULL,
    "phoneHash" TEXT NOT NULL,
    "listed" BOOLEAN NOT NULL,

    CONSTRAINT "PipelineRegistryEntry_pkey" PRIMARY KEY ("snapshotId","phoneHash")
);

-- CreateTable
CREATE TABLE "PipelineRegistryPart" (
    "snapshotId" TEXT NOT NULL,
    "part" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "rows" INTEGER NOT NULL,

    CONSTRAINT "PipelineRegistryPart_pkey" PRIMARY KEY ("snapshotId","part")
);

-- CreateTable
CREATE TABLE "PipelineAutomationRun" (
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "result" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "PipelineAutomationRun_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "PipelineAutomationSettings" (
    "id" TEXT NOT NULL DEFAULT 'owner',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "notifications" TEXT NOT NULL DEFAULT 'hq',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PipelineAutomationSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineBriefing" (
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "stats" JSONB NOT NULL,
    "delivery" TEXT NOT NULL DEFAULT 'hq',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "PipelineBriefing_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "PipelineImportBatch_kind_createdAt_idx" ON "PipelineImportBatch"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "PipelineRegistrySnapshot_registry_status_asOf_idx" ON "PipelineRegistrySnapshot"("registry", "status", "asOf");

-- CreateIndex
CREATE INDEX "PipelineAutomationRun_kind_startedAt_idx" ON "PipelineAutomationRun"("kind", "startedAt");

-- CreateIndex
CREATE INDEX "PipelineBriefing_createdAt_idx" ON "PipelineBriefing"("createdAt");

-- AddForeignKey
ALTER TABLE "PipelineRegistryEntry" ADD CONSTRAINT "PipelineRegistryEntry_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "PipelineRegistrySnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PipelineRegistryPart" ADD CONSTRAINT "PipelineRegistryPart_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "PipelineRegistrySnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

