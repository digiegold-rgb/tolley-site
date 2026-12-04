ALTER TABLE "HousingAcquisitionControl" ADD COLUMN "coordinatorPaused" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "HousingAcquisitionControl" ADD COLUMN "coordinatorSubscriberId" TEXT;
CREATE TABLE "HousingCoordinatorRun" (
  key TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'running',
  "startedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "finishedAt" TIMESTAMPTZ,
  report JSONB
);
CREATE INDEX "HousingCoordinatorRun_recent" ON "HousingCoordinatorRun" ("startedAt");
