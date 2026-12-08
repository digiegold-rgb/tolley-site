import {z} from 'zod';
export const gridResearchSchema=z.object({
 observedAt:z.iso.datetime(),reportAt:z.iso.datetime(),replicaAt:z.iso.datetime(),
 status:z.enum(['ready','stale','unavailable']),
 candidates:z.array(z.object({
  id:z.string().min(1).max(150),address:z.string().min(1).max(250),city:z.enum(['Independence','Kansas City']),
  status:z.string().max(60),present:z.boolean(),price:z.number().finite().nonnegative().nullable(),
  signals:z.array(z.string().max(100)).max(6),agent:z.string().max(200),office:z.string().max(200),
 }).strict()).max(20),
}).strict();
export function researchNextStep(p:{present:boolean;status:string},fresh:boolean){
 if(!fresh)return 'Wait for a fresh MLS sync before using this record.';
 if(!p.present)return 'Missing from the current replica. Status and availability are unknown.';
 if(['Active','Coming Soon','Pending','Active Under Contract'].includes(p.status))return 'Listed with a broker. Review current representation; this is market research, not a seller to solicit.';
 if(p.status==='Closed')return 'Closed record. List price is not a verified sale price.';
 return 'Verify current representation and ownership before considering an opportunity.';
}
