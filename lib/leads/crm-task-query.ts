import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
export async function loadCrmTasks(subscriberId: string, where: Prisma.CrmTaskWhereInput = {}) {
    const tasks = await prisma.crmTask.findMany({
      where: { ...where, subscriberId },
      include: {
        Lead: {
          select: {
            id: true,
            ownerName: true,
            listing: { select: { address: true } },
          },
        },
        Client: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        Deal: {
          select: {
            id: true,
            title: true,
          },
        },
      },
      orderBy: { dueDate: "asc" },
    });

    // Serialize dates
    return tasks.map((t) => ({
      ...t,
      lead: t.Lead, client: t.Client, deal: t.Deal,
      dueDate: t.dueDate?.toISOString() ?? null,
      completedAt: t.completedAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));

}
