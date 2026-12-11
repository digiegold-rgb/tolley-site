import View from '@/components/workspaces/client-dossiers/page';
import {nativeSession} from '@/lib/leads/native-access';
import {requireOwnerTool} from '@/lib/leads/owner-tool-auth';
export const dynamic='force-dynamic';
export const metadata={title:'Client Dossiers | T-Agent',robots:{index:false,follow:false}};
export default async function Page(props:{searchParams:Promise<Record<string,string>>}){await requireOwnerTool('/leads/client-dossiers');await nativeSession();return <View native {...props}/>;}
