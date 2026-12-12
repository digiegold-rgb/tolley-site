-- CreateTable
CREATE TABLE "public"."TagentWorkspace" (
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TagentWorkspace_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "public"."TagentVerification" (
    "userId" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "agentEmail" TEXT NOT NULL,
    "licenseState" TEXT NOT NULL,
    "licenseNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "registryEvidence" JSONB,
    "identityConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "emailConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "heartlandConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "licenseConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT NOT NULL DEFAULT '',
    "reviewedBy" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TagentVerification_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "public"."TagentEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "parentId" TEXT,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "content" BYTEA,
    "mimeType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TagentEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TagentAudit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TagentAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TagentKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "write" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "TagentKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TagentEntry_userId_parentId_idx" ON "public"."TagentEntry"("userId", "parentId");

-- CreateIndex
CREATE UNIQUE INDEX "TagentEntry_id_userId_key" ON "public"."TagentEntry"("id", "userId");

-- CreateIndex
CREATE INDEX "TagentAudit_userId_createdAt_idx" ON "public"."TagentAudit"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TagentKey_hash_key" ON "public"."TagentKey"("hash");

-- CreateIndex
CREATE INDEX "TagentKey_userId_idx" ON "public"."TagentKey"("userId");

-- AddForeignKey
ALTER TABLE "public"."TagentWorkspace" ADD CONSTRAINT "TagentWorkspace_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TagentVerification" ADD CONSTRAINT "TagentVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TagentEntry" ADD CONSTRAINT "TagentEntry_parentId_userId_fkey" FOREIGN KEY ("parentId", "userId") REFERENCES "public"."TagentEntry"("id", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "public"."TagentEntry" ADD CONSTRAINT "TagentEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TagentKey" ADD CONSTRAINT "TagentKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
