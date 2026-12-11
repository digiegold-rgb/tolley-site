import View from '@/components/workspaces/client-dossiers/page';
export const dynamic='force-dynamic';
export default function Page(props:{searchParams:Promise<Record<string,string>>}){return <View {...props}/>;}
