/** Narrow audited repair from a private source file. Dry run unless --apply. No provider calls or outreach. */
import {readFileSync} from 'node:fs';
import {z} from 'zod';
import {prisma} from '../../lib/prisma';
import {repairSchema,repairInbound} from '../../lib/leads/intelligence-repair';
import {recordInboundReply} from '../../lib/leads/inbound-replies';
const schema=z.object({repair:repairSchema,reply:z.object({email:z.email(),event:z.literal('reply'),messageId:z.string().min(1),receivedAt:z.iso.datetime(),text:z.string().max(8000)}).strict().optional()}).strict();
async function main(){
 const file=process.argv.find(v=>v.startsWith('--input='))?.slice(8);if(!file)throw Error('Private --input=path required');
 const data=schema.parse(JSON.parse(readFileSync(file,'utf8')));
 const lead=await prisma.lead.findUniqueOrThrow({where:{id:data.repair.leadId}});
 if(!lead.ownerSubscriberId)throw Error('Owner workspace required');
 const apply=process.argv.includes('--apply');
 if(!apply){console.log(JSON.stringify({mode:'dry-run',leadId:lead.id,phoneWillBeFilled:!lead.ownerPhone,role:data.repair.input.role,inquiryAt:data.repair.input.inquiryAt,identity:data.repair.evidence.identity,hasReply:!!data.reply}));return;}
 process.env.LEADS_DESK_SUBSCRIBER_ID=lead.ownerSubscriberId;process.env.LEAD_INTELLIGENCE_ENABLED='1';
 const result=await prisma.$transaction(async tx=>{
  const result=await repairInbound(tx,lead.ownerSubscriberId!,data.repair);
  if(data.reply)await recordInboundReply(tx,data.reply);
  return result;
 });
 console.log(JSON.stringify({mode:'applied',...result}));
}
main().catch(e=>{console.error('Repair failed:',e instanceof Error?e.message:'Unknown');process.exitCode=1;}).finally(()=>prisma.$disconnect());
