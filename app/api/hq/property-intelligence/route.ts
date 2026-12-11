import {ownerToolSession} from '@/lib/leads/owner-tool-auth';
import {ownerResearch,ownerSearch} from '@/lib/property-intelligence/owner-queries';
import {researchDB} from '@/lib/property-intelligence/db';
import {prisma} from '@/lib/prisma';
import {z} from 'zod';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','Vary':'Cookie'};
export async function GET(request:Request){
 const session=await ownerToolSession();if(!session)return Response.json({error:'Owner sign-in required'},{status:401,headers});
 const params=Object.fromEntries(new URL(request.url).searchParams);
 try{
  if(params.action==='saved')return Response.json({items:await prisma.$queryRaw`SELECT * FROM "PropertyResearchNote" WHERE "ownerId"=${session.user!.id} ORDER BY "updatedAt" DESC LIMIT 200`},{headers});
  const parsed=ownerSearch.safeParse(params);if(!parsed.success)return Response.json({error:'Invalid search'},{status:400,headers});
  return Response.json(await ownerResearch(parsed.data),{headers});
 }catch{return Response.json({error:'Research temporarily unavailable'},{status:503,headers});}
}
const note=z.object({propertyId:z.string().regex(/^\d{5}:.{1,300}$/),list:z.string().max(80).default('Watchlist'),note:z.string().max(8000).default('')}).strict();
export async function POST(request:Request){

 const origins=[new URL(request.url).origin,...[process.env.APP_URL,process.env.AUTH_URL].filter((v):v is string=>!!v).map(v=>new URL(v).origin)];
 if(!origins.includes(request.headers.get('origin')||''))return Response.json({error:'Same-origin request required'},{status:403,headers});
 const session=await ownerToolSession();if(!session)return Response.json({error:'Owner sign-in required'},{status:401,headers});
 if(Number(request.headers.get('content-length')||0)>20000)return Response.json({error:'Note too large'},{status:413,headers});
 const bodyInput=await request.json().catch(()=>null);
 if(bodyInput?.action==='review'){
  const review=z.object({action:z.literal('review'),listingId:z.string().max(200),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),propertyId:z.string().max(310).nullable(),decision:z.enum(['match','reject']),evidence:z.string().min(10).max(4000)}).strict().safeParse(bodyInput);
  if(!review.success)return Response.json({error:'Evidence and valid review required'},{status:400,headers});
  const r=review.data;
  const [listing]=await researchDB().$queryRaw<{fingerprint:string;candidates:string[]}[]>`SELECT fingerprint,candidates FROM intelligence.replica_listing WHERE id=${r.listingId} AND present`;
  if(!listing||listing.fingerprint!==r.fingerprint)return Response.json({error:'Identifiers changed; reload review'},{status:409,headers});
  if(r.decision==='match'&&(!r.propertyId||!listing.candidates.includes(r.propertyId)))return Response.json({error:'Select a candidate supported by the current crosswalk'},{status:400,headers});
  await prisma.$executeRaw`INSERT INTO "PropertyMatchReview"("ownerId","listingId",fingerprint,"propertyId",decision,evidence,"updatedAt") VALUES(${session.user!.id},${r.listingId},${r.fingerprint},${r.decision==='match'?r.propertyId:null},${r.decision},${r.evidence},now()) ON CONFLICT("ownerId","listingId") DO UPDATE SET fingerprint=excluded.fingerprint,"propertyId"=excluded."propertyId",decision=excluded.decision,evidence=excluded.evidence,"updatedAt"=now()`;
  return Response.json({saved:true,applies:'Next successful local replica check; changed identifiers invalidate this decision'},{headers});
 }
 const parsed=note.safeParse(bodyInput);if(!parsed.success)return Response.json({error:'Invalid note'},{status:400,headers});
 const {propertyId,list,note:body}=parsed.data;
 try{await prisma.$executeRaw`INSERT INTO "PropertyResearchNote"("ownerId","propertyId","list","note","updatedAt") VALUES(${session.user!.id},${propertyId},${list},${body},now()) ON CONFLICT("ownerId","propertyId") DO UPDATE SET "list"=excluded."list","note"=excluded."note","updatedAt"=now()`;return Response.json({saved:true},{headers});}
 catch{return Response.json({error:'Could not save note'},{status:503,headers});}
}
