import {z} from 'zod';
export const permitSchema=z.object({id:z.string().max(100),address:z.string().max(240),parcel:z.string().max(100).nullable(),date:z.string().max(30),work:z.string().max(150),city:z.literal('Kansas City'),state:z.literal('MO'),locationCheckedAt:z.iso.datetime().nullable().default(null),location:z.object({lat:z.number().min(37).max(41),lng:z.number().min(-97).max(-92)}).strict().nullable().default(null)}).strict();
export const snapshotSchema=z.object({version:z.literal(1),retrievedAt:z.iso.datetime(),sourceUpdatedAt:z.iso.datetime(),permits:z.array(permitSchema).max(500),windowStart:z.string(),truncated:z.boolean()}).strict();
export type Permit=z.infer<typeof permitSchema>;
export const PERMIT_SOURCE='https://data.kcmo.org/Development/City-Issued-Permits/w8jz-wjgn';
export function addressKey(address:string){
 const synonyms:Record<string,string>={street:'st',avenue:'ave',boulevard:'blvd',road:'rd',drive:'dr',lane:'ln',court:'ct',place:'pl',terrace:'ter',north:'n',south:'s',east:'e',west:'w'};
 return address.toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(Boolean).map(w=>synonyms[w]||w).join(' ');
}
export function researchCandidates(permits:Permit[],listings:{address:string;city:string|null;state:string|null;status:string}[]){
 const blocked=new Set(listings.filter(p=>p.state==='MO'&&p.city?.toLowerCase()==='kansas city'&&['active','pending','active under contract','coming soon','hold'].includes(p.status.toLowerCase())).map(p=>addressKey(p.address)));
 const seen=new Set<string>();
 return permits.filter(p=>{const address=addressKey(p.address);const key=p.parcel||address;if(blocked.has(address)||seen.has(key))return false;seen.add(key);return true;});
}
