-- Optional upstairs furnace duct probes and the shaded back-deck temperature.
-- Existing rows stay null. outdoorDeckF is the measured outdoor temperature.
-- outdoorF stays the legacy outdoor column and is not a weather forecast.
ALTER TABLE "HeatSnapshot" ADD COLUMN "furnaceSupplyF" DOUBLE PRECISION;
ALTER TABLE "HeatSnapshot" ADD COLUMN "furnaceReturnF" DOUBLE PRECISION;
ALTER TABLE "HeatSnapshot" ADD COLUMN "supplyMinusReturnF" DOUBLE PRECISION;
ALTER TABLE "HeatSnapshot" ADD COLUMN "outdoorDeckF" DOUBLE PRECISION;
