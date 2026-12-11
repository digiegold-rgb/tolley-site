-- Apply to the application database, never the read-only research connection.
CREATE TABLE IF NOT EXISTS "PropertyResearchNote" (
 "ownerId" text NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
 "propertyId" text NOT NULL, "list" text NOT NULL DEFAULT 'Watchlist',
 "note" text NOT NULL DEFAULT '', "updatedAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY("ownerId","propertyId")
);
CREATE TABLE IF NOT EXISTS "PropertyMatchReview" (
 "ownerId" text NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
 "listingId" text NOT NULL, "fingerprint" text NOT NULL, "propertyId" text,
 "decision" text NOT NULL CHECK("decision" IN ('match','reject')),
 "evidence" text NOT NULL, "updatedAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY("ownerId","listingId")
);
