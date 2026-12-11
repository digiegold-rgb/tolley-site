import {NextRequest} from 'next/server';
import {PATCH as run} from '@/lib/workspace-http/inquiries-update';
import {nativeRequest} from '@/lib/leads/native-access';
export async function PATCH(req:NextRequest,ctx:{params:Promise<{id:string}>}){return nativeRequest(req,()=>run(req,ctx,async()=>({authed:true,role:'tolley' as const})));}
