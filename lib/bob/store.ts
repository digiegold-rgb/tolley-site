import 'server-only';
import {unstable_cache} from 'next/cache';
import {prisma} from '@/lib/prisma';
import {snapshotSchema,researchCandidates,PERMIT_SOURCE} from './research';
import areas from './areas.json';

async function json(url:string){
 const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw new Error('Public source unavailable');return r.json();
}
export async function refreshResearch(){
 const now=new Date();const start=new Date(now.getTime()-90*86400000).toISOString().slice(0,10);
 const query=new URLSearchParams({
 '$select':'permit_number,main_address_line1,main_parcel_number,issue_date,work_class',
 '$where':`permit_type = 'CPPU - Building (Residential)' AND issue_date >= '${start}T00:00:00' AND issue_date <= '${now.toISOString().slice(0,19)}' AND (work_class like '%Remodel%' OR work_class like '%Repair%' OR work_class like '%Addition%')`,
 '$order':'issue_date DESC,permit_number ASC','$limit':'500',
 });
 const [meta,rows]=await Promise.all([json('https://data.kcmo.org/api/views/w8jz-wjgn.json'),json('https://data.kcmo.org/resource/w8jz-wjgn.json?'+query)]);
 if(!Array.isArray(rows)||!meta.rowsUpdatedAt)throw new Error('Unexpected permit source');
 let prior:ReturnType<typeof snapshotSchema.parse>|null=null;
 try{const saved=await prisma.$queryRaw<{payload:unknown}[]>`SELECT payload FROM "BobResearchSnapshot" WHERE id='permits'`;const parsed=snapshotSchema.safeParse(saved[0]?.payload);if(parsed.success)prior=parsed.data;}catch{}
 const known=new Map((prior?.permits||[]).map(p=>[p.id,p]));
 const payload=snapshotSchema.parse({version:1,retrievedAt:now.toISOString(),sourceUpdatedAt:new Date(meta.rowsUpdatedAt*1000).toISOString(),windowStart:start,truncated:rows.length===500,
 permits:rows.filter(r=>r.main_address_line1&&r.permit_number&&r.issue_date).map(r=>({id:r.permit_number,address:r.main_address_line1,parcel:r.main_parcel_number||null,date:r.issue_date,work:r.work_class||'Residential alteration',city:'Kansas City',state:'MO',locationCheckedAt:known.get(r.permit_number)?.address===r.main_address_line1?known.get(r.permit_number)?.locationCheckedAt:null,location:known.get(r.permit_number)?.address===r.main_address_line1?known.get(r.permit_number)?.location:null}))});
 // Only public permit addresses go to Census. Bound requests and retry unmatched rows weekly.
 const missing=payload.permits.filter(p=>!p.location&&(!p.locationCheckedAt||now.getTime()-Date.parse(p.locationCheckedAt)>7*86400000)).slice(0,50);
 for(let i=0;i<missing.length;i+=5){await Promise.all(missing.slice(i,i+5).map(async p=>{
  p.locationCheckedAt=now.toISOString();
  try{
   const query=new URLSearchParams({address:p.address+', Kansas City, MO',benchmark:'Public_AR_Current',format:'json'});
   const r=await fetch('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?'+query,{cache:'no-store',signal:AbortSignal.timeout(5000)});
   if(!r.ok)return;const data=await r.json();const matches=data.result?.addressMatches;
   if(!Array.isArray(matches)||matches.length!==1)return;
   const {x:lng,y:lat}=matches[0].coordinates||{};
   if(Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=37&&lat<=41&&lng>=-97&&lng<=-92)p.location={lat,lng};
  }catch{/* Keep the record; never invent a coordinate. */}
 }));}
 await prisma.$executeRaw`INSERT INTO "BobResearchSnapshot" (id,payload,"updatedAt") VALUES ('permits',${JSON.stringify(payload)}::jsonb,NOW()) ON CONFLICT (id) DO UPDATE SET payload=EXCLUDED.payload,"updatedAt"=NOW()`;
 return {count:payload.permits.length,retrievedAt:payload.retrievedAt};
}
export const readResearch=unstable_cache(async()=>{
 let snapshot:null|ReturnType<typeof snapshotSchema.parse>=null;
 let listingCheckAt:string|null=null;
 let listingRows:{address:string;city:string|null;state:string|null;status:string}[]=[];
 try{
  const rows=await prisma.$queryRaw<{payload:unknown}[]>`SELECT payload FROM "BobResearchSnapshot" WHERE id='permits'`;
  const parsed=snapshotSchema.safeParse(rows[0]?.payload);if(parsed.success)snapshot=parsed.data;
 }catch{/* Unavailable cache must not break the calculator. */}
 try{
  // Local replica only. This never calls MLS GRID or publishes listing fields.
  const feed=await prisma.publicPropertyFeed.findUnique({where:{id:'heartland'}});
  listingCheckAt=feed?.checkedAt.toISOString()||null;
  listingRows=await prisma.listing.findMany({where:{state:'MO',city:{equals:'Kansas City',mode:'insensitive'},status:{in:['Active','Pending','Active Under Contract','Coming Soon','Hold']}},select:{address:true,city:true,state:true,status:true},take:20000});
 }catch{/* No match never establishes off-market status. */}
 return {areas,permitSource:PERMIT_SOURCE,snapshot:snapshot?{...snapshot,permits:researchCandidates(snapshot.permits,listingRows)}:null,listingCheckAt,
 coverage:{permits:'Kansas City, Missouri only; residential remodel, repair and addition permits in the last 90 days.',ownership:'LLC and rental ownership are not yet verified. No parcel inventory is connected.',listing:'Known active, pending, coming-soon and held matches are omitted using the local cache. Remaining addresses have unverified listing status.',mortgages:'Mortgage balances, releases, missed payments and owner sale intentions are not available.'}};
},['bob-public-research-v1'],{revalidate:300,tags:['bob-research']});
export type Research=Awaited<ReturnType<typeof readResearch>>;
