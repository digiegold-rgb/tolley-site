-- Idempotent because Heat can provision these isolated tables on first use.
CREATE TABLE IF NOT EXISTS "HeatBillForecast" (
  "month" TEXT PRIMARY KEY,
  "payload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS "HeatGasBill" (
  "id" TEXT PRIMARY KEY,
  "start" TEXT NOT NULL,
  "end" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "usage" DOUBLE PRECISION,
  "unit" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "file" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
