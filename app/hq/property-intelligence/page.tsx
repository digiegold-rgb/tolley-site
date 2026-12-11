import {requireOwnerTool} from '@/lib/leads/owner-tool-auth';
import ResearchWorkspace from '@/components/property-intelligence/research-workspace';
export const dynamic='force-dynamic';
export const metadata={title:'Metro property research | HQ',robots:{index:false,follow:false}};
export default async function Page(){await requireOwnerTool('/hq/property-intelligence');return <ResearchWorkspace/>;}
