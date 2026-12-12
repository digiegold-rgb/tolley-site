-- AlterTable
ALTER TABLE "TagentVerification" ADD COLUMN     "directoryFingerprint" TEXT,
ADD COLUMN     "directoryMemberId" TEXT,
ADD COLUMN     "verificationSource" TEXT NOT NULL DEFAULT 'roster';

-- AlterTable
ALTER TABLE "TagentEmailChallenge" ADD COLUMN     "fingerprint" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'roster';

-- CreateTable
CREATE TABLE "TagentDirectoryClaim" (
    "memberId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TagentDirectoryClaim_pkey" PRIMARY KEY ("memberId")
);

-- CreateIndex
CREATE INDEX "TagentDirectoryClaim_userId_idx" ON "TagentDirectoryClaim"("userId");

