"use client";
import { useState } from "react";
type Account = { id: string; email: string; emailVerified: string | null; blocked: boolean; eligible: boolean };
export default function Access({endpoint='/api/hq/housing-access'}:{endpoint?:string}) {
  const [accounts,setAccounts] = useState<Account[]>([]);
  const [email,setEmail] = useState("");
  const [status,setStatus] = useState("");
  async function load() {
    setStatus("Loading…");
    try {
      const res = await fetch(endpoint+(email.trim() ? "?email="+encodeURIComponent(email.trim()) : ""), { cache:"no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setAccounts(data.accounts); setStatus(data.accounts.length ? "" : "No accounts found.");
    } catch { setStatus("Unable to read accounts."); }
  }
  async function change(a: Account) {
    setStatus("Saving…");
    try {
      const res = await fetch(endpoint, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({userId:a.id,blocked:!a.blocked}) });
      if (!res.ok) throw new Error();
      await load();
    } catch { setStatus("Unable to save access."); }
  }
  return <section><h2 className="text-xl font-semibold">Property assistant accounts</h2>
    <form onSubmit={e=>{e.preventDefault();void load();}}><label>Exact account email (optional) <input type="email" value={email} onChange={e=>setEmail(e.target.value)} className="rounded border p-1"/></label> <button className="underline">Find accounts</button></form><p role="status">{status}</p>
    <ul>{accounts.map(a=><li key={a.id}>{a.email} · {a.emailVerified ? "verified" : "email unverified"} · {a.eligible ? "eligible" : "ineligible"} · {a.blocked ? "HQ block active" : "no HQ block"} · <button className="underline" disabled={status==="Saving…"} onClick={()=>change(a)}>{a.blocked ? "Remove block" : "Block assistant access"}</button></li>)}</ul></section>;
}
