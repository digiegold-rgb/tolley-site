import { HousingFrame } from "@/components/housing/housing-frame";
import { notFound } from "next/navigation";
import { validateWdAdmin } from "@/lib/wd-auth";
import { prisma } from "@/lib/prisma";
import { workspaceSettings, costFields } from "@/lib/buyer-workspace";
export const dynamic="force-dynamic";
export const metadata={title:"Shared buyer comparisons | HQ",robots:{index:false,follow:false}};
type Row={userId:string;email:string|null;acceptedAt:Date;updatedAt:Date;settings:unknown};
export default async function SharedWorkspaces({searchParams}:{searchParams:Promise<{page?:string}>}) {
  if (!(await validateWdAdmin()).authed) notFound();
  const raw=Number((await searchParams).page ?? 1);
  const page=Number.isSafeInteger(raw) && raw>=1 && raw<=100000 ? raw : 1;
  const rows=await prisma.$queryRaw<Row[]>`SELECT w.*,u.email FROM "BuyerWorkspace" w JOIN "User" u ON w."userId"=u.id ORDER BY w."updatedAt" DESC, w."userId" LIMIT 26 OFFSET ${(page-1)*25}`;
  return <HousingFrame workspace="/hq/housing-workspaces"><main className="housing-container space-y-5 py-8 text-base"><h1 className="text-3xl font-semibold">Shared buyer comparisons</h1>
    {rows.length===0 && <p>No shared comparisons on this page.</p>}
    {rows.slice(0,25).map(row=>{const settings=workspaceSettings.parse(row.settings);return <section key={row.userId} className="housing-panel space-y-2">
      <h2 className="text-xl font-semibold">{row.email}</h2><p>Sharing accepted {row.acceptedAt.toLocaleString()} · Updated {row.updatedAt.toLocaleString()}</p>
      <ul>{settings.homes.map(h=><li key={h.mlsId}><a className="underline" href={"/housing/property/"+h.mlsId}>{h.mlsId}</a>
        <ul>{costFields.filter(([key])=>h.costs[key]!==undefined).map(([key,label])=><li key={key}>{label} · {h.costs[key]}</li>)}</ul></li>)}</ul>
      <p>Chosen destinations · {settings.destinations.join(" · ") || "None"}</p>{settings.route && <p>Travel preference · {settings.route.mode} · {settings.route.direction} · {settings.route.timing} {settings.route.time || "time unspecified"}</p>}</section>;})}
    <nav className="flex gap-4">{page>1 && <a href={"?page="+(page-1)}>Previous</a>}{rows.length>25 && <a href={"?page="+(page+1)}>Next</a>}</nav>
  </main></HousingFrame>;
}
