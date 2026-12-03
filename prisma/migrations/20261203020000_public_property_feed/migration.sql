CREATE TABLE "PublicPropertyFeed" (
  "id" TEXT PRIMARY KEY,
  "checkedAt" TIMESTAMP(3) NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "available" BOOLEAN NOT NULL DEFAULT false,
  "recordCount" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE "PublicProperty" (
  "mlsId" TEXT PRIMARY KEY,
  "addressSearch" TEXT NOT NULL,
  "citySearch" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "zip" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "price" DOUBLE PRECISION NOT NULL,
  "beds" DOUBLE PRECISION,
  "sourceModifiedAt" TIMESTAMP(3) NOT NULL,
  "payload" JSONB NOT NULL
);
CREATE INDEX "PublicProperty_citySearch_state_price_idx" ON "PublicProperty"("citySearch","state","price");
CREATE INDEX "PublicProperty_zip_price_idx" ON "PublicProperty"("zip","price");
