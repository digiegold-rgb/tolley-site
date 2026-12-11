import * as handler from '@/lib/workspace-http/seller-campaigns';
import {nativeRequest} from '@/lib/leads/native-access';
export const dynamic='force-dynamic';
export async function POST(req:Request){return nativeRequest(req,()=>handler.POST(req));}
