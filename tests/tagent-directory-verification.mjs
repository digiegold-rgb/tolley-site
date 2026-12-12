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

const {beginVerification,confirmVerification,hasVerifiedAgentAccess}=load('lib/tagent/auto-verification.ts');
const {directoryCandidate}=load('lib/tagent/directory-source.ts');
const {importRoster,previewRoster}=load('lib/tagent/roster-store.ts');
const id=randomUUID(),second=randomUUID(),memberId='hmls:test-'+randomUUID();
const application={legalName:'Test Person',agentEmail:'agent@test.invalid',licenseState:'MO',licenseNumber:'00123456'};
const member={id:memberId,name:'Test Person',email:'agent@test.invalid',license:'00123456',officeId:'office-one',brokerage:'Example Brokerage',mlsId:'EXAMPLE1',status:'Active'};
const candidate=()=>prisma.$transaction(tx=>directoryCandidate(tx,application));
const saveMember=async(patch={})=>prisma.mlsDirectoryMember.upsert({where:{id:memberId},create:{id:memberId,payload:{...member,...patch},search:'test',status:'Active',brokerage:'Example Brokerage'},update:{payload:{...member,...patch}}});
const pending=()=>prisma.tagentVerification.update({where:{userId:id},data:{status:'pending',autoApprovalBlocked:false,revision:{increment:1}}});
let batchId;
try{
 assert.equal(await prisma.mlsDirectoryMember.count(),0,'Isolated directory must be empty');
 for(const userId of [id,second]){await prisma.user.create({data:{id:userId,email:userId+'@test.invalid'}});await prisma.tagentVerification.create({data:{userId,...application}});}
 await prisma.mlsGridControl.create({data:{id:'mls-grid',paused:false}});
 await prisma.mlsDirectorySync.create({data:{id:'heartland',checkedAt:new Date(),publishedAt:new Date()}});
 await saveMember();
 assert.equal((await candidate()).candidate.source,'directory');
 assert.equal((await beginVerification(id)).status,'email_sent');assert.equal(mail.at(-1).email,member.email);
 const token=mail.at(-1).token;assert.equal(await hasVerifiedAgentAccess(id),false);
 assert.equal((await confirmVerification(id,token)).status,'approved');assert.equal(await hasVerifiedAgentAccess(id),true);
 let a=await prisma.tagentVerification.findUnique({where:{userId:id}});assert.equal(a.verificationSource,'directory');assert.equal(a.directoryMemberId,memberId);assert.equal(a.approvedRosterId,null);
 // An unchanged daily refresh does not revoke an already-proved identity.
 await prisma.mlsDirectorySync.update({where:{id:'heartland'},data:{checkedAt:new Date(),publishedAt:new Date()}});assert.equal(await hasVerifiedAgentAccess(id),true);
 await prisma.mlsGridControl.update({where:{id:'mls-grid'},data:{paused:true}});assert.equal(await hasVerifiedAgentAccess(id),false);assert.equal((await candidate()).reason,'mls_stopped');
 await prisma.mlsGridControl.update({where:{id:'mls-grid'},data:{paused:false}});assert.equal(await hasVerifiedAgentAccess(id),true);
 await saveMember({status:'Inactive'});assert.equal(await hasVerifiedAgentAccess(id),false);await saveMember();
 await saveMember({email:'new@test.invalid'});assert.equal(await hasVerifiedAgentAccess(id),false);await saveMember();
 await saveMember({brokerage:'New Brokerage'});assert.equal(await hasVerifiedAgentAccess(id),false);await saveMember();
 await prisma.mlsDirectorySync.update({where:{id:'heartland'},data:{checkedAt:new Date(Date.now()-37*3600000)}});assert.equal((await candidate()).reason,'directory_stale');assert.equal(await hasVerifiedAgentAccess(id),false);
 await prisma.mlsDirectorySync.update({where:{id:'heartland'},data:{checkedAt:new Date(),error:'Refresh failed'}});assert.equal((await candidate()).reason,'directory_unavailable');await prisma.mlsDirectorySync.update({where:{id:'heartland'},data:{error:null}});
 await prisma.mlsDirectoryMember.create({data:{id:'duplicate-test',payload:{...member,id:'duplicate-test',license:'OTHER123'},search:'test',status:'Active',brokerage:'Example'}});assert.equal((await candidate()).reason,'email_not_unique_individual');await prisma.mlsDirectoryMember.delete({where:{id:'duplicate-test'}});
 await pending();await beginVerification(id);const changedToken=mail.at(-1).token;await saveMember({brokerage:'Moved office'});assert.equal((await confirmVerification(id,changedToken)).status,'pending');await saveMember();
 await beginVerification(id);assert.equal((await confirmVerification(id,mail.at(-1).token)).status,'approved');
 await beginVerification(second);assert.equal((await confirmVerification(second,mail.at(-1).token)).status,'pending');
 // A CSV replacement must not revoke directory-backed approvals or override a failed directory.
 const csv='legal_name,email,license_state,license_number,brokerage,heartland_member_id,heartland_status,email_type,last_updated\nTest Person,agent@test.invalid,MO,00123456,Example,H1,active,individual,'+new Date().toISOString().slice(0,10);
 const p=previewRoster(csv);const imported=await importRoster(id,csv,'synthetic fallback',p.checksum);batchId=imported.batchId;assert.equal(imported.invalidated,0);assert.equal(await hasVerifiedAgentAccess(id),true);
 await pending();await saveMember({status:'Inactive'});assert.equal((await beginVerification(id)).status,'manual_review');await saveMember();
 await beginVerification(id);const deletedToken=mail.at(-1).token;await prisma.mlsDirectoryMember.delete({where:{id:memberId}});assert.equal((await confirmVerification(id,deletedToken)).status,'pending');
 console.log('PASS: connected directory, independent mailbox proof, current membership/identity, daily refresh continuity, owner Stop, 36-hour freshness, errors, duplicates, changed/deleted member, account claim, and no stale CSV bypass');
}finally{
 await prisma.tagentDirectoryClaim.deleteMany({where:{userId:{in:[id,second]}}});await prisma.tagentLicenseClaim.deleteMany({where:{userId:{in:[id,second]}}});await prisma.tagentAudit.deleteMany({where:{userId:{in:[id,second]}}});await prisma.user.deleteMany({where:{id:{in:[id,second]}}});
 await prisma.mlsDirectoryMember.deleteMany({where:{id:{in:[memberId,'duplicate-test']}}});await prisma.mlsDirectorySync.deleteMany({where:{id:'heartland'}});await prisma.mlsGridControl.deleteMany({where:{id:'mls-grid'}});await prisma.tagentRosterControl.updateMany({where:{id:'active'},data:{batchId:null}});if(batchId)await prisma.tagentRosterBatch.delete({where:{id:batchId}});await prisma.$disconnect();
}
