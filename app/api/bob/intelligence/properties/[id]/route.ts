import {auth} from '@/auth';
import {propertyDetail} from '@/lib/property-intelligence/queries';
import {enabled} from '@/lib/property-intelligence/db';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','Vary':'Cookie'};
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const session=await auth();if(!session?.user?.id)return Response.json({error:'Free sign-in required'},{status:401,headers});
 if(!enabled())return Response.json({error:'Research unavailable'},{status:503,headers});
 try{const {id}=await params;const data=await propertyDetail(id);return Response.json(data||{error:'Property unavailable'},{status:data?200:404,headers});}catch{return Response.json({error:'Research temporarily unavailable'},{status:503,headers});}
}
