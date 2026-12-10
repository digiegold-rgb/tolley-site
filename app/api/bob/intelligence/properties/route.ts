import {auth} from '@/auth';
import {searchProperties,searchSchema} from '@/lib/property-intelligence/queries';
import {enabled} from '@/lib/property-intelligence/db';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','Vary':'Cookie'};
export async function GET(request:Request){
 const session=await auth();if(!session?.user?.id)return Response.json({error:'Free sign-in required'},{status:401,headers});
 const input=searchSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));if(!input.success)return Response.json({error:'Invalid search'},{status:400,headers});
 if(!enabled())return Response.json({items:[],nextCursor:null,available:false},{headers});
 try{return Response.json({...await searchProperties(input.data),available:true},{headers});}catch(e){return Response.json({error:e instanceof Error&&e.message==='Invalid cursor'?'Invalid cursor':'Research temporarily unavailable'},{status:e instanceof Error&&e.message==='Invalid cursor'?400:503,headers});}
}
