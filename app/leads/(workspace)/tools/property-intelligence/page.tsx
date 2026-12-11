import {requireOwnerTool} from '@/lib/leads/owner-tool-auth';
import PropertyResearch from '@/components/leads/property-research';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{leadId?:string;propertyId?:string}>}){await requireOwnerTool('/leads/tools/property-intelligence');const {leadId,propertyId}=await searchParams;return <main className="p-3 sm:p-6"><PropertyResearch leadId={leadId} initialId={propertyId}/></main>;}
