import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

/** A reservation charges the maximum possible amount even after a timeout or failure. */
export async function reserveHousingSpend(service: string, operationId: string, maxCents: number): Promise<boolean> {
  if (!/^[a-z0-9-]{1,80}$/.test(service) || !operationId || operationId.length > 300 ||
      !Number.isSafeInteger(maxCents) || maxCents < 1 || maxCents > 10000) return false;
  const id = createHash("sha256").update(JSON.stringify([service, operationId])).digest("hex");
  return prisma.$transaction(async tx => {
    // One transaction lock for all housing services, even across calendar month boundaries.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(342694, 71000)`;
    const [{ month }] = await tx.$queryRaw<{ month: string }[]>`SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM') AS month`;
    const total = await tx.housingServiceSpend.aggregate({ where: { month }, _sum: { maxCents: true } });
    if ((total._sum.maxCents ?? 0) + maxCents > 10000) return false;
    return (await tx.housingServiceSpend.createMany({ data: [{ id, service, maxCents, month }], skipDuplicates: true })).count === 1;
  }, { isolationLevel: "ReadCommitted" });
}
