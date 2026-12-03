import type { PrismaClient } from "@prisma/client";
import { evaluate, type Outcome } from "./learning";

export const housingInquiry = { subsite: "housing", action: "ask_about_my_home" } as const;
export async function qualificationReport(db: PrismaClient) {
  const rows = await db.$queryRaw<Outcome[]>`
    SELECT a."createdAt", q."reviewedAt", q.qualified,
      CASE WHEN a.structured->>'timeline' IN ('asap','30_days','90_days','exploring')
           THEN a.structured->>'timeline' ELSE 'unspecified' END AS timeline
    FROM "HousingQualification" q JOIN "LeadAction" a ON a.id = q."actionId"
    WHERE a.subsite = ${housingInquiry.subsite} AND a.action = ${housingInquiry.action}`;
  return evaluate(rows);
}
