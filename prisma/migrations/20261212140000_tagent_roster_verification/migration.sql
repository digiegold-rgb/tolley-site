-- AlterTable
ALTER TABLE "public"."TagentVerification" ADD COLUMN     "approvalMethod" TEXT NOT NULL DEFAULT 'manual',
ADD COLUMN     "approvedRosterId" TEXT,
ADD COLUMN     "autoApprovalBlocked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "verifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "public"."TagentRosterBatch" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "importedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TagentRosterBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TagentRosterControl" (
    "id" TEXT NOT NULL DEFAULT 'active',
    "batchId" TEXT,

    CONSTRAINT "TagentRosterControl_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TagentRosterRecord" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "agentEmail" TEXT NOT NULL,
    "licenseState" TEXT NOT NULL,
    "licenseNumber" TEXT NOT NULL,
    "brokerage" TEXT NOT NULL,
    "heartlandMemberId" TEXT,
    "membershipStatus" TEXT NOT NULL,
    "emailType" TEXT NOT NULL,
    "lastUpdated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TagentRosterRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TagentEmailChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "rosterRecordId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "deliveredAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TagentEmailChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TagentLicenseClaim" (
    "licenseState" TEXT NOT NULL,
    "licenseNumber" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TagentLicenseClaim_pkey" PRIMARY KEY ("licenseState","licenseNumber")
);

-- CreateIndex
CREATE INDEX "TagentRosterRecord_batchId_agentEmail_idx" ON "public"."TagentRosterRecord"("batchId", "agentEmail");

-- CreateIndex
CREATE UNIQUE INDEX "TagentRosterRecord_batchId_licenseState_licenseNumber_key" ON "public"."TagentRosterRecord"("batchId", "licenseState", "licenseNumber");

-- CreateIndex
CREATE UNIQUE INDEX "TagentEmailChallenge_tokenHash_key" ON "public"."TagentEmailChallenge"("tokenHash");

-- CreateIndex
CREATE INDEX "TagentEmailChallenge_userId_createdAt_idx" ON "public"."TagentEmailChallenge"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "TagentLicenseClaim_userId_idx" ON "public"."TagentLicenseClaim"("userId");

-- AddForeignKey
ALTER TABLE "public"."TagentRosterRecord" ADD CONSTRAINT "TagentRosterRecord_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "public"."TagentRosterBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TagentEmailChallenge" ADD CONSTRAINT "TagentEmailChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."TagentVerification"("userId") ON DELETE CASCADE ON UPDATE CASCADE;


-- Preserve owner denials made before automatic verification existed.
UPDATE "TagentVerification" SET "autoApprovalBlocked" = true
WHERE status IN ('rejected', 'revoked');
