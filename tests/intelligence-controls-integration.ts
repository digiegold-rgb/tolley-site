import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/prisma';
import {saveInbound} from '../lib/leads/intelligence-intake';
import {controlIntelligence} from '../lib/leads/intelligence-controls';
import {intakeSchema} from '../lib/leads/intelligence-policy';
async function main(){
 if(process.env.DATABASE_URL!=='postgresql://postgres@127.0.0.1:55476/tolley_seller_acquisition')throw Error('Isolated database required');
 const user=await prisma.user.create({data:{email:randomUUID()+'@example.invalid'}});
 const sub=await prisma.leadSubscriber.create({data:{userId:user.id,farmZips:[],farmCities:[],specialties:[]}});
 const input=intakeSchema.parse({name:'Fixture Seller',phone:'123',email:randomUUID()+'@example.invalid',role:'seller',source:'hq_inbound',sourceRef:'fixture',inquiryAt:new Date().toISOString(),permissionEvidence:'Synthetic inbound seller request.'});
 const saved=await saveInbound(sub.id,input,'test');
 const job=await prisma.leadIntelligenceJob.findUniqueOrThrow({where:{id:saved.jobId}});
 assert.equal((job.input as {phone?:unknown}).phone,undefined);
 const fact={type:'name',value:'Fixture Seller',confidence:'unconfirmed',sourceUrl:'https://example.invalid/evidence',observedAt:new Date().toISOString()};
 const activity=await prisma.crmActivity.create({data:{subscriberId:sub.id,leadId:saved.leadId,type:'intelligence_brief',title:'Fixture',metadata:{brief:{identity:'unconfirmed',facts:[],unknowns:['Identity needs review'],questions:[]},candidates:[fact]}}});
 await assert.rejects(controlIntelligence('other',user.id,{action:'review',activityId:activity.id,decision:'confirmed',factIndexes:[0],evidence:'Fixture owner verified it.'}),/unavailable/);
 await controlIntelligence(sub.id,user.id,{action:'review',activityId:activity.id,decision:'confirmed',factIndexes:[0],evidence:'Fixture owner verified it.'});
 const reviewed=await prisma.crmActivity.findFirstOrThrow({where:{subscriberId:sub.id,title:'Owner-reviewed pre-call brief'},orderBy:{createdAt:'desc'}});
 assert.equal((reviewed.metadata as {brief:{identity:string}}).brief.identity,'confirmed');
 await prisma.leadIntelligenceJob.update({where:{id:saved.jobId},data:{status:'running',attempts:3,leaseUntil:new Date(Date.now()-1000)}});
 await controlIntelligence(sub.id,user.id,{action:'retry',jobId:saved.jobId});assert.equal((await prisma.leadIntelligenceJob.findUniqueOrThrow({where:{id:saved.jobId}})).attempts,0);
 await controlIntelligence(sub.id,user.id,{action:'suppress',leadId:saved.leadId});
 assert.equal(await prisma.crmActivity.count({where:{subscriberId:sub.id,type:'intelligence_brief'}}),0);
 await assert.rejects(saveInbound(sub.id,input,'again'),/suppressed/);
 await assert.rejects(controlIntelligence(sub.id,user.id,{action:'retry',jobId:saved.jobId}),/suppressed/);
 console.log('PASS owner review isolation, invalid-phone email fallback, queue recovery, research removal and re-enrichment suppression.');
}
main().finally(()=>prisma.$disconnect());
