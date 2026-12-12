import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID,createHash} from 'node:crypto';
import ts from 'typescript';
const require=createRequire(import.meta.url),root=resolve(import.meta.dirname,'..');
if(process.env.DATABASE_URL!=='postgresql://postgres@127.0.0.1:55449/tagent_connect_test')throw new Error('Use isolated tagent_test on port 55449');
const {PrismaClient}=require('@prisma/client');const prisma=new PrismaClient();
let session=null,mailFails=false,evidence={status:'verified',licenseeName:'Test Person'},mail=[];
const stubs={'@/lib/prisma':{prisma},'@/auth':{auth:async()=>session},'@/lib/admin-auth':{isAdminEmail:email=>email==='owner@test.invalid'},'@/lib/rate-limit':{consumeRateLimit:async()=>({allowed:true})},'@/lib/leads/license-verify':{verifyLicense:async()=>evidence},'./verification-email':{sendVerificationEmail:async(email,token)=>{if(mailFails)throw new Error('SMTP unavailable');mail.push({email,token});}}};
const cache=new Map();
function load(path){path=resolve(root,path);if(cache.has(path))return cache.get(path).exports;const mod={exports:{}};cache.set(path,mod);const source=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;new Function('require','module','exports',source)(name=>{if(name in stubs)return stubs[name];if(name.startsWith('@/')||name.startsWith('.')){const base=name.startsWith('@/')?resolve(root,name.slice(2)):resolve(dirname(path),name);for(const ext of ['', '.ts','.tsx'])if(existsSync(base+ext)&&statSync(base+ext).isFile())return load(base+ext);}return require(name);},mod,mod.exports);return mod.exports;}
const {parseRosterCsv}=load('lib/tagent/roster-csv.ts');
const {ROSTER_HEADERS,registryMismatch}=load('lib/tagent/roster-policy.ts');
const {importRoster,previewRoster}=load('lib/tagent/roster-store.ts');
const {beginVerification,confirmVerification,hasVerifiedAgentAccess}=load('lib/tagent/auto-verification.ts');
const imports=load('app/api/hq/tagent-roster/route.ts');
const review=load('app/api/hq/tagent-reviews/route.ts');
const submission=load('app/api/tagent/verification/route.ts');
const today=new Date().toISOString().slice(0,10),old='2020-01-01';
const prefix=randomUUID().slice(0,8);const users=[];const batches=[];
const row=(overrides={})=>({legal_name:'Test Person',email:'agent@test.invalid',license_state:'MO',license_number:`${prefix}01`,brokerage:'Test Brokerage',heartland_member_id:'H123',heartland_status:'active',email_type:'individual',last_updated:today,...overrides});
const csv=rows=>ROSTER_HEADERS.join(',')+'\r\n'+rows.map(r=>ROSTER_HEADERS.map(h=>'"'+r[h].replaceAll('"','""')+'"').join(',')).join('\r\n');
async function user(data={}){const id=randomUUID();users.push(id);await prisma.user.create({data:{id,email:`${id}@test.invalid`}});await prisma.tagentVerification.create({data:{userId:id,legalName:'Test Person',agentEmail:'agent@test.invalid',licenseState:'MO',licenseNumber:`${prefix}01`,...data}});return id;}
const as=(id,owner=false)=>session={user:{id,email:owner?'owner@test.invalid':'user@test.invalid'}};
const req=(method,body,origin='https://test.invalid')=>new Request('https://test.invalid/api/hq/tagent-roster',{method,headers:{origin,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
async function install(owner,rows=[row()]){const input=csv(rows);const preview=previewRoster(input);const result=await importRoster(owner,input,'Synthetic test roster',preview.checksum);batches.push(result.batchId);return result;}
async function pending(id,data={}){await prisma.tagentVerification.update({where:{userId:id},data:{status:'pending',autoApprovalBlocked:false,revision:{increment:1},...data}});}
const previousControl=await prisma.tagentRosterControl.findUnique({where:{id:'active'}});
try{
 const owner=await user({licenseNumber:`prefix${prefix}`}),a=await user(),b=await user();
 assert.equal(parseRosterCsv(csv([row({brokerage:'Company, "Team"\nOffice'})])).records[0].brokerage,'Company, "Team"\nOffice');
 assert.throws(()=>parseRosterCsv(csv([row(),row()])),/duplicate/);
 assert.throws(()=>parseRosterCsv(csv([row({last_updated:'2026-02-30'})])),/real YYYY/);
 assert.throws(()=>parseRosterCsv(csv([row({last_updated:'2999-01-01'})])),/future/);
 assert.throws(()=>parseRosterCsv('bad,headers\nx,y'),/headers/);
 assert.throws(()=>parseRosterCsv(csv([row()]).slice(0,-1)),/quote/);
 assert.equal(registryMismatch({status:'verified',licenseeName:'Person, Test'},'Test Person'),null);
 assert.equal(registryMismatch({status:'verified',licenseeName:'Another Person'},'Test Person'),'registry_name_mismatch');
 assert.equal(registryMismatch({status:'verified',licenseeName:'Test Person',expirationDate:'2020-01-01'},'Test Person'),'license_expiration_requires_review');
 as(a);assert.equal((await imports.GET(req('GET'))).status,403);
 as(owner,true);assert.equal((await imports.POST(req('POST',{csv:csv([row()]),source:'Test',mode:'import',trusted:true,checksum:'wrong'}))).status,409);
 assert.equal((await imports.POST(req('POST',{csv:csv([row()]),source:'Test',mode:'preview'},'https://attacker.invalid'))).status,403);
 const before=await prisma.tagentRosterBatch.count();assert.equal((await imports.POST(req('POST',{csv:csv([row()]),source:'Test',mode:'preview'}))).status,200);assert.equal(await prisma.tagentRosterBatch.count(),before);
 await install(owner);
 assert.equal((await beginVerification(a)).status,'email_sent');const first=mail.at(-1);assert.equal(first.email,'agent@test.invalid');
 const stored=await prisma.tagentEmailChallenge.findUnique({where:{tokenHash:createHash('sha256').update(first.token).digest('hex')}});assert.ok(stored);assert.notEqual(stored.tokenHash,first.token);
 await assert.rejects(()=>confirmVerification(b,first.token),e=>e.status===400);
 const race=await Promise.allSettled([confirmVerification(a,first.token),confirmVerification(a,first.token)]);assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(await hasVerifiedAgentAccess(a),true);await assert.rejects(()=>confirmVerification(a,first.token),e=>e.status===400);
 assert.equal((await beginVerification(b)).status,'email_sent');assert.equal((await confirmVerification(b,mail.at(-1).token)).status,'pending');assert.equal((await prisma.tagentVerification.findUnique({where:{userId:b}})).notes,'license_already_claimed');
 const updated=await install(owner);assert.equal(updated.invalidated,1);assert.equal(await hasVerifiedAgentAccess(a),false);
 await beginVerification(a);const expired=mail.at(-1).token;await prisma.tagentEmailChallenge.updateMany({where:{userId:a,consumedAt:null},data:{expiresAt:new Date(0)}});await assert.rejects(()=>confirmVerification(a,expired),e=>e.status===400);
 await beginVerification(a);const stale=mail.at(-1).token;await install(owner);await assert.rejects(()=>confirmVerification(a,stale),e=>e.status===400);
 await beginVerification(a);const changed=mail.at(-1).token;await pending(a);await assert.rejects(()=>confirmVerification(a,changed),e=>e.status===409);
 mailFails=true;assert.equal((await beginVerification(a)).status,'manual_review');mailFails=false;assert.equal(await prisma.tagentEmailChallenge.count({where:{userId:a,consumedAt:null}}),0);
 evidence={status:'manual_review',reason:'Kansas registry unavailable'};await beginVerification(a);assert.equal((await confirmVerification(a,mail.at(-1).token)).status,'pending');assert.equal(await hasVerifiedAgentAccess(a),false);
 evidence={status:'invalid'};await beginVerification(a);assert.equal((await confirmVerification(a,mail.at(-1).token)).status,'pending');
 evidence={status:'verified',licenseeName:'Wrong Person'};await beginVerification(a);assert.equal((await confirmVerification(a,mail.at(-1).token)).status,'pending');
 evidence={status:'verified',licenseeName:'Test Person'};
 await install(owner,[row({email_type:'shared'})]);assert.equal((await beginVerification(a)).status,'manual_review');
 await install(owner,[row({last_updated:old})]);assert.equal((await beginVerification(a)).status,'manual_review');
 await install(owner,[row({heartland_status:'inactive'})]);assert.equal((await beginVerification(a)).status,'manual_review');
 await install(owner,[row(),row({license_number:`${prefix}02`,legal_name:'Different Person'})]);assert.equal((await beginVerification(a)).status,'manual_review');
 await install(owner);await pending(a,{agentEmail:'attacker@test.invalid'});const count=mail.length;assert.equal((await beginVerification(a)).status,'manual_review');assert.equal(mail.length,count);
 await pending(a,{agentEmail:'agent@test.invalid'});await beginVerification(a);const revokeToken=mail.at(-1).token;
 const application=await prisma.tagentVerification.findUnique({where:{userId:a}});as(owner,true);assert.equal((await review.PATCH(req('PATCH',{userId:a,revision:application.revision,status:'revoked',identityConfirmed:false,emailConfirmed:false,licenseConfirmed:false,heartlandConfirmed:false,notes:'Owner revoked access'}))).status,200);
 await assert.rejects(()=>confirmVerification(a,revokeToken));as(a);assert.equal((await submission.POST(req('POST',{legalName:'Test Person',agentEmail:'agent@test.invalid',licenseState:'MO',licenseNumber:`${prefix}01`}))).status,200);assert.equal((await beginVerification(a)).status,'manual_review');assert.equal(await hasVerifiedAgentAccess(a),false);
 console.log('PASS: actual migration + PostgreSQL roster import, CSV validation, owner/CSRF guards, exact matches, hashed single-use email proofs, concurrent confirmation, account claims, roster replacement, expiry, state failure/name mismatch, shared/duplicate email, SMTP failure, owner revocation and resubmission bypass denial');
}finally{
 await prisma.tagentRosterControl.upsert({where:{id:'active'},create:{id:'active',batchId:previousControl?.batchId??null},update:{batchId:previousControl?.batchId??null}});
 await prisma.tagentLicenseClaim.deleteMany({where:{userId:{in:users}}});
 await prisma.tagentAudit.deleteMany({where:{userId:{in:users}}});
 await prisma.user.deleteMany({where:{id:{in:users}}});
 await prisma.tagentRosterBatch.deleteMany({where:{id:{in:batches}}});await prisma.$disconnect();
}
