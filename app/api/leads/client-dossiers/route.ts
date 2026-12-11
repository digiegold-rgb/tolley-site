import * as handler from '@/lib/workspace-http/client-dossiers';
import {nativeRequest} from '@/lib/leads/native-access';
export const dynamic='force-dynamic';
export async function GET(req:Request){return nativeRequest(req,()=>handler.GET(req));}
export async function POST(req:Request){return nativeRequest(req,()=>handler.POST(req));}
