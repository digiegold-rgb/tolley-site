"use client";
import { useEffect, useState } from "react";
import RosterImport from "./RosterImport";
type Review = {
    userId: string;
    revision: number;
    legalName: string;
    agentEmail: string;
    licenseState: string;
    licenseNumber: string;
    status: string;
    registryEvidence: unknown;
    notes:string;
    approvalMethod:string;
    verificationSource:string;
};
export default function AgentReviews() { const [rows, setRows] = useState<Review[]>([]), [message, setMessage] = useState(""); async function load() { const r = await fetch("/api/hq/tagent-reviews"); if (!r.ok)
    throw new Error("Unable to load reviews"); setRows(await r.json()); } useEffect(() => { load().catch(e => setMessage(e.message)); }, []); return <main className="p-6 space-y-6"><h1 className="text-2xl">T-Agent identity and Heartland reviews</h1><p role="status">{message}</p><RosterImport/><button onClick={()=>void load().catch(e=>setMessage(e.message))}>Refresh reviews</button>{rows.map(row => <form key={`${row.userId}:${row.revision}`} className="border rounded p-4 space-y-3" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const r = await fetch("/api/hq/tagent-reviews", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: row.userId, revision: row.revision, status: f.get("status"), notes: f.get("notes"), ...Object.fromEntries(["identityConfirmed", "emailConfirmed", "licenseConfirmed", "heartlandConfirmed"].map(k => [k, f.get(k) === "on"])) }) }); if (!r.ok) {
    setMessage((await r.json()).error);
    return;
} setMessage("Review recorded"); await load(); }}><h2>{row.legalName} — {row.status}</h2><p>Method: {row.approvalMethod} · Source: {row.verificationSource} · {row.notes}</p><p>{row.agentEmail} · {row.licenseState} {row.licenseNumber}</p><pre className="whitespace-pre-wrap">{JSON.stringify(row.registryEvidence, null, 2)}</pre>{[["identityConfirmed", "I verified this person owns this identity"], ["emailConfirmed", "I verified ownership of the agent email"], ["licenseConfirmed", "I verified the active license belongs to this person"], ["heartlandConfirmed", "I verified current Heartland membership"]].map(([name, label]) => <label className="block" key={name}><input type="checkbox" name={name}/>{label}</label>)}<textarea name="notes" required placeholder="Evidence and review notes" className="block bg-slate-900 p-2"/><select name="status" className="bg-slate-900"><option value="approved">Approve</option><option value="rejected">Reject</option><option value="revoked">Revoke</option></select><button>Save decision</button></form>)}</main>; }
