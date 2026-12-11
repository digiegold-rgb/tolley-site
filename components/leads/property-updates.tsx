import Link from 'next/link';
import {prisma} from '@/lib/prisma';
import {researchFeatureEnabled} from '@/lib/leads/property-research-access';
export default async function PropertyUpdates({subscriberId}:{subscriberId:string}){
 try{if(!await researchFeatureEnabled())return null;const [r]=await prisma.$queryRaw<{count:number}[]>`SELECT count(*)::int count FROM "PropertyResearchEvent" WHERE "subscriberId"=${subscriberId} AND "createdAt">now()-interval '24 hours'`;
 return <aside className="m-4 rounded-xl border border-sky-400/30 p-4"><Link className="text-sky-300 underline" href="/leads/tools/property-intelligence">Property intelligence →</Link><p className="mt-2 text-sm text-white/65">{r.count} saved-search updates in the last 24 hours. Review evidence and choose what becomes an opportunity.</p></aside>;}catch{return null;}
}
