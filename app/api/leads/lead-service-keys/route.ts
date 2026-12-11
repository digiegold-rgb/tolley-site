import * as handler from '@/lib/workspace-http/lead-service-keys';
import {nativeRequest} from '@/lib/leads/native-access';
export const dynamic='force-dynamic';
export async function POST(req:Request){return nativeRequest(req,()=>handler.POST(req));}
