import {boundsSchema,mapCells} from '@/lib/property-intelligence/queries';
import {enabled} from '@/lib/property-intelligence/db';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const parsed=boundsSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
 if(!parsed.success)return Response.json({error:'Invalid map bounds'},{status:400});
 if(!enabled())return Response.json({cells:[],available:false},{headers:{'Cache-Control':'no-store'}});
 try{return Response.json({cells:await mapCells(parsed.data),available:true},{headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});}catch{return Response.json({cells:[],available:false},{status:503,headers:{'Cache-Control':'no-store'}});}
}
