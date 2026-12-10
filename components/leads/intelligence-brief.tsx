export default function IntelligenceBrief({metadata}:{metadata:unknown}){
 const b=(metadata as {brief?:{version?:number;role?:string;name?:string;inquiryAt?:string;identity:string;questions:string[];unknowns:string[];facts:{type:string;value:string;sourceUrl:string}[];profile?:{buyerType:string;strategy:string|null;propertyType:string|null;market:string|null;priceFlexibility:string|null;statedConsiderations:string[];matchingNeeds:string[];callRequest:{date:string;timeZone:string}|null};statements?:{text:string;receivedAt:string;source:string;messageId:string}[]}})?.brief;
 if(!b)return null;
 return <div className="mt-4 space-y-3 text-sm">
 <p>{b.name} · {b.role} {b.profile?.buyerType==='investor'?'· Investor':''} · Brief v{b.version||1}</p>
 <p>Inquiry: {b.inquiryAt} · Identity: {b.identity.replaceAll('_',' ')}</p>
 {b.profile&&<><p>{[b.profile.strategy,b.profile.propertyType,b.profile.market,b.profile.priceFlexibility].filter(Boolean).join(' · ')}</p><p>{b.profile.statedConsiderations.join(' · ')}</p>{b.profile.callRequest&&<p className="text-teal-200">Requested call: {b.profile.callRequest.date} ({b.profile.callRequest.timeZone}); time to confirm.</p>}<p className="text-amber-100">Before a purchase recommendation: {b.profile.matchingNeeds.join('; ')}.</p></>}
 {b.statements?.map((s,i)=><details key={s.messageId+':'+i}><summary className="cursor-pointer text-teal-300">{s.source==='inbound_email'?'Customer reply':'Original inquiry'} · {s.receivedAt}</summary><p className="mt-2 whitespace-pre-wrap">{s.text}</p></details>)}
 {b.facts.map((f,i)=><p key={i}>{f.type}: {f.value} · <a className="underline" href={f.sourceUrl}>Source</a></p>)}
 <h4 className="font-semibold">Questions for your conversation</h4><ul className="list-disc space-y-1 pl-5">{b.questions.map(q=><li key={q}>{q}</li>)}</ul><h4 className="font-semibold">Still to confirm</h4><ul className="list-disc space-y-1 pl-5 text-white/65">{b.unknowns.map(q=><li key={q}>{q}</li>)}</ul></div>;
}
