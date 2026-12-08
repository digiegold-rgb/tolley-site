CREATE TABLE "SellerEnrollment" (
 id TEXT PRIMARY KEY,"campaignId" TEXT NOT NULL REFERENCES "SellerCampaign"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "subscriberId" TEXT NOT NULL REFERENCES "LeadSubscriber"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "inquiryId" TEXT NOT NULL REFERENCES "LeadAction"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "campaignVersion" INTEGER NOT NULL,"approvedHash" TEXT NOT NULL,
 email TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),"stoppedAt" TIMESTAMPTZ,
 UNIQUE("subscriberId","inquiryId"),UNIQUE("subscriberId",email)
);
CREATE TABLE "SellerDelivery" (
 id TEXT PRIMARY KEY,"enrollmentId" TEXT NOT NULL REFERENCES "SellerEnrollment"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 step INTEGER NOT NULL CHECK(step BETWEEN 0 AND 2),status TEXT NOT NULL DEFAULT 'pending',
 "availableAt" TIMESTAMPTZ NOT NULL,"attemptedAt" TIMESTAMPTZ,"sentAt" TIMESTAMPTZ,
 "lastError" TEXT,UNIQUE("enrollmentId",step)
);
CREATE INDEX "SellerDelivery_due" ON "SellerDelivery" (status,"availableAt");
CREATE TABLE "SellerReply" (
 id TEXT PRIMARY KEY,"enrollmentId" TEXT NOT NULL REFERENCES "SellerEnrollment"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 kind TEXT NOT NULL,"messageId" TEXT NOT NULL,"receivedAt" TIMESTAMPTZ NOT NULL,
 body TEXT,"createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),UNIQUE("enrollmentId","messageId")
);
