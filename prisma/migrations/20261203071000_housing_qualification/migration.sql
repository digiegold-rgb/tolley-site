CREATE TABLE "HousingQualification" (
  "actionId" TEXT PRIMARY KEY REFERENCES "LeadAction"("id") ON DELETE CASCADE,
  "qualified" BOOLEAN NOT NULL,
  "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewerId" TEXT NOT NULL
);
CREATE TABLE "HousingServiceSpend" (
  "id" TEXT PRIMARY KEY,
  "service" TEXT NOT NULL,
  "month" TEXT NOT NULL,
  "maxCents" INTEGER NOT NULL CHECK ("maxCents" BETWEEN 1 AND 10000),
  "reservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "HousingServiceSpend_month_idx" ON "HousingServiceSpend"("month");
CREATE TABLE "HousingSparkHealth" (
  "id" TEXT PRIMARY KEY, "observedAt" TIMESTAMP(3) NOT NULL, "snapshot" JSONB NOT NULL
);
