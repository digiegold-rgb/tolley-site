import View from '@/components/workspaces/housing-intelligence/page';
export const dynamic='force-dynamic';
export default function Page(props:{searchParams:Promise<Record<string,string>>}){return <View {...props}/>;}
