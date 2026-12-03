import { z } from "zod";
import bundled from "./housing-intelligence/city-market.json";
import { housingAreas } from "./housing-area";

export const CITY_MARKET_ATTRIBUTION = "Data Provided by Zillow Group";
export const CITY_MARKET_SOURCE = "https://www.zillow.com/research/data/";
export const CITY_MARKET_METRICS = {
  medianListPrice: "Median asking price of homes listed for sale in the city.",
  activeListings: "Unique listings active at any point in the month.",
  medianDaysToPending: "Median days from initial listing to pending status.",
} as const;
const metricFields = {medianListPrice:"mlp", activeListings:"invt_fs", medianDaysToPending:"med_doz_pending"} as const;
const metric = z.number().int().nonnegative().max(1000000000).nullable();
const values = z.object({medianListPrice:metric, activeListings:metric, medianDaysToPending:metric}).strict();
const city = values.extend({ city:z.string(), state:z.enum(["KS","MO"]), regionId:z.string().regex(/^\d+$/), previous:values }).strict();
function source(key: keyof typeof metricFields) {
  const prefix = metricFields[key];
  return z.object({
    url:z.literal(`https://files.zillowstatic.com/research/public_csvs/${prefix}/City_${prefix}_uc_sfrcondo_month.csv`),
    etag:z.string().min(1).max(200).nullable(), lastModified:z.string().refine(s=>Number.isFinite(Date.parse(s))).nullable(),
    sha256:z.string().regex(/^[0-9a-f]{64}$/),
  }).strict();
}
export const cityMarketSchema = z.object({
  periodStart:z.iso.date(), periodEnd:z.iso.date(), fetchedAt:z.iso.datetime({offset:true}),
  sources:z.object({medianListPrice:source("medianListPrice"),activeListings:source("activeListings"),medianDaysToPending:source("medianDaysToPending")}).strict(),
  cities:z.array(city).length(housingAreas.length),
}).strict().superRefine((snapshot,ctx)=>{
  const actual = new Set(snapshot.cities.map(c=>c.city+"|"+c.state));
  if (housingAreas.some(a=>!actual.has(a.name+"|"+a.state))) ctx.addIssue({code:"custom",message:"Incomplete or ambiguous city coverage"});
  const end = new Date(snapshot.periodEnd+"T00:00:00Z");
  const next = new Date(end.getTime()+86400000);
  if (snapshot.periodStart!==snapshot.periodEnd.slice(0,8)+"01" || next.getUTCDate()!==1 ||
      Date.parse(snapshot.fetchedAt)<end.getTime() || snapshot.cities.some(c=>Object.keys(metricFields).every(k=>c[k as keyof typeof metricFields]===null))) {
    ctx.addIssue({code:"custom",message:"Invalid city reporting period or absent measurements"});
  }
});
export type CityMarketSnapshot = z.infer<typeof cityMarketSchema>;
export const bundledCityMarket = cityMarketSchema.parse(bundled);
export function cityMarketIsStale(periodEnd: string, now = Date.now()) {
  return now - Date.parse(periodEnd+"T23:59:59Z") > 90*86400000;
}
export function getCityMarket(cityName:string, state:string, snapshot:CityMarketSnapshot=bundledCityMarket) {
  const city = snapshot.cities.find(c=>c.city===cityName && c.state===state);
  if (!city) return null;
  const modified = Object.values(snapshot.sources).flatMap(s=>s.lastModified ? [Date.parse(s.lastModified)] : []);
  return { ...city, periodStart:snapshot.periodStart, periodEnd:snapshot.periodEnd, fetchedAt:snapshot.fetchedAt,
    sourceLastModified:modified.length === 3 ? new Date(Math.max(...modified)).toISOString() : null, isStale:cityMarketIsStale(snapshot.periodEnd), sourceName:CITY_MARKET_ATTRIBUTION, sourceUrl:CITY_MARKET_SOURCE };
}
