import {createWriteStream} from 'node:fs';
import {once} from 'node:events';
import {researchDB} from '../../lib/property-intelligence/db';
export async function exportCrosswalk(file:string){
 const out=createWriteStream(file,{flags:'wx',mode:0o600});out.write('county,parcel,address\n');let cursor='',count=0;
 const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
 try{for(;;){const rows=await researchDB().$queryRaw<{id:string;county:string;parcel:string;address:string;aliases:string[]}[]>`SELECT id,county,parcel,address,ARRAY(SELECT jsonb_array_elements_text(coalesce(projection->'inventory'->'aliases','[]'))) AS aliases FROM intelligence.property WHERE id>${cursor} AND address IS NOT NULL AND coalesce((projection->>'retired')::boolean,false)=false ORDER BY id LIMIT 2000`;if(!rows.length)break;for(const row of rows){for(const address of new Set([row.address,...row.aliases]))if(!out.write([row.county,row.parcel,address].map(quote).join(',')+'\n'))await once(out,'drain');count++;}cursor=rows.at(-1)!.id;}out.end();await once(out,'finish');return {properties:count};}catch(e){out.destroy();throw e;}
}
