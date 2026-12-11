import type {Property} from '@/lib/bob/portfolio';
const addressKey=(p:Property)=>p.address.trim().toLowerCase().replace(/\s+/g,' ');
export function mergePortfolio(current:Property[],incoming:Property[]){
 const ids=new Set(current.map(p=>p.id)),addresses=new Set(current.map(addressKey));const added:Property[]=[],duplicates:Property[]=[];
 for(const p of incoming){if(ids.has(p.id)||addresses.has(addressKey(p))){duplicates.push(p);continue;}ids.add(p.id);addresses.add(addressKey(p));added.push(p);}
 if(current.length+added.length>200)throw new Error('A portfolio supports up to 200 properties.');
 return {properties:[...current,...added],added,duplicates};
}
