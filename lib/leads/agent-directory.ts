import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
export type DirectoryMember = { id:string; name:string; email:string; phone:string; officePhone:string; license:string; officeId:string; brokerage:string; mlsId:string; status:string; modified:string };
export async function readDirectory(input: {q?:string; status?:string; brokerage?:string; page?:string}) {
 const q=(input.q||"").trim().slice(0,150).toLowerCase();
 const status=input.status==="all"?"":input.status==="inactive"?"inactive":"Active";
 const brokerage=(input.brokerage||"").slice(0,200);
 const page=Math.max(1,Math.min(10000,Number.parseInt(input.page||"1")||1));
 const pattern="%"+q.replace(/[\\%_]/g,"\\$&")+"%";
 const condition=Prisma.sql`search LIKE ${pattern} AND (${status}='' OR (${status}='inactive' AND status<>'Active') OR status=${status}) AND (${brokerage}='' OR brokerage=${brokerage})`;
 const [rows,counts,offices,sync]=await prisma.$transaction([
 prisma.$queryRaw<{payload:DirectoryMember}[]>(Prisma.sql`SELECT payload FROM "MlsDirectoryMember" WHERE ${condition} ORDER BY payload->>'name',id LIMIT 50 OFFSET ${(page-1)*50}`),
 prisma.$queryRaw<{count:number}[]>(Prisma.sql`SELECT count(*)::int AS count FROM "MlsDirectoryMember" WHERE ${condition}`),
 prisma.$queryRaw<{brokerage:string}[]>`SELECT DISTINCT brokerage FROM "MlsDirectoryMember" WHERE brokerage<>'' ORDER BY brokerage`,
 prisma.$queryRaw<{checkedAt:Date|null;publishedAt:Date|null;error:string|null}[]>`SELECT "checkedAt","publishedAt",error FROM "MlsDirectorySync" WHERE id='heartland'`
 ]);
 return {members:rows.map(r=>r.payload),total:counts[0].count,offices:offices.map(o=>o.brokerage),sync:sync[0]||null,page};
}
