import {propertySubscriber} from '@/lib/leads/property-research-access';
import {serviceAuth} from '@/lib/leads/service-auth';
import {propertyRead} from '@/lib/leads/property-research-http';
import {propertyCommand} from '@/lib/leads/property-research';
import {body,response,failure} from '@/lib/leads/service-http';
import {z} from 'zod';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(req:Request){try{const key=await serviceAuth(req,'property:read');await propertySubscriber(key.subscriberId);return response(await propertyRead(key.subscriberId,req));}catch(e){return failure(e);}}
export async function POST(req:Request){try{const key=await serviceAuth(req,'property:match');await propertySubscriber(key.subscriberId);const input=z.object({action:z.enum(['refresh','reconcile','links']),cursor:z.string().max(100).optional(),dryRun:z.boolean().optional()}).strict().parse(await body(req,4000));return response(await propertyCommand(key.subscriberId,input));}catch(e){return failure(e);}}
