import { z } from "zod";
import type { LicenseVerifyResult } from "@/lib/leads/license-verify";

export const ROSTER_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export function normalizeName(value: string) {
  const parts = value.trim().split(",");
  const ordered = parts.length === 2 ? `${parts[1]} ${parts[0]}` : value;
  return ordered.normalize("NFKC").toLocaleUpperCase("en-US").replace(/[.'’]/g, "").replace(/\s+/g, " ").trim();
}
export const normalizeLicense = (value: string) => value.trim().toUpperCase();
export const normalizeEmail = (value: string) => value.trim().toLowerCase();
export const rosterRow = z.object({
  legal_name: z.string().trim().min(2).max(200),
  email: z.string().trim().pipe(z.email().max(254)).transform(normalizeEmail),
  license_state: z.enum(["MO", "KS"]),
  license_number: z.string().trim().regex(/^[A-Za-z0-9.-]{4,30}$/).transform(normalizeLicense),
  brokerage: z.string().trim().min(1).max(200),
  heartland_member_id: z.string().trim().max(100).default(""),
  heartland_status: z.enum(["active", "inactive", "unknown"]),
  email_type: z.enum(["individual", "shared", "unknown"]),
  last_updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
    const date = new Date(v); return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === v;
  }, "Use a real YYYY-MM-DD date"),
}).strict();
export const ROSTER_HEADERS = Object.keys(rosterRow.shape);
export type RosterRow = z.infer<typeof rosterRow>;
export type Candidate = {
  legalName: string; agentEmail: string; licenseState: string; licenseNumber: string;
  membershipStatus: string; emailType: string; lastUpdated: Date;
};
export function rosterMismatch(application: {legalName:string;agentEmail:string;licenseState:string;licenseNumber:string}, row: Candidate, emailMatches: number, now = new Date()): string | null {
  if (row.lastUpdated.getTime() > now.getTime() || now.getTime() - row.lastUpdated.getTime() > ROSTER_MAX_AGE_MS) return "roster_stale";
  if (row.membershipStatus !== "active") return "membership_not_active";
  if (row.emailType !== "individual" || emailMatches !== 1) return "email_not_unique_individual";
  if (normalizeName(application.legalName) !== normalizeName(row.legalName)) return "name_mismatch";
  if (normalizeEmail(application.agentEmail) !== row.agentEmail) return "email_mismatch";
  if (application.licenseState !== row.licenseState || normalizeLicense(application.licenseNumber) !== row.licenseNumber) return "license_mismatch";
  return null;
}
export function registryMismatch(result: LicenseVerifyResult, legalName: string, now = new Date()): string | null {
  if (result.status !== "verified") return result.status === "invalid" ? "license_not_active" : "registry_unavailable";
  if (!result.licenseeName || normalizeName(result.licenseeName) !== normalizeName(legalName)) return "registry_name_mismatch";
  if (result.expirationDate) {
    const expiry = new Date(result.expirationDate);
    if (!Number.isFinite(expiry.getTime()) || expiry.getTime() < now.getTime()) return "license_expiration_requires_review";
  }
  return null;
}
