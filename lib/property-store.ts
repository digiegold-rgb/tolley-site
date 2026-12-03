import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PublicPropertySchema, PropertySearchSchema, PropertyLookupSchema, isFreshPropertyFeed, normalizePropertyText, propertyView, PROPERTY_NOTICE, type PropertySearch, type PropertyLookup } from "@/lib/property-public";

export class PropertyError extends Error {
  constructor(public code: string, public status = 503) { super(code); }
}
export function publicPropertiesEnabled() { return process.env.PROPERTY_PUBLIC_ENABLED === "1"; }
export function propertyAgentsEnabled() { return publicPropertiesEnabled() && process.env.PROPERTY_AI_ENABLED === "1"; }

async function select(where: Prisma.Sql, take: number) {
  if (!publicPropertiesEnabled()) throw new PropertyError("property_search_not_enabled");
  return prisma.$transaction(async tx => {
    const feeds = await tx.$queryRaw<Array<{ checkedAt: Date; available: boolean }>>`SELECT "checkedAt", "available" FROM "PublicPropertyFeed" WHERE id='heartland'`;
    const feed = feeds[0];
    if (!feed?.available || !isFreshPropertyFeed(feed.checkedAt)) throw new PropertyError("property_feed_unavailable");
    const rows = await tx.$queryRaw<Array<{ payload: unknown }>>(Prisma.sql`SELECT payload FROM "PublicProperty" WHERE ${where} ORDER BY "sourceModifiedAt" DESC, "mlsId" ASC LIMIT ${take}`);
    const checkedAt = feed.checkedAt.toISOString();
    return { checkedAt, properties: rows.map(r => propertyView(PublicPropertySchema.parse(r.payload), checkedAt)), notice: PROPERTY_NOTICE };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 10_000 });
}

export async function searchPublicProperties(input: PropertySearch) {
  const parsed = PropertySearchSchema.safeParse(input);
  if (!parsed.success) throw new PropertyError("invalid_property_search", 400);
  const q = parsed.data, clauses: Prisma.Sql[] = [Prisma.sql`true`];
  if (q.city) clauses.push(Prisma.sql`"citySearch"=${normalizePropertyText(q.city)}`);
  if (q.state) clauses.push(Prisma.sql`"state"=${q.state}`);
  if (q.zip) clauses.push(Prisma.sql`LEFT("zip",5)=${q.zip}`);
  if (q.status) clauses.push(Prisma.sql`"status"=${q.status}`);
  if (q.minPrice !== undefined) clauses.push(Prisma.sql`"price">=${q.minPrice}`);
  if (q.maxPrice !== undefined) clauses.push(Prisma.sql`"price"<=${q.maxPrice}`);
  if (q.minBeds !== undefined) clauses.push(Prisma.sql`"beds">=${q.minBeds}`);
  if (q.query) {
    const normalized = normalizePropertyText(q.query);
    clauses.push(Prisma.sql`("addressSearch" LIKE ${`%${normalized}%`} OR "citySearch"=${normalized} OR LEFT("zip",5)=${normalized} OR LOWER("mlsId")=${normalized})`);
  }
  const result = await select(Prisma.join(clauses," AND "),21);
  return { ...result, properties: result.properties.slice(0,20), moreMatches: result.properties.length > 20,
    nextStep: result.properties.length > 20 ? "Narrow your city, ZIP, price, or bedroom criteria." : null };
}

export async function getPublicProperty(input: PropertyLookup) {
  const parsed = PropertyLookupSchema.safeParse(input);
  if (!parsed.success) throw new PropertyError("invalid_property_lookup",400);
  const q = parsed.data, clauses: Prisma.Sql[] = [];
  if (q.mlsId) clauses.push(Prisma.sql`"mlsId"=${q.mlsId}`);
  else clauses.push(Prisma.sql`"addressSearch"=${normalizePropertyText(q.address!)}`);
  if (q.city) clauses.push(Prisma.sql`"citySearch"=${normalizePropertyText(q.city)}`);
  if (q.state) clauses.push(Prisma.sql`"state"=${q.state}`);
  const result = await select(Prisma.join(clauses," AND "),21);
  return { ...result, properties: result.properties.slice(0,20),
    outcome: result.properties.length === 1 ? "matched" : result.properties.length ? "ambiguous" : "not_available",
    instruction: result.properties.length > 1 ? "Ask the user for a city, state or MLS number; do not select a property for them." : result.properties.length === 0 ? "No currently displayable match. This does not establish that the property is off market." : null };
}
