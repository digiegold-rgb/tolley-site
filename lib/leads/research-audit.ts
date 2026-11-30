import { prisma } from "@/lib/prisma";
import { records, record } from "./property-evidence";
export async function researchAudit() {
  const [complete, other, groups] = await Promise.all([
    prisma.dossierJob.findMany({
      where: { status: { in: ["complete", "done"] } },
      orderBy: { updatedAt: "desc" },
      take: 20,
      include: { result: true },
    }),
    prisma.dossierJob.findMany({
      where: { status: { in: ["partial", "failed"] } },
      orderBy: { updatedAt: "desc" },
      take: 10,
      include: { result: true },
    }),
    prisma.dossierJob.groupBy({ by: ["status"], _count: true }),
  ]);
  const sample = [...complete, ...other];
  const sources: Record<
    string,
    { runs: number; completed: number; dated: number; latest: string | null }
  > = {};
  for (const row of sample)
    for (const [name, raw] of Object.entries(record(row.result?.pluginData))) {
      const p = record(raw),
        s = (sources[name] ??= {
          runs: 0,
          completed: 0,
          dated: 0,
          latest: null,
        });
      s.runs++;
      if (p.success) s.completed++;
      const dates = records(p.sources)
        .map((v) => v.fetchedAt)
        .filter(
          (v): v is string =>
            typeof v === "string" && Number.isFinite(Date.parse(v)),
        );
      if (dates.length) {
        s.dated++;
        for (const date of dates)
          if (!s.latest || Date.parse(date) > Date.parse(s.latest))
            s.latest = date;
      }
    }
  return {
    sample: sample.length,
    groups,
    ownerRecords: sample.filter((r) => records(r.result?.owners).length).length,
    phones: sample.filter((r) => records(r.result?.owners).some((o) => o.phone))
      .length,
    taxRecords: sample.filter((r) => records(r.result?.taxRecords).length)
      .length,
    deeds: sample.filter((r) => records(r.result?.deedHistory).length).length,
    sources,
  };
}
