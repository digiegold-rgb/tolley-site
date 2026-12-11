import {NextRequest} from 'next/server';
import {GET as run} from '@/lib/workspace-http/inquiries';
import {nativeRequest} from '@/lib/leads/native-access';
export async function GET(req:NextRequest){return nativeRequest(req,()=>run(req,async()=>({authed:true,role:'tolley' as const})));}
