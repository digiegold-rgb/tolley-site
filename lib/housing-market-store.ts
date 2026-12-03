import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { bundledCityMarket, cityMarketSchema } from "./housing-market";

export const loadCityMarketSnapshot = unstable_cache(async () => {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    // The bundled, dated release keeps the first visit useful during a slow DB connection.
    const row = await Promise.race([
      prisma.housingSparkHealth.findUnique({where:{id:"city-market-zillow"},select:{snapshot:true}}),
      new Promise<null>(resolve=>{timeout=setTimeout(()=>resolve(null),1200);}),
    ]);
    const parsed = cityMarketSchema.safeParse(row?.snapshot);
    if (parsed.success && (parsed.data.periodEnd > bundledCityMarket.periodEnd ||
        (parsed.data.periodEnd === bundledCityMarket.periodEnd && Date.parse(parsed.data.fetchedAt) >= Date.parse(bundledCityMarket.fetchedAt)))) return parsed.data;
  } catch (e) { console.warn("[housing-market] using bundled snapshot",e instanceof Error ? e.name : "database unavailable"); }
  finally { if (timeout) clearTimeout(timeout); }
  return bundledCityMarket;
}, ["housing-market-zillow-v1"], { revalidate:1800 });
