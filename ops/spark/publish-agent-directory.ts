import {readFile} from 'node:fs/promises';
import {PrismaClient} from '@prisma/client';
import {z} from 'zod';
const db=new PrismaClient();
const value=z.string().nullable().optional();
const member=z.object({MemberKey:value,MemberMlsId:value,MemberFullName:value,MemberFirstName:value,MemberLastName:value,MemberEmail:value,MemberDirectPhone:value,MemberOfficePhone:value,MemberStateLicense:value,MemberStatus:value,OfficeKey:value,OfficeMlsId:value,ModificationTimestamp:value});
const office=z.object({OfficeKey:value,OfficeMlsId:value,OfficeName:value,ModificationTimestamp:value});
async function main(){
 if(process.argv[2]==='--error'){await db.$executeRaw`INSERT INTO "MlsDirectorySync" (id,error) VALUES ('heartland','Refresh failed') ON CONFLICT(id) DO UPDATE SET error=EXCLUDED.error`;return;}
 const input=z.object({checkedAt:z.string().datetime(),members:z.array(member).max(100000),offices:z.array(office).max(100000)}).parse(JSON.parse(await readFile(process.argv[2],'utf8')));
 const byKey=new Map(input.offices.filter(o=>o.OfficeKey).map(o=>[o.OfficeKey,o]));
 const byId=new Map(input.offices.filter(o=>o.OfficeMlsId).map(o=>[o.OfficeMlsId,o]));
 const records=input.members.map(m=>{
  const o=(m.OfficeKey?byKey.get(m.OfficeKey):null)||(m.OfficeMlsId?byId.get(m.OfficeMlsId):null);
  const p={id:'hmls:'+(m.MemberKey||m.MemberMlsId||''),name:m.MemberFullName||[m.MemberFirstName,m.MemberLastName].filter(Boolean).join(' '),email:m.MemberEmail||'',phone:m.MemberDirectPhone||'',officePhone:m.MemberOfficePhone||'',license:m.MemberStateLicense||'',officeId:m.OfficeMlsId||m.OfficeKey||'',brokerage:o?.OfficeName||'',mlsId:m.MemberMlsId||'',status:m.MemberStatus||'Unknown',modified:m.ModificationTimestamp||''};
  return {id:p.id,payload:p,search:[...Object.values(p),p.phone.replace(/\D/g,''),p.officePhone.replace(/\D/g,'')].join(' ').toLowerCase(),status:p.status,brokerage:p.brokerage};
 });
 if(records.some(r=>r.id==='hmls:')||new Set(records.map(r=>r.id)).size!==records.length)throw Error('Invalid member identities');
 await db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(612120701)`;
  const current=await tx.$queryRaw<{checkedAt:Date|null}[]>`SELECT "checkedAt" FROM "MlsDirectorySync" WHERE id='heartland'`;
  if(current[0]?.checkedAt&&current[0].checkedAt>new Date(input.checkedAt))throw Error('Older snapshot');
  await tx.$executeRaw`DELETE FROM "MlsDirectoryMember"`;
  await tx.$executeRaw`INSERT INTO "MlsDirectoryMember" SELECT id,payload,search,status,brokerage FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS r(id text,payload jsonb,search text,status text,brokerage text)`;
  await tx.$executeRaw`DELETE FROM "MlsDirectoryOffice"`;
  const offices=input.offices.map(o=>({id:'hmls:'+(o.OfficeKey||o.OfficeMlsId),payload:o}));
  await tx.$executeRaw`INSERT INTO "MlsDirectoryOffice" SELECT id,payload FROM jsonb_to_recordset(${JSON.stringify(offices)}::jsonb) AS r(id text,payload jsonb)`;
  await tx.$executeRaw`INSERT INTO "MlsDirectorySync" (id,"checkedAt","publishedAt",error) VALUES ('heartland',${new Date(input.checkedAt)},NOW(),NULL) ON CONFLICT(id) DO UPDATE SET "checkedAt"=EXCLUDED."checkedAt","publishedAt"=NOW(),error=NULL`;
 },{timeout:60000,maxWait:10000});
 console.log(JSON.stringify({published:records.length,offices:input.offices.length,checkedAt:input.checkedAt}));
}
main().catch(()=>{console.error('Directory publication failed');process.exitCode=1;}).finally(()=>db.$disconnect());
