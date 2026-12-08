import { deliverAcquisition } from "@/lib/acquisition/delivery";
import {deliverSeller} from '@/lib/leads/seller-delivery';
export const runtime='nodejs';
export const maxDuration=60;
export async function GET(req:Request) {
  if(!process.env.CRON_SECRET || req.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)return Response.json({error:'Unauthorized'},{status:401});
  return Response.json({acquisition:await deliverAcquisition(),seller:await deliverSeller()});
}
