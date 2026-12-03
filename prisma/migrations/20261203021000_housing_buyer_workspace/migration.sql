CREATE TABLE "BuyerWorkspace" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "settings" JSONB NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL,
  "revision" SERIAL NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "BuyerWorkspace_updatedAt_idx" ON "BuyerWorkspace"("updatedAt");
