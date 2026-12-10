'use client';
import {useState,type ReactNode} from 'react';
import type {InvestorReport} from '@/lib/leads/investor-research';
type Area=InvestorReport['areas'][number];
const pct=(n:number|null|undefined)=>n==null?'Unavailable':n.toFixed(1)+'%';
const dollars=(n:number)=>'$'+Math.round(n).toLocaleString();
const tabs=['All evidence','Supply','Rental stock / vacancy','Household growth','Employment','Price history'];
export default function InvestorAreaEvidence({areas,snapshotAt}:{areas:Area[];snapshotAt:string}){
 const [tab,setTab]=useState(0);const [sort,setSort]=useState({column:0,descending:false});
 const columns:{label:string;value:(a:Area)=>number|string|null;cell:(a:Area)=>ReactNode}[]=[
  {label:'Area',value:a=>a.zip,cell:a=><><strong>{a.zip}</strong><br/>{a.cities.join(', ')}<p className="text-xs text-white/50">{a.county}</p></>},
  {label:'Supply at study',value:a=>a.activeSaleCount,cell:a=><>{a.activeSaleCount} sale / {a.activeLeaseCount} lease<p className="text-xs text-white/50">Median ask {dollars(a.medianAsk)}</p></>},
  {label:'Rental stock / vacancy',value:a=>a.acs?.rentalVacancyPct??null,cell:a=><>{a.acs?.renterHouseholds?.toLocaleString()??'—'} renter households<br/>{pct(a.acs?.sfhRenterSharePct)} in detached homes<p className="mt-1">Vacancy {pct(a.acs?.rentalVacancyPct)}</p><p className="text-xs text-amber-100">{a.acs?.vacancyReliability==='imprecise'?'Imprecise estimate':'Survey estimate; uncertainty applies'}</p><p className="text-xs text-white/50">Vacant units {a.acs?.vacantForRent??'—'} ± {a.acs?.vacantForRentMoe??'—'}<br/>ACS 2020–24</p></>},
  {label:'Household growth',value:a=>a.countyHouseholdChangePct,cell:a=><>{pct(a.countyHouseholdChangePct)}<p className="text-xs text-white/50">County, 2015–19 to 2020–24</p><p className="text-xs text-white/50">{a.countyHouseholdChangeExceedsMoe?'Exceeds combined margin of error':'Change uncertain / unavailable'}</p></>},
  {label:'Employment',value:a=>a.jobs?.yearOverYearPct??null,cell:a=><>{pct(a.jobs?.yearOverYearPct)} YoY<p className="text-xs text-white/50">{a.jobs?.employment?.toLocaleString()??'—'} covered jobs<br/>{a.jobs?.period??'Unavailable'}</p></>},
  {label:'Price history',value:a=>a.hpi?.fiveYearPct??null,cell:a=><>{pct(a.hpi?.oneYearPct)} / 1 year<br/>{pct(a.hpi?.fiveYearPct)} / 5 years<p className="text-xs text-white/50">FHFA through {a.hpi?.year??'—'}<br/>Historical, not a forecast</p></>},
 ];
 const visible=tab===0?columns.map((_,i)=>i):[0,tab];
 const sorted=[...areas].sort((a,b)=>{const x=columns[sort.column].value(a),y=columns[sort.column].value(b);if(x==null)return y==null?0:1;if(y==null)return -1;const order=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y));return sort.descending?-order:order;});
 return <section aria-labelledby="area-evidence-heading"><h2 id="area-evidence-heading" className="text-xl font-semibold">Area evidence</h2><p className="mt-2 text-sm text-white/60">Housing and employment indicators describe the market; they do not guarantee a tenant or a return. ZIP areas are approximate. County growth covers a wider geography.</p><p className="mt-2 text-xs text-white/50">MLS supply snapshot: {snapshotAt}. Select a topic below; click a column heading to sort.</p>
 <div role="tablist" aria-label="Area evidence topics" className="mt-4 flex flex-wrap gap-2" onKeyDown={e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(tab+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;setTab(next);document.getElementById('area-tab-'+next)?.focus();}}>{tabs.map((label,i)=><button key={label} id={'area-tab-'+i} role="tab" aria-selected={tab===i} aria-controls="area-evidence-panel" tabIndex={tab===i?0:-1} onClick={()=>setTab(i)} className={'rounded-lg border px-3 py-2 text-sm '+(tab===i?'border-teal-400 bg-teal-400/15 text-teal-100':'border-white/15 text-white/65 hover:bg-white/10')}>{label}</button>)}</div>
 <div id="area-evidence-panel" role="tabpanel" aria-labelledby={'area-tab-'+tab} className="mt-4 overflow-x-auto" tabIndex={0}>
 {!areas.length?<p className="p-4 text-white/60">No area evidence was saved in this study yet.</p>:<table className="w-full text-left text-sm"><thead><tr>{visible.map(i=><th key={i} scope="col" aria-sort={sort.column===i?(sort.descending?'descending':'ascending'):'none'} className="border-b border-white/20 p-3"><button className="text-left hover:text-teal-200" onClick={()=>setSort({column:i,descending:sort.column===i?!sort.descending:false})}>{columns[i].label}{sort.column===i?(sort.descending?' ↓':' ↑'):''}</button></th>)}</tr></thead><tbody>{sorted.map(a=><tr key={a.zip} className="align-top border-b border-white/10">{visible.map(i=><td key={i} className="p-3">{columns[i].cell(a)}</td>)}</tr>)}</tbody></table>}
 </div></section>;
}
