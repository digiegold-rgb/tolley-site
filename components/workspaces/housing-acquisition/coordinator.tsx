import Link from 'next/link';
import {coordinatorStatus} from '@/lib/acquisition/coordinator';
import {OWNER_REQUIREMENTS} from '@/lib/acquisition/coordinator-policy';
import Controls from './controls';
import {nativeDestination} from '@/lib/leads/native-navigation';
export default async function Coordinator({native=false}:{native?:boolean}){
 const state=await coordinatorStatus(),latest=state.runs[0],report=latest?.report;
 const stale=latest?.status!=='completed' || !latest?.finishedAt || state.observedAt-Number(latest.finishedAt)>90*60000;
 return <>
 <section className="housing-panel space-y-4"><h2 className="text-2xl">Hourly agent coordinator</h2>
 <p>{state.paused?'Paused':stale?'Waiting for a fresh completed run':'Running hourly on Spark'} · {latest?`${latest.status} · ${latest.startedAt.toISOString()}`:'No run recorded yet'}.</p>
 <Controls endpoint={native?'/api/leads/housing-acquisition':undefined} coordinator paused={state.paused}/>
 <p>The coordinator prepares internal work. Email and public posts have separate controls and schedules. Pausing this coordinator does not pause either delivery system.</p>
 {report&&<><p>{report.mode}</p><p>{report.counts.examined} requests examined · {report.counts.tasksCreated} new T-Agent tasks · {report.counts.existingTasks} already tracked · {report.counts.dueTasks} owner tasks due.</p>
 <p>Last 30 days in this funnel: {report.counts.inquiries} inquiries · {report.counts.conversations} recorded conversations · {report.counts.appointments} appointments. These are saved outcomes, not inferred conversions.</p>
 <Link href="/leads" className="underline">Open T-Agent and add a real conversation</Link>
 {report.dossiers&&<p><Link className="underline" href={native?'/leads/client-dossiers':'/hq/client-dossiers'}>Requested client dossiers</Link>: {report.dossiers.active} active · {report.dossiers.needsReview} drafts need review · {report.dossiers.stale} need refreshed evidence.</p>}
 <h3 className="text-xl">Needs attention</h3>{report.issues.length?<ul className="list-disc space-y-2 pl-5">{report.issues.map(i=><li key={i.id}><strong>{i.detail}</strong> {i.next}</li>)}</ul>:<p>No connection or queue issues detected in this run.</p>}
 {report.aiReview?<div><h3 className="text-xl">Local AI suggested priorities</h3><p>Advisory order from this run’s verified issues. Contact and delivery permissions remain enforced.</p><ol className="list-decimal pl-5">{report.aiReview.priorities.map(id=><li key={id}>{report.issues.find(i=>i.id===id)?.next}</li>)}</ol><p className="text-sm">Reviewed {report.aiReview.reviewedAt} · {report.aiReview.model}</p></div>:<p>Local AI review has not been recorded for this run. The evidence-based coordinator still operates.</p>}
 <details><summary>Source evidence</summary><ul>{report.sources.map(s=><li key={s.id}>{s.id}: {s.status} · {s.detail} · checked {s.checkedAt}</li>)}</ul></details>
 {report.foreclosure&&<p><Link href={native?'/leads/tools/distress':'/hq/foreclosure'} className="underline">Property research</Link>: {report.foreclosure.active} active research records; {report.foreclosure.needsVerification} need verification; {report.foreclosure.drafts} drafts await review. These are not confirmed clients.</p>}
 <details><summary>Requests examined and listing research</summary>{report.opportunities.map(o=><article key={o.id} className="my-3 border-t pt-3"><Link className="underline" href={`#inquiry-${o.id}`}>Original inquiry {o.id}</Link><p>{o.intent} · {o.action}</p><ul>{o.missing.map(m=><li key={m}>{m}</li>)}</ul>{o.error&&<p>{o.error}</p>}{o.matches&&<><p>{o.matches.count}{o.matches.more?'+':''} matching listings · source checked {o.matches.checkedAt}</p>{o.matches.urls.map((url,i)=><p key={url}><a className="underline" href={url}>Review listing {i+1}</a></p>)}</>}</article>)}</details></>}
 <details><summary>Recent hourly runs</summary><ul>{state.runs.map(r=><li key={r.key}>{r.key}:00 UTC · {r.status} · {r.report?.counts.tasksCreated??0} tasks created</li>)}</ul></details></section>
 <section className="housing-panel space-y-4"><h2 className="text-2xl">Your in-person and connection checklist</h2><p>Bring back actual answers, permissions and outcomes. Items marked optional are not prerequisites for the existing funnel.</p>{OWNER_REQUIREMENTS.map(r=><article key={r.id} className="border-t pt-3"><h3 className="text-lg">{r.title} · {r.kind}</h3><p>{r.next}</p><Link className="underline" href={native?nativeDestination(r.href):r.href}>Open workspace</Link></article>)}</section>
 </>;
}
