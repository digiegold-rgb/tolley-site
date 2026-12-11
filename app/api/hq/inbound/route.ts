import {NextRequest} from 'next/server';
import {GET as read} from '@/lib/workspace-http/inquiries';
export async function GET(req:NextRequest){return read(req);}
