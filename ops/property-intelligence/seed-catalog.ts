import {COUNTIES} from '../../lib/property-intelligence/model';
import {registerSource} from './import';
import {researchDB} from '../../lib/property-intelligence/db';
export async function seedCatalog(){let added=0;for(const [county,label] of COUNTIES)for(const kind of ['inventory','ownership','listing','loan','tax','permit','probate'] as const){
 const id=county+'-'+kind;const existing=await researchDB().$queryRaw`SELECT id FROM intelligence.source WHERE id=${id}`;if((existing as unknown[]).length)continue;
 await registerSource({id,label:label+' · '+kind,kind,counties:[county],enabled:false,aggregateAllowed:false,detailsAllowed:false,licenseNote:'Pending source coverage and licensing review. No purchases or network requests authorized by this placeholder.'});added++;
 }return {plannedSourcesAdded:added};}
