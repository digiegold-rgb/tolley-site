export const preparationChoices = ["Not sure yet","Ready to list as it is","Considering repairs or updates","Need help with belongings","Want to compare options before spending"] as const;
const timelines = ["exploring","asap","30_days","90_days"] as const;

function text(data:FormData,name:string,limit:number) {
  const value=data.get(name);
  return typeof value==="string" ? value.trim().slice(0,limit) : "";
}
export function sellerPricingFields(data:FormData,areaLabel:string) {
  const timeline=text(data,"timeline",32);
  const situation=text(data,"situation",100);
  const notes=[
    "Requested a comparative market analysis from Jared.",
    areaLabel ? `Area viewed: ${areaLabel.slice(0,100)}.` : "",
    text(data,"notes",1600),
  ].filter(Boolean).join("\n");
  return {
    intent:"seller" as const,
    address:text(data,"address",200),
    timeline:timelines.find(item=>item===timeline) ?? "exploring",
    situation:preparationChoices.find(item=>item===situation) ?? preparationChoices[0],
    notes,
  };
}
