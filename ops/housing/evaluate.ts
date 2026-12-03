import { PrismaClient } from "@prisma/client";
import { qualificationReport } from "../../lib/housing-intelligence/outcomes";
const db = new PrismaClient();
qualificationReport(db).then(report => console.log(JSON.stringify(report, null, 2)))
  .catch(() => { console.error("Housing qualification evaluation could not read its database."); process.exitCode = 1; })
  .finally(() => db.$disconnect());
