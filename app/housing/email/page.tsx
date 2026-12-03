export const metadata={title:"KC email preferences",robots:{index:false,follow:false},referrer:"no-referrer" as const};
export default async function Page({searchParams}:{searchParams:Promise<{token?:string;action?:string}>}) {
  const {token,action}=await searchParams;
  if(!token || !/^[a-f0-9]{64}$/.test(token)) return <main className="p-8">This email preference link is unavailable.</main>;
  return <main className="mx-auto max-w-xl space-y-6 p-8"><h1 className="text-2xl">KC email preferences</h1><form method="POST" action="/api/housing/email"><input type="hidden" name="token" value={token}/><input type="hidden" name="action" value={action==='confirm'?'confirm':'stop'}/><button className="rounded border p-4">{action==='confirm'?'Confirm my requested updates':'Stop these emails'}</button></form><p>Opening this page does not change your preferences. Use the button to confirm.</p></main>;
}
