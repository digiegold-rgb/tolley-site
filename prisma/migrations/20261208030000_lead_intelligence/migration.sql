CREATE TABLE "LeadServiceKey" (
 id TEXT PRIMARY KEY, "subscriberId" TEXT NOT NULL REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 label TEXT NOT NULL,"keyHash" TEXT UNIQUE NOT NULL,scopes TEXT[] NOT NULL,
 "expiresAt" TIMESTAMPTZ NOT NULL,"revokedAt" TIMESTAMPTZ,"lastUsedAt" TIMESTAMPTZ,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE "LeadIntelligenceJob" (
 id TEXT PRIMARY KEY,"subscriberId" TEXT NOT NULL REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "leadId" TEXT NOT NULL REFERENCES "Lead"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "inputHash" TEXT NOT NULL,input JSONB NOT NULL,status TEXT NOT NULL DEFAULT 'pending',
 "leaseUntil" TIMESTAMPTZ,attempts INTEGER NOT NULL DEFAULT 0,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),"updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "LeadIntelligenceJob_queue" ON "LeadIntelligenceJob" ("subscriberId",status,"createdAt");
CREATE TABLE "SellerCampaign" (
 id TEXT PRIMARY KEY,"subscriberId" TEXT NOT NULL REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 version INTEGER NOT NULL DEFAULT 1,config JSONB NOT NULL,"configHash" TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'draft',"approvedHash" TEXT,"approvedBy" TEXT,"approvedAt" TIMESTAMPTZ,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),"updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
