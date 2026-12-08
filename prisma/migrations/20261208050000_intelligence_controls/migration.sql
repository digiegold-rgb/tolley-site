CREATE TABLE "LeadServiceAudit" (
 id TEXT PRIMARY KEY,"keyId" TEXT NOT NULL REFERENCES "LeadServiceKey"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 method TEXT NOT NULL,path TEXT NOT NULL,scope TEXT NOT NULL,allowed BOOLEAN NOT NULL,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "LeadServiceAudit_recent" ON "LeadServiceAudit" ("keyId","createdAt");
CREATE TABLE "LeadResearchSuppression" (
 id TEXT PRIMARY KEY,"subscriberId" TEXT NOT NULL REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "anchorHash" TEXT NOT NULL,"createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE("subscriberId","anchorHash")
);
