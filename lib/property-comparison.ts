import {getPublicProperty} from "@/lib/property-store";
import {calculateMortgage} from "@/lib/mortgage-calculator";
import {directions,estimateInputs,extraCosts,defaultRoute,type CostOverrides,type RoutePreferences} from "@/lib/buyer-workspace";
export async function compareProperty(mlsId:string,costs:CostOverrides={},destinations:string[]=[],route:RoutePreferences=defaultRoute){
  const result=await getPublicProperty({mlsId});const home=result.properties[0];
  if(!home)return {...result,comparison:null};
  const estimate=calculateMortgage(estimateInputs(home.price,costs));
  const extras=Object.fromEntries(extraCosts.map(key=>[key,costs[key]??null]));
  const knownExtras=Object.values(extras).reduce<number>((sum,value)=>sum+(value??0),0);
  return {...result,comparison:{kind:"editable_scenario_not_a_quote",assumptions:estimate.input,
    monthlyHousing:estimate.monthly,cashToClose:estimate.cashToClose,additionalMonthlyCosts:extras,
    knownMonthlySubtotal:estimate.monthly+knownExtras,additionalCostsProvided:extraCosts.every(key=>costs[key]!==undefined),
    explanation:"Only listing price is sourced from the listing unless overridden. Financing, tax, insurance and HOA inputs are assumptions, not verified property costs. Missing additional expenses are unknown, not zero. Current owner loan balance and insurance are unavailable.",
    travel:destinations.map(destination=>({destination,directionsUrl:directions([home.address,home.city,home.state,home.zip].join(", "),destination,route),minutes:null,miles:null})),
    travelNote:"Open Google Maps to evaluate traffic and departure/arrival time. These links are not measured travel estimates.",
    comparisonUrl:"https://www.tolley.io/housing/compare?mlsId="+encodeURIComponent(mlsId)}};
}
