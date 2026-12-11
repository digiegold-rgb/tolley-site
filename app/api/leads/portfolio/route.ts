import {nativeSession} from '@/lib/leads/native-access';
import {assertPropertyOrigin} from '@/lib/leads/property-research-access';
import {readPortfolio,savePortfolio} from '@/lib/leads/investor-portfolio';
import {body,response,failure} from '@/lib/leads/service-http';
export const dynamic='force-dynamic';
export async function GET(){try{const sub=await nativeSession();return response(await readPortfolio(sub.id));}catch(e){return failure(e);}}
export async function PUT(req:Request){try{assertPropertyOrigin(req);const sub=await nativeSession();return response(await savePortfolio(sub.id,await body(req,1000000)));}catch(e){return failure(e);}}
