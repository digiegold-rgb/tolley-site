import {refreshResearch} from '@/lib/bob/store';
import {revalidateTag} from 'next/cache';
export const maxDuration=120;
export async function GET(request:Request){
 if(!process.env.CRON_SECRET||request.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)return Response.json({error:'Unauthorized'},{status:401});
 try{const result=await refreshResearch();revalidateTag('bob-research','max');return Response.json({ok:true,...result});}
 catch{console.error('Bob public permit refresh failed; previous snapshot retained');return Response.json({error:'Refresh failed; previous snapshot retained'},{status:503});}
}
