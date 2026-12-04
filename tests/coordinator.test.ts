import assert from 'node:assert/strict';
import test from 'node:test';
import {planInquiry,observationSchema,isFreshObservation,reviewSchema} from '../lib/acquisition/coordinator-policy';
test('matches use volunteered housing facts only',()=>{
 const plan=planInquiry({city:'Kansas City',state:'KS',budgetMax:350000,minBeds:3},{intent:'buying',promotion:'CEO',income:900000});
 assert.deepEqual(plan.query,{city:'Kansas City',zip:undefined,state:'KS',maxPrice:350000,minBeds:3,status:'Active'});
 assert.deepEqual(plan.missing,[]);
 assert.equal(planInquiry({},{intent:'buying',promotion:'CEO',income:900000}).query,null);
 assert.equal(planInquiry({budgetMax:-1},{intent:'buying'}).query,null);
});
test('health evidence is bounded and cannot spoof new connectors',()=>{
 assert.equal(observationSchema.safeParse({sources:[{id:'scraped_people',status:'ready',checkedAt:new Date().toISOString(),detail:'x'}]}).success,false);
 const source={id:'facebook' as const,status:'ready' as const,checkedAt:'2026-12-04T01:00:00Z',detail:'receipt'};
 assert.equal(observationSchema.safeParse({sources:[source,source]}).success,false);
 assert.equal(isFreshObservation(source,new Date('2026-12-04T01:14:00Z')),true);
 assert.equal(isFreshObservation(source,new Date('2026-12-04T01:16:00Z')),false);
 assert.equal(isFreshObservation(source,new Date('2026-12-04T00:00:00Z')),false);
 assert.equal(reviewSchema.safeParse({key:'2026-12-04T01',model:'local',priorities:['x','x']}).success,false);
});
