CREATE TABLE "MlsGridControl" (
  id TEXT PRIMARY KEY CHECK (id = 'mls-grid'),
  paused BOOLEAN NOT NULL DEFAULT TRUE,
  revision INTEGER NOT NULL DEFAULT 1,
  reason TEXT NOT NULL DEFAULT 'MLS Grid incident hold',
  "requestedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "requestedBy" TEXT,
  "acknowledgedRevision" INTEGER,
  "acknowledgedAt" TIMESTAMPTZ,
  "lastSeenAt" TIMESTAMPTZ,
  runtime JSONB
);
INSERT INTO "MlsGridControl" (id) VALUES ('mls-grid');
CREATE TABLE "MlsGridControlEvent" (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
