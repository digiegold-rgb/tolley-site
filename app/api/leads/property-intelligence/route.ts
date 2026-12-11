import {propertySession,assertPropertyOrigin} from '@/lib/leads/property-research-access';
import {propertyRead} from '@/lib/leads/property-research-http';
import {propertyCommand} from '@/lib/leads/property-research';
import {body,response,failure} from '@/lib/leads/service-http';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(req:Request){try{const sub=await propertySession();return response(await propertyRead(sub.id,req));}catch(e){return failure(e);}}
export async function POST(req:Request){try{assertPropertyOrigin(req);const sub=await propertySession();return response(await propertyCommand(sub.id,await body(req,16000)));}catch(e){return failure(e);}}
