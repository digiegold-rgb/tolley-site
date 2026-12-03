import { z } from "zod";

export const PROPERTY_BASE = "https://www.tolley.io";
export const PROPERTY_MAX_AGE_MS = 30 * 60 * 1000;
export const PROPERTY_SOURCE = "Heartland MLS as distributed by MLS GRID";
export const PROPERTY_NOTICE = "For personal, non-commercial use by consumers interested in purchasing real estate. Information is deemed reliable but not guaranteed; independently verify all facts. Listings may be held by brokerage firms other than United Real Estate Kansas City. No bulk extraction, redistribution, or model training.";

const text = z.string().trim().min(1).max(240);
const nullableNumber = z.number().finite().nonnegative().nullable();
export const PublicPropertySchema = z.object({
  mlsId: z.string().regex(/^HMS[A-Za-z0-9_-]{1,50}$/),
  status: z.enum(["Active", "Active Under Contract", "Pending"]),
  address: text, city: text, state: z.enum(["MO", "KS"]), zip: z.string().regex(/^\d{5}(?:-\d{4})?$/),
  price: z.number().positive().finite(), beds: nullableNumber, baths: nullableNumber, sqft: nullableNumber,
  propertyType: z.literal("Residential"), propertySubType: text.nullable(),
  listingOffice: text, listingAgent: text, attributionContact: text,
  sourceModifiedAt: z.string().datetime(),
}).strict();
export type PublicProperty = z.infer<typeof PublicPropertySchema>;

/** Positive allowlist; never spread a raw MLS row or a private Listing/Lead. */
export function projectPublicProperty(raw: Record<string, unknown>): PublicProperty | null {
  if (raw.OriginatingSystemName !== "hmls" || raw.MlgCanView !== true ||
      !Array.isArray(raw.MlgCanUse) || !raw.MlgCanUse.includes("IDX") ||
      raw.InternetEntireListingDisplayYN !== true || raw.InternetAddressDisplayYN !== true) return null;
  if (raw.PropertyType !== "Residential" || !["Active", "Active Under Contract", "Pending"].includes(String(raw.StandardStatus))) return null;
  const string = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;
  const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  if (!raw.StreetNumber || !raw.StreetName) return null;
  const full = number(raw.BathroomsFull), half = number(raw.BathroomsHalf);
  const result = PublicPropertySchema.safeParse({
    mlsId: raw.ListingId, status: raw.StandardStatus,
    address: [raw.StreetNumber, raw.StreetDirPrefix, raw.StreetName, raw.StreetSuffix, raw.StreetDirSuffix, raw.UnitNumber].filter(v => typeof v === "string" || typeof v === "number").join(" ").replace(/\s+/g, " ").trim(),
    city: raw.City, state: raw.StateOrProvince, zip: raw.PostalCode,
    price: raw.ListPrice, beds: number(raw.BedroomsTotal),
    baths: full !== null && half !== null ? full + half * 0.5 : number(raw.BathroomsTotalInteger),
    sqft: number(raw.LivingArea) ?? number(raw.LivingAreaTotal) ?? number(raw.AboveGradeFinishedArea),
    propertyType: raw.PropertyType, propertySubType: string(raw.PropertySubType),
    listingOffice: string(raw.ListOfficeName), listingAgent: string(raw.ListAgentFullName),
    attributionContact: string(raw.AttributionContact), sourceModifiedAt: raw.ModificationTimestamp,
  });
  return result.success ? result.data : null;
}

export const PropertySearchSchema = z.object({
  query: z.string().trim().max(120).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  state: z.enum(["MO", "KS"]).optional(),
  zip: z.string().regex(/^\d{5}$/).optional(),
  minPrice: z.coerce.number().finite().min(0).max(100_000_000).optional(),
  maxPrice: z.coerce.number().finite().min(1).max(100_000_000).optional(),
  minBeds: z.coerce.number().int().min(0).max(20).optional(),
  status: z.enum(["Active", "Active Under Contract", "Pending"]).optional(),
}).strict().refine(v => !!v.city || !!v.zip || normalizePropertyText(v.query || "").length >= 3, "Enter a city, ZIP, address, or MLS number.")
  .refine(v => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, "Minimum price must not exceed maximum price.");
export type PropertySearch = z.infer<typeof PropertySearchSchema>;
export const PropertyLookupSchema = z.object({
  mlsId: z.string().regex(/^HMS[A-Za-z0-9_-]{1,50}$/).optional(),
  address: z.string().trim().min(5).max(120).optional(),
  city: z.string().trim().min(2).max(80).optional(), state: z.enum(["MO", "KS"]).optional(),
}).strict().refine(v => !!v.mlsId !== !!v.address, "Provide exactly one MLS number or address.");
export type PropertyLookup = z.infer<typeof PropertyLookupSchema>;
export function normalizePropertyText(s: string) { return s.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
export function propertyUrl(id: string) { return `${PROPERTY_BASE}/housing/property/${encodeURIComponent(id)}`; }
export function isFreshPropertyFeed(value: Date | string, clock = Date.now()) {
  const age = clock - new Date(value).getTime();
  return Number.isFinite(age) && age >= -60_000 && age < PROPERTY_MAX_AGE_MS;
}
export function propertyView(p: PublicProperty, checkedAt: string) {
  // Revalidate at read time too: accidental additions to storage cannot leak.
  const facts = PublicPropertySchema.parse(p);
  return { ...facts, source: PROPERTY_SOURCE, checkedAt, url: propertyUrl(facts.mlsId),
    unavailableFields: ["originalListPrice", "daysOnMarket", "priceHistory"],
    attribution: `Listed by ${facts.listingOffice}${facts.listingAgent ? ` · ${facts.listingAgent}` : ""}${facts.attributionContact ? ` · ${facts.attributionContact}` : ""}`,
  };
}
