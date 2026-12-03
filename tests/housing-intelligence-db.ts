import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma";
import { reserveHousingSpend } from "../lib/housing-intelligence/budget";
import { dossier, searchParcels } from "../lib/housing-intelligence/evidence";
import { qualificationReport } from "../lib/housing-intelligence/outcomes";
const testDb = new URL(process.env.DATABASE_URL || "http://missing");
if (!["localhost","127.0.0.1"].includes(testDb.hostname) || process.env.HOUSING_DISPOSABLE_DB !== "1")
  throw new Error("Requires a disposable local database.");
async function run() {
  const runId = randomUUID();
  const service = "housing-test-"+runId;
  const created = await prisma.leadAction.create({ data:{subsite:"housing",action:"ask_about_my_home",
    receiptToken:runId,structured:{timeline:"asap",notes:"excluded private note"}} });
  try {
    const address = "123 Integration "+runId;
    const listing = await prisma.listing.create({data:{id:runId,mlsId:runId,status:"Active",address,photoUrls:[]}});
    const parcel = await prisma.parcel.create({data:{id:runId,regridId:runId,listingId:listing.id,address,taxamt:0,owner:"Fixture"}});
    await prisma.narrprImport.createMany({data:[
      {address,matchedListingId:listing.id,mortgageData:[{date:"2020-02-03",amount:120000,lender:"Recorded bank",payoff:45000}],userId:runId,importType:"rich_detail",status:"merged"},
      {address,matchedListingId:listing.id,mortgageData:[{amount:88000}],userId:runId,importType:"rich_detail",status:"pending"},
      {address,mortgageData:[{amount:200000}],userId:runId,importType:"rich_detail",status:"merged"},
    ]});
    assert.equal((await searchParcels(address))[0].id,parcel.id);
    const evidence = await dossier(parcel.id);
    assert.equal(evidence?.parcel.taxamt,0);
    assert.deepEqual(evidence?.mortgages.map(m=>m.amount),[120000]);
    assert.equal(JSON.stringify(evidence).includes("45000"),false);
    const before = await qualificationReport(prisma);
    await prisma.housingQualification.create({data:{actionId:created.id,reviewerId:"test-owner",qualified:true}});
    assert.equal((await qualificationReport(prisma)).reviewed,before.reviewed+1);
    const same = await Promise.all(Array.from({length:5},()=>reserveHousingSpend(service,"same",1)));
    assert.equal(same.filter(Boolean).length,1);
    const competing = await Promise.all([reserveHousingSpend(service,"one",5001),reserveHousingSpend(service,"two",5001)]);
    assert.equal(competing.filter(Boolean).length,1);
    assert.equal(await reserveHousingSpend(service,"excess",10000),false);
    assert.equal(await reserveHousingSpend(service,"invalid",0),false);
    console.log("Matched dossier evidence, unknown payoff, qualification query, budget deduplication, race and cap verified.");
  } finally {
    await prisma.narrprImport.deleteMany({where:{userId:runId}});
    await prisma.parcel.deleteMany({where:{id:runId}});
    await prisma.listing.deleteMany({where:{id:runId}});
    await prisma.housingServiceSpend.deleteMany({where:{service}});
    await prisma.leadAction.delete({where:{id:created.id}});
  }
}
run().catch(e=>{console.error(e); process.exitCode=1;}).finally(()=>prisma.$disconnect());
