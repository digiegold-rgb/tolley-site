"use client";
import { useState, type FormEvent } from "react";
import { requestHousingLink } from "./actions";

export function HousingEmailForm({callbackUrl}:{callbackUrl:string}) {
  const [email,setEmail]=useState("");
  const [status,setStatus]=useState<"idle"|"sending"|"sent"|"error">("idle");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(status==="sending")return;
    setStatus("sending");
    try {
      const sent=await requestHousingLink(email,callbackUrl);
      setStatus(sent ? "sent" : "error");
    } catch {setStatus("error");}
  }
  if(status==="sent")return <section role="status" className="space-y-4">
    <h2 className="text-2xl font-semibold">Check your inbox</h2>
    <p>Open the sign-in link sent to <strong>{email.trim()}</strong> on the device where you started connecting your assistant.</p>
    <button type="button" className="housing-secondary" onClick={()=>setStatus("idle")}>Use another email or resend</button>
  </section>;
  return <form onSubmit={submit} className="space-y-4">
    <label className="block font-semibold" htmlFor="housing-login-email">Your email address</label>
    <input className="block w-full rounded-lg border p-3" id="housing-login-email" type="email" autoComplete="email" maxLength={254}
      required value={email} onChange={event=>setEmail(event.currentTarget.value)}/>
    <button type="submit" className="housing-primary" disabled={status==="sending"}>{status==="sending"?"Sending…":"Email me a sign-in link"}</button>
    {status==="error" && <p role="alert">We couldn’t send your sign-in link. Check the address and try again in a few minutes.</p>}
  </form>;
}
