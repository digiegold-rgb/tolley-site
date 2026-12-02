-- CreateTable
CREATE TABLE "public"."ForeclosureNotice" (
    "id" TEXT NOT NULL,
    "noticeKey" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "county" TEXT NOT NULL,
    "rawText" TEXT NOT NULL,
    "rawHash" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "evidence" JSONB NOT NULL,
    "saleDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'needs_review',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ForeclosureNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ForeclosureNoticeRevision" (
    "id" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "rawHash" TEXT NOT NULL,
    "rawText" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ForeclosureNoticeRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."LeadPipeline" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceRefId" TEXT NOT NULL,
    "business" TEXT NOT NULL DEFAULT 'your_kc_homes',
    "stage" TEXT NOT NULL DEFAULT 'signal_found',
    "ownerName" TEXT,
    "propertyAddress" TEXT,
    "mailingAddress" TEXT,
    "parcelKey" TEXT,
    "mergedIntoId" TEXT,
    "enrichment" JSONB,
    "verifiedAt" TIMESTAMP(3),
    "verifiedBy" TEXT,
    "saleDate" TIMESTAMP(3),
    "priorityScore" INTEGER NOT NULL DEFAULT 0,
    "scoreFactors" JSONB,
    "leadId" TEXT,
    "growthLeadId" TEXT,
    "dealId" TEXT,
    "lostReason" TEXT,
    "noRevenueReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeadPipeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."LeadPipelineEvent" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fromStage" TEXT NOT NULL,
    "toStage" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadPipelineEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PhoneContactability" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "e164" TEXT NOT NULL,
    "federalDnc" BOOLEAN,
    "stateDnc" BOOLEAN,
    "litigator" BOOLEAN,
    "scrubbedAt" TIMESTAMP(3),
    "registryAsOf" TIMESTAMP(3),
    "scrubSource" TEXT,
    "scrubProof" TEXT,
    "consentSms" BOOLEAN NOT NULL DEFAULT false,
    "consentCall" BOOLEAN NOT NULL DEFAULT false,
    "consentProof" TEXT,
    "consentAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhoneContactability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PipelineTouch" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "generatedBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "contentHash" TEXT,
    "claimToken" TEXT,
    "claimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "providerRef" TEXT,
    "failure" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PipelineTouch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PipelineAppointment" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "kind" TEXT NOT NULL,
    "outcome" TEXT,

    CONSTRAINT "PipelineAppointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PipelineContract" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "documentRef" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PipelineContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TransactionChecklistItem" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "confirmedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "crmTaskId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransactionChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PipelineReceipt" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "receiptRef" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "collectedAt" TIMESTAMP(3) NOT NULL,
    "recordedBy" TEXT NOT NULL,

    CONSTRAINT "PipelineReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SkipTraceRequest" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "vendor" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "maxCostCents" INTEGER NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "actualCostCents" INTEGER,
    "vendorRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkipTraceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PipelineAction" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PipelineAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AgentActionLog" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "point" TEXT NOT NULL,
    "pipelineId" TEXT,
    "requestHash" TEXT NOT NULL,
    "responseHash" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentActionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PipelineSource" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "refId" TEXT NOT NULL,

    CONSTRAINT "PipelineSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PipelineEmailPermission" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "consent" BOOLEAN NOT NULL DEFAULT false,
    "unsubscribed" BOOLEAN NOT NULL DEFAULT false,
    "proof" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PipelineEmailPermission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ForeclosureNotice_noticeKey_key" ON "public"."ForeclosureNotice"("noticeKey");

-- CreateIndex
CREATE INDEX "ForeclosureNotice_saleDate_status_idx" ON "public"."ForeclosureNotice"("saleDate", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ForeclosureNoticeRevision_noticeId_rawHash_key" ON "public"."ForeclosureNoticeRevision"("noticeId", "rawHash");

-- CreateIndex
CREATE UNIQUE INDEX "LeadPipeline_dedupeKey_key" ON "public"."LeadPipeline"("dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "LeadPipeline_parcelKey_key" ON "public"."LeadPipeline"("parcelKey");

-- CreateIndex
CREATE UNIQUE INDEX "LeadPipeline_leadId_key" ON "public"."LeadPipeline"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "LeadPipeline_growthLeadId_key" ON "public"."LeadPipeline"("growthLeadId");

-- CreateIndex
CREATE UNIQUE INDEX "LeadPipeline_dealId_key" ON "public"."LeadPipeline"("dealId");

-- CreateIndex
CREATE INDEX "LeadPipeline_stage_saleDate_idx" ON "public"."LeadPipeline"("stage", "saleDate");

-- CreateIndex
CREATE INDEX "LeadPipelineEvent_pipelineId_createdAt_idx" ON "public"."LeadPipelineEvent"("pipelineId", "createdAt");

-- CreateIndex
CREATE INDEX "PhoneContactability_e164_idx" ON "public"."PhoneContactability"("e164");

-- CreateIndex
CREATE UNIQUE INDEX "PhoneContactability_pipelineId_e164_key" ON "public"."PhoneContactability"("pipelineId", "e164");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineTouch_claimToken_key" ON "public"."PipelineTouch"("claimToken");

-- CreateIndex
CREATE INDEX "PipelineTouch_pipelineId_status_idx" ON "public"."PipelineTouch"("pipelineId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TransactionChecklistItem_crmTaskId_key" ON "public"."TransactionChecklistItem"("crmTaskId");

-- CreateIndex
CREATE INDEX "TransactionChecklistItem_status_dueAt_idx" ON "public"."TransactionChecklistItem"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineReceipt_receiptRef_key" ON "public"."PipelineReceipt"("receiptRef");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineAction_key_key" ON "public"."PipelineAction"("key");

-- CreateIndex
CREATE UNIQUE INDEX "AgentActionLog_key_key" ON "public"."AgentActionLog"("key");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineSource_kind_refId_key" ON "public"."PipelineSource"("kind", "refId");

-- CreateIndex
CREATE INDEX "PipelineEmailPermission_email_idx" ON "public"."PipelineEmailPermission"("email");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineEmailPermission_pipelineId_email_key" ON "public"."PipelineEmailPermission"("pipelineId", "email");

-- AddForeignKey
ALTER TABLE "public"."ForeclosureNotice" ADD CONSTRAINT "ForeclosureNotice_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ForeclosureNoticeRevision" ADD CONSTRAINT "ForeclosureNoticeRevision_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "public"."ForeclosureNotice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LeadPipeline" ADD CONSTRAINT "LeadPipeline_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "public"."Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LeadPipeline" ADD CONSTRAINT "LeadPipeline_growthLeadId_fkey" FOREIGN KEY ("growthLeadId") REFERENCES "public"."GrowthLead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LeadPipeline" ADD CONSTRAINT "LeadPipeline_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "public"."Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LeadPipelineEvent" ADD CONSTRAINT "LeadPipelineEvent_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PhoneContactability" ADD CONSTRAINT "PhoneContactability_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PipelineTouch" ADD CONSTRAINT "PipelineTouch_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PipelineAppointment" ADD CONSTRAINT "PipelineAppointment_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PipelineContract" ADD CONSTRAINT "PipelineContract_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TransactionChecklistItem" ADD CONSTRAINT "TransactionChecklistItem_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PipelineReceipt" ADD CONSTRAINT "PipelineReceipt_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SkipTraceRequest" ADD CONSTRAINT "SkipTraceRequest_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PipelineSource" ADD CONSTRAINT "PipelineSource_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PipelineEmailPermission" ADD CONSTRAINT "PipelineEmailPermission_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."LeadPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

