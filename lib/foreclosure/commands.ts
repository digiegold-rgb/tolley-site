import { z } from "zod";
const text = z.string().trim().min(1).max(1000);
const id = text.max(200);
const date = z.iso.datetime({ offset: true });
const cents = z.number().int().nonnegative().max(1000000000);
const base = { key: id };
const pipeline = { ...base, pipelineId: id };
export const commandSchema = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("intake"), source: z.enum(["manual", "mopublicnotices", "molw_daily_record", "jocogov_sheriff", "wycokck_sheriff"]), sourceUrl: z.url().max(2000), state: z.enum(["MO","KS"]), county: z.enum(["Jackson","Clay","Platte","Johnson","Wyandotte"]), rawText: z.string().min(20).max(150000) }).strict(),
  z.object({ ...base, action: z.literal("import_growth"), growthLeadId: id }).strict(),
  z.object({ ...pipeline, action: z.literal("edit_task"), taskId: id, label: text, dueAt: date.nullable() }).strict(),
  z.object({ ...base, action: z.literal("signal"), sourceType: z.enum(["probate", "distress"]), sourceId: id, business: z.enum(["your_kc_homes","estate_sales","cleanouts"]) }).strict(),
  z.object({ ...pipeline, action: z.literal("accept_extraction"), eventId: id }).strict(),
  z.object({ ...pipeline, action: z.literal("enrich"), ownerName: text, propertyAddress: text, mailingAddress: text.nullable(), parcelKey: text, sourceUrl: z.url(), livingContactVerified: z.literal(true), business: z.enum(["your_kc_homes","estate_sales","cleanouts"]) }).strict(),
  z.object({ ...pipeline, action: z.literal("email_permission"), email: z.email(), consent: z.boolean(), unsubscribed: z.boolean(), proof: text }).strict(),
  z.object({ ...pipeline, action: z.literal("phone"), phone: text }).strict(),
  z.object({ ...pipeline, action: z.literal("scrub"), phone: text, federalDnc: z.boolean(), stateDnc: z.boolean(), litigator: z.boolean(), scrubbedAt: date, registryAsOf: date, scrubSource: text, scrubProof: text }).strict(),
  z.object({ ...pipeline, action: z.literal("consent"), phone: text, sms: z.boolean(), call: z.boolean(), proof: text, at: date }).strict(),
  z.object({ ...pipeline, action: z.literal("promote") }).strict(),
  z.object({ ...pipeline, action: z.literal("draft"), channel: z.enum(["sms","email","mail","call","newsletter","social_post"]), recipient: text, subject: text.nullable().default(null), body: z.string().trim().min(1).max(12000) }).strict(),
  z.object({ ...pipeline, action: z.literal("edit_touch"), touchId: id, recipient: text, subject: text.nullable(), body: z.string().trim().min(1).max(12000) }).strict(),
  z.object({ ...pipeline, action: z.enum(["approve_touch","discard_touch"]), touchId: id }).strict(),
  z.object({ ...pipeline, action: z.literal("record_delivery"), touchId: id, evidence: text }).strict(),
  z.object({ ...pipeline, action: z.literal("appointment"), at: date, kind: z.enum(["listing_consult","estate_walkthrough","cleanout_quote"]), outcome: text.optional() }).strict(),
  z.object({ ...pipeline, action: z.literal("contract"), kind: text, version: text, documentRef: text, signedAt: date.optional() }).strict(),
  z.object({ ...pipeline, action: z.literal("checklist"), label: text, dueAt: date.nullable() }).strict(),
  z.object({ ...pipeline, action: z.enum(["confirm_task","complete_task"]), taskId: id }).strict(),
  z.object({ ...pipeline, action: z.literal("receipt"), receiptRef: text, amountCents: cents.positive(), collectedAt: date }).strict(),
  z.object({ ...pipeline, action: z.literal("close"), outcome: z.enum(["closed_won","closed_lost"]), reason: text.optional() }).strict(),
  z.object({ ...pipeline, action: z.enum(["replied","dismiss","do_not_contact"]), reason: text }).strict(),
  z.object({ ...pipeline, action: z.literal("trace_request"), vendor: text, count: z.number().int().min(1).max(5), maxCostCents: cents }).strict(),
  z.object({ ...pipeline, action: z.literal("trace_approve"), traceId: id }).strict(),
  z.object({ ...pipeline, action: z.literal("trace_import"), traceId: id, actualCostCents: cents, vendorRef: text, phones: z.array(text).max(20) }).strict(),
]);
export type Command = z.infer<typeof commandSchema>;
