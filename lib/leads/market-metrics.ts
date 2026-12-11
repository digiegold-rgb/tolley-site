export type MarketDay={day:string;newListings:number;returns:number;unclassified:number;complete:boolean};
const iso=(d:Date)=>d.toISOString().slice(0,10);
export function marketMetrics(days:MarketDay[],today:string){
 const byDay=new Map(days.map(d=>[d.day,d]));const start=new Date(today+'T00:00:00Z');
 function window(first:Date,last:Date){const rows:MarketDay[]=[];for(let d=new Date(first);d<=last;d.setUTCDate(d.getUTCDate()+1)){const row=byDay.get(iso(d));if(!row?.complete)return null;rows.push(row);}return rows;}
 const yesterday=new Date(+start-86400000),last30=window(new Date(+start-30*86400000),yesterday);
 const year=window(new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()-12,1)),new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth(),0)));
 const seasons=window(new Date(Date.UTC(start.getUTCFullYear()-3,0,1)),new Date(Date.UTC(start.getUTCFullYear()-1,11,31)));
 let busiestWeekday:string|null=null,busiestMonth:string|null=null;
 if(year){const sums=Array(7).fill(0),exposure=Array(7).fill(0);for(const r of year){const n=new Date(r.day).getUTCDay();sums[n]+=r.newListings+r.returns;exposure[n]++;}const rates=sums.map((s,i)=>s/exposure[i]);if(rates.some(n=>n>0))busiestWeekday=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][rates.indexOf(Math.max(...rates))];}
 if(seasons){const sums=Array(12).fill(0);for(const r of seasons)sums[new Date(r.day).getUTCMonth()]+=r.newListings+r.returns;if(sums.some(n=>n>0))busiestMonth=['January','February','March','April','May','June','July','August','September','October','November','December'][sums.indexOf(Math.max(...sums))];}
 return {dailyAverage:last30?last30.reduce((n,r)=>n+r.newListings+r.returns,0)/30:null,busiestWeekday,busiestMonth};
}
