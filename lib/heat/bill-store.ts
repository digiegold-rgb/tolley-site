import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { calibration, compareBill, makeForecast, type BillForecast, type BillInput, type BillsView, type GasBill, type GasDay } from "./bills";

let ready: Promise<void> | null = null;
export function ensureBillTables() {
  return ready ??= prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(729113)`;
    await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "HeatBillForecast" ("month" TEXT PRIMARY KEY, "payload" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "HeatGasBill" ("id" TEXT PRIMARY KEY, "start" TEXT NOT NULL, "end" TEXT NOT NULL, "amount" DOUBLE PRECISION NOT NULL, "usage" DOUBLE PRECISION, "unit" TEXT NOT NULL, "fileName" TEXT NOT NULL, "mime" TEXT NOT NULL, "file" BYTEA NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  }).catch(e => { ready = null; throw e; });
}

async function readInputs() {
  await ensureBillTables();
  const [rows, bills] = await Promise.all([
    // Latest revision per calendar day, including late/backfilled daily reports.
    prisma.$queryRaw<{ daily: Record<string, unknown> }[]>`SELECT DISTINCT ON ("payload"->'daily'->>'date') "payload"->'daily' AS daily FROM "HeatDecision" WHERE "kind" = 'daily_model' AND "payload"->'daily'->>'date' IS NOT NULL ORDER BY "payload"->'daily'->>'date', "ts" DESC`,
    prisma.$queryRaw<(Omit<GasBill,"createdAt"> & { createdAt: Date })[]>`SELECT "id", "start", "end", "amount", "usage", "unit", "fileName", "createdAt" FROM "HeatGasBill" ORDER BY "end" DESC`,
  ]);
  const days: GasDay[] = rows.flatMap(({daily:d}) => typeof d.date === "string" && typeof d.coverage_h === "number" && typeof d.gas_usd_low === "number" && typeof d.gas_usd_high === "number" ? [{date:d.date, coverage:d.coverage_h, low:d.gas_usd_low, high:d.gas_usd_high}] : []);
  return { days, bills: bills.map(b => ({ ...b, createdAt: b.createdAt.toISOString() })) };
}

export async function saveMonthlyGuess(now = new Date()) {
  await ensureBillTables();
  const month = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Chicago",year:"numeric",month:"2-digit"}).format(now);
  const existing = await prisma.$queryRaw<{month:string}[]>`SELECT "month" FROM "HeatBillForecast" WHERE "month"=${month}`;
  if (existing.length) return;
  const { days, bills } = await readInputs();
  const forecast = makeForecast(days, bills, now);
  if (forecast) await prisma.$executeRaw`INSERT INTO "HeatBillForecast" ("month", "payload", "createdAt") VALUES (${forecast.month}, ${JSON.stringify(forecast)}::jsonb, ${now}) ON CONFLICT ("month") DO NOTHING`;
}

export async function loadBillsView(): Promise<BillsView> {
  const {days,bills} = await readInputs();
  const history = (await prisma.$queryRaw<{payload:BillForecast}[]>`SELECT "payload" FROM "HeatBillForecast" ORDER BY "month" DESC`).map(r => r.payload);
  const outlook = makeForecast(days,bills);
  const month = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Chicago",year:"numeric",month:"2-digit"}).format(new Date());
  return { forecast: history.find(f => f.month === month) ?? null, outlook, history,
    bills: bills.map(b => ({...b, comparison:compareBill(b,history)})), calibration:calibration(days,bills) };
}

export type BillFile = { name: string; mime: string; bytes: Buffer };
export async function saveBill(input: BillInput, file: BillFile | null, id?: string) {
  await ensureBillTables();
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(729114)`;
    const existing = id ? await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "HeatGasBill" WHERE "id"=${id}` : [];
    if (id && !existing.length) throw new Error("Bill not found.");
    const overlap = await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "HeatGasBill" WHERE "start" <= ${input.end} AND "end" >= ${input.start} AND "id" <> ${id ?? ""} LIMIT 1`;
    if (overlap.length) throw new Error("These dates overlap a saved bill. Use Edit on that bill.");
    if (id) {
      await tx.$executeRaw`UPDATE "HeatGasBill" SET "start"=${input.start}, "end"=${input.end}, "amount"=${input.amount}, "usage"=${input.usage}, "unit"=${input.unit}, "updatedAt"=NOW() WHERE "id"=${id}`;
      if (file) await tx.$executeRaw`UPDATE "HeatGasBill" SET "fileName"=${file.name}, "mime"=${file.mime}, "file"=${file.bytes} WHERE "id"=${id}`;
      return id;
    }
    if (!file) throw new Error("Choose a bill PDF or photo.");
    const key = randomUUID();
    await tx.$executeRaw`INSERT INTO "HeatGasBill" ("id","start","end","amount","usage","unit","fileName","mime","file") VALUES (${key},${input.start},${input.end},${input.amount},${input.usage},${input.unit},${file.name},${file.mime},${file.bytes})`;
    return key;
  });
}

export async function readBillFile(id: string) {
  await ensureBillTables();
  return (await prisma.$queryRaw<{mime:string; file:Uint8Array}[]>`SELECT "mime", "file" FROM "HeatGasBill" WHERE "id"=${id} LIMIT 1`)[0] ?? null;
}
