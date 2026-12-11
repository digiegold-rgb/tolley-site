import View from '@/components/workspaces/housing-acquisition/page';
import {nativeSession} from '@/lib/leads/native-access';
import {requireOwnerTool} from '@/lib/leads/owner-tool-auth';
export const dynamic='force-dynamic';
export const metadata={title:'Housing Acquisition | T-Agent',robots:{index:false,follow:false}};
export default async function Page(props:{searchParams:Promise<Record<string,string>>}){await requireOwnerTool('/leads/seller-engine/outcomes');await nativeSession();return <View native {...props}/>;}
