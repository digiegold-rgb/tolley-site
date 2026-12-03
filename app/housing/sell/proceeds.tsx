"use client";
import { useState } from "react";
import { emptySellerWorksheet, estimateSellerProceeds, sellerDeductions, type SellerWorksheet } from "@/lib/seller-proceeds";

const dollars = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
const field = "mt-1 block w-full rounded-lg border border-(--tolley-line) bg-(--tolley-surface) px-3 py-2 text-(--tolley-text)";
export function SellerProceeds() {
  const [values,setValues]=useState<SellerWorksheet>(emptySellerWorksheet);
  const result=estimateSellerProceeds(values);
  function set(key:keyof SellerWorksheet,value:string) {setValues(old=>({...old,[key]:value}));}
  return <section className="housing-panel scroll-mt-6" aria-labelledby="seller-proceeds-title" id="seller-net">
    <h2 id="seller-proceeds-title" className="text-2xl font-semibold">What could I take home?</h2>
    <p className="housing-muted mt-2 max-w-3xl">Start with a possible sale price. Enter your own costs, use zero for costs you know do not apply, and leave unknown amounts blank. These numbers stay in your browser.</p>
    <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-4 sm:grid-cols-2">
        <label className="sm:col-span-2">Possible sale price ($)<input className={field} inputMode="decimal" maxLength={16} placeholder="Enter a scenario" value={values.salePrice} onChange={e=>set("salePrice",e.target.value)}/></label>
        <label>Listing fee format<select className={field} value={values.feeMode} onChange={e=>setValues(old=>({...old,listingFee:"",feeMode:e.target.value==="percent"?"percent":"dollars"}))}><option value="percent">Percent of sale price</option><option value="dollars">Dollar amount</option></select></label>
        {sellerDeductions.map(({key,label})=><label key={key}>{label} ({key==="listingFee" && values.feeMode==="percent" ? "%" : "$"})<input className={field} inputMode="decimal" maxLength={16} placeholder="Unknown" value={values[key]} onChange={e=>set(key,e.target.value)}/></label>)}
      </div>
      <div className="housing-notice self-start space-y-3" aria-live="polite" aria-atomic="true">
        <h3 className="font-semibold">{result.unknown.length?"Balance before unknown costs":"Estimated seller proceeds"}</h3>
        <p className="text-3xl font-semibold">{result.remaining===null ? "—" : dollars.format(result.remaining)}</p>
        {result.invalid.length ? <p>Check {result.invalid.join(", ")}. Use a positive sale price and nonnegative amounts with up to two decimal places.</p> :
          result.remaining===null ? <p>Enter a sale price to see your worksheet.</p> : <p>Entered deductions total {dollars.format(result.deductions)}.{result.remaining<0 && " Your entered costs exceed the sale price."}</p>}
        {result.unknown.length>0 && <p><strong>Still unknown</strong><br/>{result.unknown.join(" · ")}</p>}
        <p className="text-sm">Ask your lender for a payoff and your closing provider for a settlement estimate. Listing fees and any buyer brokerage compensation paid by the seller are separate, negotiable amounts.</p>
      </div>
    </div>
  </section>;
}
