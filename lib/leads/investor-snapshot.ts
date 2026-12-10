import type {InvestorReport} from './investor-research';
import {isFreshPropertyFeed} from '@/lib/property-public';

export function researchDisplay(report:InvestorReport,feed:{available:boolean;checkedAt:Date}|null,rows:{mlsId:string;status:string;price:number;sourceModifiedAt:Date}[],now=Date.now()){
 const fresh=['ready','partial'].includes(report.status)&&now-Date.parse(report.replicaAt)<1800000&&now-Date.parse(report.generatedAt)<1800000&&!!feed?.available&&isFreshPropertyFeed(feed.checkedAt,now);
 // A saved private study survives age. Known removals/changes still suppress listing cards.
 const available=new Map(rows.map(p=>[p.mlsId,p]));
 const candidates=report.candidates.filter(c=>{const p=available.get(c.mlsId);return p?.status==='Active'&&p.price===c.price&&p.sourceModifiedAt.getTime()<=Date.parse(c.modifiedAt);});
 const removed=candidates.length<report.candidates.length;
 return {report:{...report,status:fresh?report.status:'stale' as const,candidates},notice:[
  !fresh?'Showing the saved study. MLS updates are unavailable or overdue; listing availability, prices and lease references are not currently verified. Area research retains its published source dates.':null,
  removed?'Listings removed or changed in the retained MLS cache are omitted from this view.':null,
 ].filter(Boolean).join(' ')||null};
}
