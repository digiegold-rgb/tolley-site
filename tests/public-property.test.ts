import test from "node:test";
import assert from "node:assert/strict";
import {projectPublicProperty,propertyView,PropertyLookupSchema,PropertySearchSchema,isFreshPropertyFeed,normalizePropertyText} from "../lib/property-public";
import {propertyFixture} from "./fixtures/public-property";

test("positive allowlist never copies research, contacts, media, or raw MLS data",()=>{
  const p=projectPublicProperty(propertyFixture())!;assert.ok(p);assert.equal(p.baths,2.5);
  const result=JSON.stringify(propertyView(p,new Date().toISOString()));
  for(const forbidden of ["SECRET","PrivateRemarks","OwnerPhone","score","Media","_firstObservedPrice"])assert.ok(!result.includes(forbidden),forbidden);
});
test("display flags, use cases and off-market statuses fail closed",()=>{
  for(const change of [{MlgCanView:false},{MlgCanView:undefined},{MlgCanUse:["BO"]},{MlgCanUse:undefined},{InternetEntireListingDisplayYN:false},{InternetAddressDisplayYN:false},{StandardStatus:"Expired"},{StandardStatus:"Coming Soon"},{ListOfficeName:null},{ListAgentFullName:null},{AttributionContact:null},{StreetName:null},{ModificationTimestamp:"invalid"}])assert.equal(projectPublicProperty(propertyFixture(change)),null,JSON.stringify(change));
});
test("missing dimensions remain unknown and address normalization cannot create wildcards",()=>{
  const p=projectPublicProperty(propertyFixture({BedroomsTotal:undefined,LivingArea:undefined,BathroomsFull:undefined,BathroomsHalf:undefined}))!;
  assert.equal(p.beds,null);assert.equal(p.baths,null);assert.equal(p.sqft,null);
  assert.equal(normalizePropertyText("100 Example Ln'; DROP %_"),"100 example ln drop");
});
test("stale and future feed timestamps cannot be served",()=>{
  const now=Date.now();assert.ok(isFreshPropertyFeed(new Date(now-60000),now));
  for(const value of [new Date(now-1800000),new Date(now+120000),"invalid"])assert.equal(isFreshPropertyFeed(value,now),false);
});
test("bounded search and exact lookup reject ambiguous or bulk request shapes",()=>{
  assert.ok(PropertySearchSchema.safeParse({city:"Independence",maxPrice:"300000"}).success);
  for(const value of [{},{query:"%_"},{city:"KC",limit:5000},{city:"KC",minPrice:500,maxPrice:100}])assert.equal(PropertySearchSchema.safeParse(value).success,false);
  for(const value of [{},{mlsId:"HMSTEST001",address:"100 Example Lane"},{mlsId:"../../private"}])assert.equal(PropertyLookupSchema.safeParse(value).success,false);
});
test("read-time schema rejects a corrupted record with extra private fields",()=>{
  const p=projectPublicProperty(propertyFixture())!;
  assert.throws(()=>propertyView({...p,PrivateRemarks:"SECRET"} as typeof p,new Date().toISOString()));
});

test("map pins use only complete in-region MLS observations on eligible listings",()=>{
  const fixture=propertyFixture({Latitude:39.0997,Longitude:-94.5786});
  const eligible=projectPublicProperty(fixture)!;
  assert.deepEqual(eligible.coordinates,{latitude:39.0997,longitude:-94.5786});
  for(const fields of [{InternetAddressDisplayYN:false},{InternetEntireListingDisplayYN:false},{MlgCanView:false},{MlgCanUse:["BO"]},{StandardStatus:"Closed"}]) {
    assert.equal(projectPublicProperty({...fixture,...fields}),null);
  }
  for(const fields of [{Latitude:null},{Longitude:undefined},{Latitude:"39.1"},{Longitude:NaN},
    {Latitude:Infinity},{Latitude:0,Longitude:0},{Latitude:-94,Longitude:39},{Latitude:39,Longitude:-74}]) {
    const row=projectPublicProperty({...fixture,...fields});
    assert.ok(row);
    assert.equal(row.coordinates,null);
  }
  const old={...eligible};
  delete old.coordinates;
  assert.equal(propertyView(old,new Date().toISOString()).coordinates,undefined);
  const corrupted={...eligible,coordinates:{latitude:39,longitude:-94,owner:"secret"}};
  assert.throws(()=>propertyView(corrupted,new Date().toISOString()));
});
