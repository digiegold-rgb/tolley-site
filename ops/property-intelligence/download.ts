import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {researchDB} from '../../lib/property-intelligence/db';
import {importFile} from './import';
const configSchema=z.object({transport:z.literal('json-pages'),url:z.url(),allowedHosts:z.array(z.string()).min(1),recordsPath:z.string(),nextPath:z.string().optional(),headersEnv:z.string().regex(/^[A-Z][A-Z0-9_]+$/).optional(),minIntervalMs:z.number().int().min(1200).default(2000),dailyRequests:z.number().int().min(1).max(10000),monthlyCostLimit:z.number().min(0),requestCost:z.number().min(0),mapping:z.record(z.string(),z.union([z.object({path:z.string()}),z.object({value:z.unknown()})])),paused:z.boolean().optional()});
export function at(input:unknown,path:string):unknown{return path?path.split('.').reduce<unknown>((value,key)=>value&&typeof value==='object'?(value as Record<string,unknown>)[key]:undefined,input):input;}
export function normalize(input:unknown,mapping:z.infer<typeof configSchema>['mapping']){
 const out:Record<string,unknown>={};for(const [target,rule] of Object.entries(mapping)){const keys=target.split('.');if(keys.some(k=>['__proto__','constructor','prototype'].includes(k)))throw Error('Invalid mapping key');let parent=out;for(const k of keys.slice(0,-1))parent=(parent[k]??={}) as Record<string,unknown>;parent[keys.at(-1)!]='path'in rule?at(input,rule.path):rule.value;}return out;
}
function privateIP(ip:string){if(isIP(ip)===6)return !ip.startsWith('2')&&!ip.startsWith('3');const p=ip.split('.').map(Number);return p[0]===10||p[0]===127||p[0]===0||p[0]>=224||p[0]===169&&p[1]===254||p[0]===192&&p[1]===168||p[0]===172&&p[1]>=16&&p[1]<=31||p[0]===100&&p[1]>=64&&p[1]<=127;}
async function validateURL(value:string,hosts:string[]){const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||!hosts.includes(url.hostname)||/mlsgrid/i.test(url.hostname)||isIP(url.hostname))throw Error('Unapproved endpoint; MLS must use the controlled local replica');for(const address of await lookup(url.hostname,{all:true}))if(privateIP(address.address))throw Error('Private network endpoint refused');return url;}
export async function downloadSource(id:string){
 const db=researchDB();const [source]=await db.$queryRaw<{enabled:boolean;config:unknown}[]>`SELECT enabled,config FROM intelligence.source WHERE id=${id}`;if(!source?.enabled)throw Error('Source disabled');
 const c=configSchema.parse(source.config);if(c.paused)throw Error('Source paused');
 const dir=resolve(process.env.PROPERTY_RESEARCH_ARCHIVE||'/home/jelly/property-intelligence/archive');await mkdir(dir,{recursive:true,mode:0o700});
 const [checkpoint]=await db.$queryRaw<{next_url:string}[]>`SELECT next_url FROM intelligence.download_checkpoint WHERE source_id=${id}`;
 let next:string|null=checkpoint?.next_url||c.url;let pages=0;
 // URLs and authorization headers are never printed. Each page is archived and independently retryable.
 while(next&&pages<100){const url=await validateURL(next,c.allowedHosts);
 await db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
 const [usage]=await tx.$queryRaw<{daily:number;monthly:number;last:Date|null}[]>`SELECT count(*) FILTER(WHERE at>now()-interval '24 hours')::int AS daily,coalesce(sum(cost) FILTER(WHERE at>now()-interval '31 days'),0)::float AS monthly,max(at) AS last FROM intelligence.request_ledger WHERE source_id=${id}`;
 if(usage.daily>=c.dailyRequests||usage.monthly+c.requestCost>c.monthlyCostLimit)throw Error('Source request or cost budget exhausted');if(usage.last&&Date.now()-usage.last.getTime()<c.minIntervalMs)throw Error('Source pacing hold; retry next worker cycle');
 await tx.$executeRaw`INSERT INTO intelligence.request_ledger(source_id,bytes,cost) VALUES(${id},8388608,${c.requestCost})`;
 });
 let headers:Record<string,string>={};if(c.headersEnv){const value=process.env[c.headersEnv];if(!value)throw Error('Configured source credential missing');headers=JSON.parse(value);}
 const response=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(30000)});
 if([401,403,429].includes(response.status)){await db.$executeRaw`UPDATE intelligence.source SET config=jsonb_set(config,'{paused}','true') WHERE id=${id}`;throw Error('Provider access/rate hold; review before resuming');}
 if(!response.ok||!response.body)throw Error('Source request failed');
 const reader=response.body.getReader();let bytes=0;const chunks:Uint8Array[]=[];for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.length;if(bytes>8388608){await reader.cancel();throw Error('Source page exceeds 8 MiB');}chunks.push(part.value);}
 const raw=Buffer.concat(chunks),json=JSON.parse(raw.toString());const records=at(json,c.recordsPath);if(!Array.isArray(records)||records.length>10000)throw Error('Unexpected source page');
 const key=randomUUID(),rawPath=join(dir,key+'.source.json'),canonical=join(dir,key+'.jsonl');await writeFile(rawPath,raw,{mode:0o600});await writeFile(canonical,records.map(r=>JSON.stringify(normalize(r,c.mapping))).join('\n')+'\n',{mode:0o600});
 const imported=await importFile(id,canonical,Infinity,false);
 const [receipt]=await db.$queryRaw<{rejected:bigint}[]>`SELECT rejected FROM intelligence.import_run WHERE id=${imported.id}`;if(Number(receipt.rejected)>0)throw Error('Source page contains rejected records; repair before advancing');pages++;
 const token=c.nextPath?at(json,c.nextPath):null;next=typeof token==='string'&&token?new URL(token,url).toString():null;
 if(next){await db.$executeRaw`INSERT INTO intelligence.download_checkpoint(source_id,next_url) VALUES(${id},${next}) ON CONFLICT(source_id) DO UPDATE SET next_url=excluded.next_url,updated_at=now()`;await new Promise(r=>setTimeout(r,c.minIntervalMs));}
 else await db.$transaction(async tx=>{await tx.$executeRaw`DELETE FROM intelligence.download_checkpoint WHERE source_id=${id}`;await tx.$executeRaw`UPDATE intelligence.source SET last_success=now(),data_as_of=(SELECT max(coalesce((payload->>'checkedAt')::timestamptz,(payload->>'checkedOn')::timestamptz,recorded_at)) FROM intelligence.observation WHERE source_id=${id}) WHERE id=${id}`;});
 }
 if(next)throw Error('Page budget reached; configure smaller incremental windows');
 return {source:id,pages};
}
