import { createHash } from "node:crypto";

export class PipelineError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}
export const hash = (value: unknown) => createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex");
export const terminalStages = ["closed_won", "closed_lost", "dismissed", "do_not_contact", "merged"];
export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const phone = digits.length === 10 ? `+1${digits}` : `+${digits}`;
  if (!/^\+1[2-9]\d{9}$/.test(phone)) throw new PipelineError("A valid US phone number is required", 400);
  return phone;
}
export function addressKey(value: string) {
  return value.toUpperCase().replace(/\b(NORTH|SOUTH|EAST|WEST|STREET|AVENUE|ROAD|DRIVE|BOULEVARD|LANE|COURT)\b/g,
    s => ({ NORTH:"N", SOUTH:"S", EAST:"E", WEST:"W", STREET:"ST", AVENUE:"AVE", ROAD:"RD", DRIVE:"DR", BOULEVARD:"BLVD", LANE:"LN", COURT:"CT" }[s]!))
    .replace(/[^A-Z0-9#]/g, "");
}
export function touchHash(t: { channel: string; recipient: string; subject: string | null; body: string }) {
  return hash([t.channel, t.recipient, t.subject, t.body]);
}
export type Scrub = {
  federalDnc: boolean | null; stateDnc: boolean | null; litigator: boolean | null;
  scrubbedAt: Date | null; registryAsOf: Date | null; scrubSource: string | null; scrubProof: string | null;
  consentSms: boolean; consentCall: boolean; consentProof: string | null; consentAt: Date | null;
};
export function contactability(s: Scrub | null, channel: string, optedOut: boolean, now = new Date()) {
  if (optedOut) return "Internal opt-out blocks contact";
  if (!s || [s.federalDnc, s.stateDnc, s.litigator].some(f => f !== false)) return "All registry checks must explicitly clear";
  const fresh = (d: Date | null) => d && d <= now && now.getTime() - d.getTime() <= 31 * 86400000;
  if (!fresh(s.scrubbedAt) || !fresh(s.registryAsOf) || !s.scrubSource || !s.scrubProof) return "Current scrub evidence and registry date are required";
  if (!(channel === "sms" ? s.consentSms : s.consentCall) || !s.consentProof || !s.consentAt || s.consentAt > now) return "Documented channel consent is required";
  return null;
}
export function scoreOpportunity(saleDate: Date | null, absentee: boolean | null, now = new Date()) {
  const days = saleDate ? Math.ceil((saleDate.getTime() - now.getTime()) / 86400000) : null;
  const urgency = days !== null && days >= 0 ? Math.max(0, 80 - days) : 0;
  return { score: Math.min(100, urgency + (absentee === true ? 20 : 0)), factors: { daysToSale: days, urgency, absentee } };
}
