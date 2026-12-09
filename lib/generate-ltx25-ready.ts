import { prisma } from "./prisma";
import { LTX25_HEARTBEAT } from "./generate-ltx25";

export async function ltx25Ready() {
  if (process.env.GENERATE_LTX25_ENABLED !== "1") return false;
  const row = await prisma.generateJob.findUnique({ where: { id: LTX25_HEARTBEAT }, select: { status: true, updatedAt: true } });
  return Boolean(row?.status === "done" && Date.now() - row.updatedAt.getTime() < 300000);
}
