"use client";
import { HousingEmailPreference } from "@/components/housing/email-preference";
import { useRef, useState, type FormEvent } from "react";
import { trackEvent } from "@/components/analytics/site-tracker";
import { HM_CONTACT_PHONE } from "@/lib/homes";
import { saveSellerConsult } from "@/lib/seller-consult-client";
import { preparationChoices, sellerPricingFields } from "@/lib/seller-pricing-request";

const input="mt-1 block w-full rounded-lg border border-(--tolley-line) bg-(--tolley-surface) px-3 py-2.5 text-(--tolley-text)";
export function SellerPricingReview({areaLabel}:{areaLabel:string}) {
  const requestId=useRef<string | null>(null);
  const [state,setState]=useState<"idle"|"saving"|"saved"|"error">("idle");
  const [error,setError]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(state==="saving")return;
    const data=new FormData(event.currentTarget);
    if(!String(data.get("phone") || "").trim() && !String(data.get("email") || "").trim()) {
      setState("error");setError("Enter a phone number or email so Jared can reply.");return;
    }
    if(!String(data.get("name") || "").trim() || !String(data.get("address") || "").trim()) {
      setState("error");setError("Enter your name and the property’s street address and city.");return;
    }
    setState("saving");setError("");
    try {
      requestId.current ||= crypto.randomUUID();
      trackEvent("homes","inquiry_submit","Seller pricing review");
      await saveSellerConsult(requestId.current,data,sellerPricingFields(data,areaLabel));
      setState("saved");trackEvent("homes","inquiry_success","Seller pricing review");
    } catch(e) {
      setState("error");setError(e instanceof Error?e.message:"Your request was not saved. Please try again.");
    }
  }
  return <section id="pricing-review" aria-labelledby="seller-review-title" className="housing-panel scroll-mt-6">
    <h2 id="seller-review-title" className="text-2xl font-semibold">Get your personal selling plan</h2>
    <p className="housing-muted mt-2 max-w-3xl">Ask Jared for a supported price range, estimated proceeds and practical preparation steps. He’ll review recent comparable sales, competing listings and your home’s condition, then discuss a pricing range and next steps with you.</p>
    {state==="saved" ? <div className="housing-notice mt-5" role="status"><strong>Your pricing review request is saved.</strong><p>Jared will reply using the contact details you provided. You can also <a className="underline" href={"tel:+1"+HM_CONTACT_PHONE.replace(/\D/g,"")}>call {HM_CONTACT_PHONE}</a>.</p></div> :
    <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
      {areaLabel && <p className="housing-muted text-sm sm:col-span-2">Market area included with this request: {areaLabel}.</p>}
      <label className="sm:col-span-2">Property street address and city<input name="address" autoComplete="street-address" maxLength={200} className={input} required/></label>
      <label>Property city<input name="sellerCity" autoComplete="address-level2" maxLength={100} className={input} required/></label>
      <label>Preferred reply<select name="preferredContact" className={input}><option value="phone">Phone call</option><option value="email">Email</option></select></label>
      <label>When are you thinking of selling?<select name="timeline" className={input} defaultValue="exploring"><option value="exploring">Exploring my options</option><option value="asap">As soon as possible</option><option value="30_days">Within 30 days</option><option value="90_days">Within 90 days</option></select></label>
      <label>Where are you with preparation?<select name="situation" className={input}>{preparationChoices.map(choice=><option key={choice}>{choice}</option>)}</select></label>
      <label className="sm:col-span-2">What should Jared know about the home? (optional)<textarea name="notes" rows={3} maxLength={1600} className={input} placeholder="Size, recent improvements, condition, or a question about selling as-is…"/></label>
      <label className="sm:col-span-2">Your name<input name="name" autoComplete="name" maxLength={120} className={input} required/></label>
      <fieldset className="sm:col-span-2"><legend className="mb-2 font-semibold">How can Jared reach you? Enter a phone number or email.</legend>
        <div className="grid gap-4 sm:grid-cols-2"><label>Phone<input name="phone" type="tel" autoComplete="tel" maxLength={40} className={input}/></label>
        <label>Email<input name="email" type="email" autoComplete="email" maxLength={200} className={input}/></label></div></fieldset>
      <label className="sm:col-span-2">How did you find Jared? (optional)<input name="source" maxLength={300} className={input}/></label>
      <HousingEmailPreference/>
    {error && <p role="alert" className="housing-warning sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2"><button className="housing-primary" disabled={state==="saving"}>{state==="saving"?"Saving…":"Request my pricing review"}</button>
        <p className="housing-muted mt-2 text-sm">By submitting, you’re asking Jared to contact you about this property. <a className="underline" href="/privacy">Privacy policy</a></p></div>
    </form>}
  </section>;
}
