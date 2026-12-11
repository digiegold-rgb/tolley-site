import {nativeSession} from './native-access';
import {researchMarket} from './research-market';
import {z} from 'zod';
import {propertyEvidence,searchResearch,researchOverview} from './property-research-data';
import {propertyWorkspace,readPropertyStudy} from './property-research';
import {criteriaSchema,propertyId} from './property-research-types';
import {ownerSearch} from '@/lib/property-intelligence/owner-queries';
export async function propertyRead(subscriberId:string,request:Request){
 const p=new URL(request.url).searchParams;const action=p.get('action')||'workspace';
 if(action==='market'){await nativeSession();return researchMarket();}
 if(action==='workspace')return propertyWorkspace(subscriberId,p.get('leadId')||undefined);
 if(action==='study')return readPropertyStudy(subscriberId,z.string().max(100).parse(p.get('id')));
 if(action==='detail')return propertyEvidence(propertyId.parse(p.get('id')));
 if(action==='summary'||action==='map')return researchOverview(ownerSearch.parse(Object.fromEntries(p)));
 if(action==='search')return searchResearch(criteriaSchema.parse(JSON.parse(p.get('criteria')||'{}')),z.string().max(320).parse(p.get('cursor')||''));
 throw new Error('Unknown research operation');
}
