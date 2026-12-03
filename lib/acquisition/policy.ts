import { z } from "zod";
export const validAcquisitionEmail = (value: unknown) => z.email().max(254).safeParse(value).success;
export const CONSENT_TEXT = "Email me relevant KC property updates and seller guidance, up to twice a week. I can unsubscribe at any time.";
export const preferencesSchema = z.object({
  preferredContact: z.enum(["phone", "email"]).optional(),
  emailUpdates: z.boolean().default(false),
  budgetMax: z.number().positive().finite().max(100000000).optional(),
  minBeds: z.number().int().min(0).max(30).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.enum(["MO", "KS"]).optional(),
}).strict();
export function canFollowUp(input: { consent: boolean; confirmed: boolean; stopped: boolean; leadStatus: string; sentLastWeek: number }) {
  return input.consent && input.confirmed && !input.stopped && ["new", "acknowledged"].includes(input.leadStatus) && input.sentLastWeek < 2;
}
export function campaignUrl(channel: string, intent: "buy" | "sell", campaign: string) {
  const url = new URL(intent === "buy" ? "/housing/search" : "/housing/sell", "https://www.tolley.io");
  url.searchParams.set("utm_source", channel); url.searchParams.set("utm_medium", "organic_social"); url.searchParams.set("utm_campaign", campaign);
  return url.toString();
}
