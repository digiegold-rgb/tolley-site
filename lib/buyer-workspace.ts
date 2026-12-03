import { z } from "zod";
import { DEFAULT_MORTGAGE } from "./mortgage-calculator";

export const buyerHomeId = z.string().regex(/^HMS[A-Za-z0-9_-]{1,50}$/);
export const costFields = [
  ["price", "Purchase price ($)", 10000, 5000000],
  ["down", "Down payment (%)", 3, 100],
  ["rate", "Interest rate (%)", 0, 20],
  ["taxRate", "Annual property tax (%)", 0, 10],
  ["insurance", "Annual insurance ($)", 0, 100000],
  ["hoa", "Monthly HOA ($)", 0, 10000],
  ["pmiRate", "Annual PMI (%)", 0, 5],
  ["utilities", "Monthly utilities ($)", 0, 10000],
  ["maintenance", "Monthly maintenance ($)", 0, 10000],
  ["transportation", "Monthly transportation ($)", 0, 10000],
  ["closingRate", "Closing costs (%)", 0, 10],
] as const;
export type CostKey = typeof costFields[number][0];
export type CostOverrides = Partial<Record<CostKey, number>>;
const costs = z.partialRecord(z.enum(costFields.map(([key]) => key)), z.number().finite())
  .refine(values => costFields.every(([key,,min,max]) => values[key] === undefined || (values[key]! >= min && values[key]! <= max)));
export const travelModes = ["driving","transit","walking","bicycling"] as const;
export const routePreferences = z.object({
  mode: z.enum(travelModes),
  direction: z.enum(["outbound","return"]),
  timing: z.enum(["leave","arrive"]),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
}).strict();
export type RoutePreferences = z.infer<typeof routePreferences>;
export const defaultRoute:RoutePreferences = {mode:"driving",direction:"outbound",timing:"leave"};
export const extraCosts = ["utilities","maintenance","transportation"] as const;
export const workspaceSettings = z.object({
  homes: z.array(z.object({ mlsId: buyerHomeId, costs }).strict()).max(3)
    .refine(homes => new Set(homes.map(h => h.mlsId)).size === homes.length),
  route: routePreferences.optional(),
  destinations: z.array(z.string().trim().min(1).max(160)).max(4),
}).strict();
export type BuyerSettings = z.infer<typeof workspaceSettings>;
export const workspaceWrite = z.object({
  acceptedSharing: z.literal(true), revision: z.number().int().min(0).max(2147483646), settings: workspaceSettings,
}).strict();
export function estimateInputs(price: number, costs: CostOverrides) {
  return { ...DEFAULT_MORTGAGE, price, ...costs };
}
export function directions(origin: string, destination: string, route:RoutePreferences=defaultRoute) {
  return "https://www.google.com/maps/dir/?" + new URLSearchParams({api: "1", origin:route.direction==="return"?destination:origin, destination:route.direction==="return"?origin:destination, travelmode: route.mode});
}
