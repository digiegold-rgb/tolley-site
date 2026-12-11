import {researchDB} from '@/lib/property-intelligence/db';
import {marketMetrics,type MarketDay} from './market-metrics';
export async function researchMarket(){
 const db=researchDB();
 const [days,cohort,receipts]=await Promise.all([
 db.$queryRaw<MarketDay[]>`WITH coverage AS (
 SELECT (checked_at AT TIME ZONE 'America/Chicago')::date AS "day",min(checked_at) first,max(checked_at) last,bool_and(gap_hours IS NOT NULL AND gap_hours<=1) continuous
 FROM intelligence.market_checkpoint GROUP BY 1
 ), activity AS (
 SELECT (t.observed_at AT TIME ZONE 'America/Chicago')::date AS "day",
 count(*) FILTER(WHERE t.kind='first_observed' AND t.to_status IN('Active','Coming Soon') AND t.listed_on=(t.observed_at AT TIME ZONE 'America/Chicago')::date AND t.gap_hours<=1)::int AS new,
 count(*) FILTER(WHERE t.kind='status_changed' AND t.from_status NOT IN('Active','Coming Soon','Active Under Contract','Pending','Hold') AND t.to_status IN('Active','Coming Soon') AND t.gap_hours<=1)::int AS returns,
 count(*) FILTER(WHERE t.kind IN('first_observed','reappeared') AND NOT(t.kind='first_observed' AND t.to_status IN('Active','Coming Soon') AND coalesce(t.listed_on=(t.observed_at AT TIME ZONE 'America/Chicago')::date,false) AND coalesce(t.gap_hours<=1,false)))::int AS unclassified
 FROM intelligence.listing_transition t LEFT JOIN intelligence.replica_listing r ON r.id=t.listing_id WHERE t.kind<>'baseline' GROUP BY 1
 ) SELECT coalesce(c.day,a.day)::text AS "day",coalesce(a.new,0)::int "newListings",coalesce(a.returns,0)::int returns,coalesce(a.unclassified,0)::int unclassified,
 coalesce(c.continuous AND (c.first AT TIME ZONE 'America/Chicago')::time<time '01:00' AND (c.last AT TIME ZONE 'America/Chicago')::time>=time '23:00' AND c.day<(now() AT TIME ZONE 'America/Chicago')::date,false) complete
 FROM coverage c FULL JOIN activity a USING(day) ORDER BY 1 DESC LIMIT 1500`,
 db.$queryRaw<{ownership:string;construction:string;financing:string;count:number}[]>`WITH cohort AS (
 SELECT DISTINCT r.property_id,t.listing_id FROM intelligence.listing_transition t JOIN intelligence.replica_listing r ON r.id=t.listing_id
 WHERE t.kind='first_observed' AND t.to_status IN('Active','Coming Soon') AND t.gap_hours<=1 AND t.listed_on=(t.observed_at AT TIME ZONE 'America/Chicago')::date AND t.observed_at>=now()-interval '30 days'
 ) SELECT coalesce(p.ownership_type,'unknown') ownership,coalesce(p.projection->'inventory'->>'newConstruction','unknown') construction,coalesce(p.projection->>'financing','unknown') financing,count(*)::int count FROM cohort c LEFT JOIN intelligence.property p ON p.id=c.property_id GROUP BY 1,2,3`,
 db.$queryRaw<{first:Date|null;last:Date|null}[]>`SELECT min(checked_at) first,max(checked_at) last FROM intelligence.market_checkpoint`
 ]);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 return {generatedAt:new Date().toISOString(),days,cohort,metrics:marketMetrics(days,today),coverage:receipts[0],today,notice:'Observed local-replica activity, not a complete MLS historical archive. New counts require a first observation on its recorded listing date and a sync gap of at most one hour. Returns are status changes back to market; reappearing records remain unclassified. Cohort attributes use latest matched property evidence.'};
}
