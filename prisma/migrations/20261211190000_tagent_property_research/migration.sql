CREATE TABLE "PropertyResearchControl" (id text PRIMARY KEY, enabled boolean NOT NULL DEFAULT false);
INSERT INTO "PropertyResearchControl" VALUES ('owner',false);
CREATE TABLE "LeadPropertyLink" (
 id text PRIMARY KEY,"subscriberId" text NOT NULL REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE,
 "leadId" text NOT NULL REFERENCES "Lead"(id) ON DELETE CASCADE,"propertyId" text NOT NULL,
 kind text NOT NULL CHECK(kind IN('subject','candidate')),method text NOT NULL,fingerprint text NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(), UNIQUE("subscriberId","leadId","propertyId",kind)
);
CREATE TABLE "PropertyResearchCriteria" (
 id text PRIMARY KEY,"subscriberId" text NOT NULL REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE,
 "leadId" text REFERENCES "Lead"(id) ON DELETE CASCADE,label text NOT NULL,criteria jsonb NOT NULL,
 "criteriaHash" text NOT NULL,enabled boolean NOT NULL DEFAULT true,"updatedAt" timestamptz NOT NULL DEFAULT now(),
 "lastRevision" text,"checkedAt" timestamptz,status text NOT NULL DEFAULT 'waiting',error text
);
CREATE INDEX "PropertyResearchCriteria_subscriber" ON "PropertyResearchCriteria"("subscriberId",id);
CREATE TABLE "PropertyResearchMatch" (
 "criteriaId" text NOT NULL REFERENCES "PropertyResearchCriteria"(id) ON DELETE CASCADE,
 "propertyId" text NOT NULL,fingerprint text NOT NULL,snapshot jsonb NOT NULL,
 "firstSeen" timestamptz NOT NULL DEFAULT now(),"updatedAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY("criteriaId","propertyId")
);
CREATE TABLE "PropertyResearchEvent" (
 id text PRIMARY KEY,"subscriberId" text NOT NULL REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE,
 "criteriaId" text REFERENCES "PropertyResearchCriteria"(id) ON DELETE CASCADE,"propertyId" text,
 kind text NOT NULL,payload jsonb NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "PropertyResearchEvent_subscriber_date" ON "PropertyResearchEvent"("subscriberId","createdAt" DESC);
CREATE TABLE "PropertyResearchJob" (
 "subscriberId" text PRIMARY KEY REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE,
 "checkedAt" timestamptz,state text NOT NULL DEFAULT 'waiting',detail jsonb NOT NULL DEFAULT '{}'
);
