import { prisma } from "@/lib/prisma";
import { parseNotice } from "./parser";
import { executePlugin } from "./plugins";
import { hash, terminalStages } from "./policy";
import { classifySmsKeyword } from "@/lib/sms-optout";

const actor = "system:estates-preparation";
const text = (s: string | null) => (s || "").replace(/[\r\n\t]/g, " ").slice(0, 180);
export async function prepareWork() {
  let extracted = 0, traceProposals = 0, drafts = 0, replies = 0;
  const notices = await prisma.$queryRaw<{ id: string; pipelineId: string; rawText: string; rawHash: string }[]>`
    SELECT n."id",n."pipelineId",COALESCE(r."rawText",n."rawText") AS "rawText",COALESCE(r."rawHash",n."rawHash") AS "rawHash" FROM "ForeclosureNotice" n
    LEFT JOIN LATERAL (SELECT "rawText","rawHash" FROM "ForeclosureNoticeRevision" WHERE "noticeId"=n."id" ORDER BY "createdAt" DESC LIMIT 1) r ON true
    JOIN "LeadPipeline" p ON p."id"=n."pipelineId"
    WHERE n."source" <> 'southlaw_sales_report' AND p."stage" NOT IN ('closed_won','closed_lost','dismissed','do_not_contact','merged')
    AND NOT EXISTS (SELECT 1 FROM "AgentActionLog" a WHERE a."key"='A:auto:notice:' || n."id" || ':' || COALESCE(r."rawHash",n."rawHash"))
    ORDER BY n."createdAt" LIMIT 20`;
  for (const n of notices) {
    const parsed = parseNotice(n.rawText);
    // Plug-in A does not accept publication metadata, only its declared extraction fields.
    const fields = Object.fromEntries(Object.entries(parsed.fields).filter(([k]) => k !== "first_published_at"));
    await executePlugin("A", { pipeline_id: n.pipelineId, notice_id: n.id, response: { contract: "notice-extraction.v1", idempotency_key: `auto:notice:${n.id}:${n.rawHash}`, fields, evidence: parsed.evidence.filter(e => e.field !== "first_published_at"), confidence: 0 } }, actor); extracted++;
  }
  const missing = await prisma.$queryRaw<{ id: string }[]>`
    SELECT p."id" FROM "LeadPipeline" p WHERE p."verifiedAt" IS NOT NULL
    AND p."stage" NOT IN ('closed_won','closed_lost','dismissed','do_not_contact','merged')
    AND NOT EXISTS (SELECT 1 FROM "PhoneContactability" c WHERE c."pipelineId"=p."id")
    AND NOT EXISTS (SELECT 1 FROM "AgentActionLog" a WHERE a."key"='B:auto:trace:' || p."id")
    ORDER BY p."createdAt" LIMIT 5`;
  for (const p of missing) {
    await executePlugin("B", { pipeline_id: p.id, response: { contract: "skiptrace-proposal.v1", idempotency_key: `auto:trace:${p.id}`, recommended: [{ pipeline_id: p.id, reason: "Verified property needs contact candidates; import an existing PropStream export. No paid lookup has been requested." }], estimated_cost_usd: 0, requires_approval: true } }, actor); traceProposals++;
  }
  const eligible = await prisma.leadPipeline.findMany({ where: { verifiedAt: { not: null }, leadId: { not: null }, mailingAddress: { not: null }, stage: { notIn: terminalStages }, notices: { none: { status: "not_in_latest_report" } }, touches: { none: { generatedBy: actor } } }, orderBy: { createdAt: "asc" }, take: 20 });
  for (const p of eligible) {
    const body = `Hello ${text(p.ownerName)},\n\nI'm Jared Tolley with Your KC Homes. If you would like to discuss selling ${text(p.propertyAddress)}, I would be glad to hear what you want to accomplish and explain how I can help. There is no obligation.\n\nJared Tolley\nYour KC Homes\nhttps://www.tolley.io/homes`;
    await executePlugin("C", { pipeline_id: p.id, response: { contract: "followup-draft.v1", idempotency_key: `auto:mail:${p.id}:${hash([p.ownerName, p.propertyAddress, p.mailingAddress]).slice(0, 16)}`, drafts: [{ channel: "mail", subject: null, body, rationale: "First-contact template for owner review; no contact made." }], needs_human_review: true } }, actor); drafts++;
  }
  const inbound = await prisma.$queryRaw<{ id: string; body: string; pipelineId: string }[]>`
    SELECT m."id",m."body",min(c."pipelineId") AS "pipelineId" FROM "SmsMessage" m
    JOIN "SmsConversation" s ON s."id"=m."conversationId"
    JOIN "PhoneContactability" c ON c."e164"=s."phoneNumber"
    JOIN "LeadPipeline" p ON p."id"=c."pipelineId"
    WHERE m."direction"='inbound' AND p."stage" NOT IN ('closed_won','closed_lost','dismissed','merged')
    AND NOT EXISTS (SELECT 1 FROM "AgentActionLog" a WHERE a."key"='D:auto:reply:' || m."id")
    GROUP BY m."id",m."body",m."createdAt" ORDER BY m."createdAt" LIMIT 30`;
  for (const m of inbound) {
    const stop = classifySmsKeyword(m.body) === "stop" || /\b(?:do not contact|don't contact|stop contacting|remove me)\b/i.test(m.body);
    const classification = stop ? "stop" : /\bwrong (?:number|person)\b/i.test(m.body) ? "wrong_person" : /\b(?:not now|later)\b/i.test(m.body) ? "not_now" : "unknown";
    await executePlugin("D", { pipeline_id: m.pipelineId, inbound_id: m.id, response: { contract: "reply-triage.v1", idempotency_key: `auto:reply:${m.id}`, classification, stop_detected: stop, suggested_reply_draft: null, suggested_next_stage: null } }, actor); replies++;
  }
  return { extracted, traceProposals, drafts, replies, mode: "deterministic evidence extraction and templates; no paid model calls", ownerOutreach: 0 };
}
