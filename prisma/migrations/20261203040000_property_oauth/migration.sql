CREATE TABLE "PropertyOAuthRecord" (
  "id" TEXT PRIMARY KEY,
  "kind" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "payload" JSONB NOT NULL
);
CREATE INDEX "PropertyOAuthRecord_expiresAt_idx" ON "PropertyOAuthRecord"("expiresAt");
