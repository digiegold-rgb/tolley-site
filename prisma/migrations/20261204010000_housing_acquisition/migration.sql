CREATE TABLE "HousingAcquisition" (
 "id" TEXT PRIMARY KEY REFERENCES "LeadAction"("id") ON DELETE CASCADE,
 "preferences" JSONB NOT NULL, "consentText" TEXT, "consentedAt" TIMESTAMPTZ,
 "confirmedAt" TIMESTAMPTZ, "stoppedAt" TIMESTAMPTZ,
 "token" TEXT NOT NULL UNIQUE, "outcome" TEXT NOT NULL DEFAULT 'inquiry',
 "conversationAt" TIMESTAMPTZ, "appointmentAt" TIMESTAMPTZ,
 "outcomeAt" TIMESTAMPTZ, "reviewerId" TEXT,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "HousingDelivery" (
 "id" TEXT PRIMARY KEY, "acquisitionId" TEXT NOT NULL REFERENCES "HousingAcquisition"("id") ON DELETE CASCADE,
 "kind" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'pending',
 "availableAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "attemptedAt" TIMESTAMPTZ, "sentAt" TIMESTAMPTZ, "lastError" TEXT
);
CREATE INDEX "HousingDelivery_due" ON "HousingDelivery" ("status", "availableAt");
CREATE TABLE "HousingAcquisitionControl" (
 "id" TEXT PRIMARY KEY, "paused" BOOLEAN NOT NULL DEFAULT true, "replyCheckedAt" TIMESTAMPTZ
);
INSERT INTO "HousingAcquisitionControl" ("id", "paused") VALUES ('owner', true);
