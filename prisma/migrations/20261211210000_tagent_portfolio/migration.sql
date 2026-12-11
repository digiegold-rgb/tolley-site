CREATE TABLE "InvestorPortfolio" (
 "subscriberId" text PRIMARY KEY REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 1,
 data jsonb NOT NULL,
 "updatedAt" timestamptz NOT NULL DEFAULT now()
);

INSERT INTO "PropertyResearchControl"(id,enabled) VALUES('tagent-native',false) ON CONFLICT DO NOTHING;
