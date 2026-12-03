export const sellerDeductions = [
  { key:"payoff",label:"Mortgage and lien payoffs" },
  { key:"listingFee",label:"Listing brokerage fee" },
  { key:"buyerBroker",label:"Seller-paid buyer brokerage compensation" },
  { key:"closing",label:"Other closing costs and prorations" },
  { key:"concessions",label:"Seller credits and repairs" },
] as const;
export type SellerCostKey = typeof sellerDeductions[number]["key"];
export type SellerWorksheet = Record<SellerCostKey | "salePrice",string> & {feeMode:"percent"|"dollars"};

export const emptySellerWorksheet:SellerWorksheet={
  salePrice:"",payoff:"",listingFee:"",buyerBroker:"",closing:"",concessions:"",feeMode:"percent",
};

function decimal(value:string,max:number):number|null {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) return null;
  const amount=Number(value.replaceAll(",",""));
  return amount<=max ? Math.round(amount*100) : null;
}
export function estimateSellerProceeds(input:SellerWorksheet) {
  const invalid:string[]=[];
  const price=decimal(input.salePrice.trim(),100000000);
  if(input.salePrice.trim() && (price===null || price===0)) invalid.push("Sale price");
  let deductions=0;
  const unknown:string[]=[];
  for(const {key,label} of sellerDeductions) {
    const raw=input[key].trim();
    if (!raw) {unknown.push(label);continue;}
    const percent=key==="listingFee" && input.feeMode==="percent";
    const value=decimal(raw,percent?100:100000000);
    if(value===null) {invalid.push(label);continue;}
    deductions+=percent ? Math.round((price??0)*value/10000) : value;
  }
  return {
    invalid,unknown,deductions:deductions/100,
    remaining:price && invalid.length===0 ? (price-deductions)/100 : null,
  };
}
