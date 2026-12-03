import test from "node:test";
import assert from "node:assert/strict";
import { estimateSellerProceeds, emptySellerWorksheet } from "../lib/seller-proceeds";
import { sellerPricingFields } from "../lib/seller-pricing-request";

test("withholds net proceeds without sale price and distinguishes zero from unknown",()=>{
  assert.equal(estimateSellerProceeds(emptySellerWorksheet).remaining,null);
  const partial=estimateSellerProceeds({...emptySellerWorksheet,salePrice:"300000",payoff:"0"});
  assert.equal(partial.remaining,300000);
  assert.equal(partial.unknown.length,4);
  assert.ok(!partial.unknown.includes("Mortgage and lien payoffs"));
});
test("calculates independently entered sale costs in cents and preserves a negative result",()=>{
  const input={...emptySellerWorksheet,salePrice:"250,000.55",listingFee:"2.25",payoff:"180000",buyerBroker:"1000",closing:"1750.25",concessions:"2500"};
  const estimate=estimateSellerProceeds(input);
  assert.deepEqual(estimate.unknown,[]);
  assert.equal(estimate.deductions,190875.26);
  assert.equal(estimate.remaining,59125.29);
  assert.equal(estimateSellerProceeds({...input,feeMode:"dollars",listingFee:"3000",payoff:"260000"}).remaining,-18249.7);
});
test("rejects negative, unlimited, excessive precision and unreasonable percentage inputs",()=>{
  for(const [key,value] of [["listingFee","110"],["closing","-45"],["payoff","Infinity"],["salePrice","0"],["salePrice","2.333"],["salePrice","3,00"]]){
    const result=estimateSellerProceeds({...emptySellerWorksheet,salePrice:"400000",[key]:value});
    assert.equal(result.remaining,null);assert.ok(result.invalid.length>0);
  }
});
test("saves the seller's requested property and context with a fixed seller intent; excludes worksheet inputs",()=>{
  const data=new FormData();
  for(const [key,value] of Object.entries({intent:"buyer",address:"  Synthetic address, Example  ",timeline:"30_days",situation:"Considering repairs or updates",notes:"Compare as-is and repaired",payoff:"90000",email:"synthetic@example.invalid"}))data.set(key,value);
  assert.deepEqual(sellerPricingFields(data,"Independence"),{
    intent:"seller",address:"Synthetic address, Example",timeline:"30_days",situation:"Considering repairs or updates",
    notes:"Requested a comparative market analysis from Jared.\nArea viewed: Independence.\nCompare as-is and repaired",
  });
  data.set("situation","unrecognized");data.set("timeline","unrecognized");
  assert.equal(sellerPricingFields(data,"").timeline,"exploring");
  assert.equal(sellerPricingFields(data,"").situation,"Not sure yet");
});
