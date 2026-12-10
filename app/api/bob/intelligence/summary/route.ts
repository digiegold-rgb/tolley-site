import {readSummary,searchSchema} from '@/lib/property-intelligence/queries';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const county=new URL(request.url).searchParams.get('county')||undefined;
 if(!searchSchema.safeParse({county}).success)return Response.json({error:'Invalid county'},{status:400});
 return Response.json(await readSummary(county),{headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
}
