CREATE TABLE "HousingClientDossier" (
 id TEXT PRIMARY KEY,
 "ownerId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
 "currentVersion" INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'active',
 "approvedVersion" INTEGER,
 "approvedAt" TIMESTAMPTZ,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "HousingClientDossier_owner" ON "HousingClientDossier" ("ownerId","updatedAt");
CREATE TABLE "HousingDossierVersion" (
 id TEXT PRIMARY KEY,
 "dossierId" TEXT NOT NULL REFERENCES "HousingClientDossier"(id) ON DELETE CASCADE,
 version INTEGER NOT NULL,
 "inputHash" TEXT NOT NULL,
 input JSONB NOT NULL,
 estimate JSONB NOT NULL,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE ("dossierId",version)
);
CREATE TABLE "HousingDossierEvent" (
 id TEXT PRIMARY KEY,
 "dossierId" TEXT NOT NULL REFERENCES "HousingClientDossier"(id) ON DELETE CASCADE,
 version INTEGER NOT NULL,
 kind TEXT NOT NULL,
 note TEXT NOT NULL,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
