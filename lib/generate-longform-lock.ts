import { prisma } from "./prisma";

/** Cross-process mutex only: work writes commit independently so submissions
 * survive a process crash. No paid provider call is retried by a transaction. */
export async function withLongformLock<T>(queueId: string, work: () => Promise<T>, timeoutMs = 240000): Promise<T> {
  return prisma.$transaction(async tx => {
    const [lock] = await tx.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${`generate:${queueId}`}, 0)) AS locked`;
    if (!lock?.locked) throw new Error("This video is being updated. Try again shortly.");
    return work();
  }, { maxWait: 5000, timeout: timeoutMs });
}
