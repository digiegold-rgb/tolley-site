import { prisma } from "../lib/prisma";
import { directoryHealth,directoryCandidate } from "../lib/tagent/directory-source";
async function main(){
 const health=await prisma.$transaction(tx=>directoryHealth(tx));
 const [control]=await prisma.$queryRaw<{paused:boolean}[]>`SELECT paused FROM "MlsGridControl" WHERE id='mls-grid'`;
 const [schema]=await prisma.$queryRaw<{verification:boolean;challenge:boolean}[]>`SELECT to_regclass('public."TagentVerification"') IS NOT NULL AS verification,to_regclass('public."TagentEmailChallenge"') IS NOT NULL AS challenge`;
 const candidates=await prisma.$queryRaw<{payload:{name:string;email:string;license:string}}[]>`SELECT payload FROM "MlsDirectoryMember" WHERE status='Active' AND coalesce(payload->>'license','')<>'' AND coalesce(payload->>'email','')<>'' LIMIT 10`;
 let matched=0;
 for(const {payload} of candidates){const result=await prisma.$transaction(tx=>directoryCandidate(tx,{legalName:payload.name,agentEmail:payload.email,licenseNumber:payload.license,licenseState:"MO"}));if(result.candidate)matched++;}
 console.log(JSON.stringify({directory:health,mlsPaused:control?.paused??null,schema,directoryMatchChecks:{checked:candidates.length,matched,manual:candidates.length-matched,stateLicenseNotChecked:true}}));
}
main().catch(()=>{console.error('Directory connection check failed');process.exitCode=1;}).finally(()=>prisma.$disconnect());
