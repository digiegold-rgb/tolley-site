import {NextRequest} from 'next/server';
import {PATCH as update} from '@/lib/workspace-http/inquiries-update';
export async function PATCH(req:NextRequest,ctx:{params:Promise<{id:string}>}){return update(req,ctx);}
