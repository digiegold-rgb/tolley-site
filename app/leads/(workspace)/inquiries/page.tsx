import Inquiries from '@/components/leads/inquiries';
import {requireOwnerTool} from '@/lib/leads/owner-tool-auth';
import {nativeSession} from '@/lib/leads/native-access';
export const dynamic='force-dynamic';
export const metadata={title:'Inquiries | T-Agent',robots:{index:false,follow:false}};
export default async function Page(){await requireOwnerTool('/leads/inquiries');await nativeSession();return <Inquiries/>;}
