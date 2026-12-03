import { z } from "zod";

const rateSchema = z.object({
  as_of: z.iso.date(),
  value: z.number().finite().positive().max(100),
  prev: z.number().finite().positive().max(100).nullable().catch(null),
});

export function mortgageBenchmark(pulse: unknown, now = Date.now()) {
  const parsed = z.object({ national: z.object({ mortgage_30y: rateSchema }) }).safeParse(pulse);
  if (!parsed.success) return null;
  const rate = parsed.data.national.mortgage_30y;
  const age = now - Date.parse(rate.as_of);
  if (age < 0) return null;
  const change = rate.prev === null ? null : Math.round((rate.value - rate.prev) * 100) / 100;
  return { ...rate, change, isStale: age > 14 * 86400000 };
}
