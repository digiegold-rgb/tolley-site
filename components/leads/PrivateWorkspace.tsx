"use client";
import { useEffect, useState } from "react";
import VerifyAgentEmail from "./VerifyAgentEmail";
type Entry = {
    id: string;
    name: string;
    kind: string;
};
async function api(path: string, method = "GET", body?: unknown) { const r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); const data = await r.json(); if (!r.ok)
    throw new Error(data.error || "Request failed"); return data; }
export default function PrivateWorkspace() {
    const [entries, setEntries] = useState<Entry[]>([]), [parent, setParent] = useState<string | null>(null), [trail, setTrail] = useState<(string | null)[]>([]), [message, setMessage] = useState(""), [verification, setVerification] = useState("Not submitted"), [key, setKey] = useState(""), [keys, setKeys] = useState<{
        id: string;
        name: string;
    }[]>([]);
    const refresh = () => api(`/api/tagent/entries${parent ? `?parentId=${encodeURIComponent(parent)}` : ""}`).then(setEntries);
    useEffect(() => { api(`/api/tagent/entries${parent ? `?parentId=${encodeURIComponent(parent)}` : ""}`).then(setEntries).catch(e => setMessage(e.message)); }, [parent]);
    useEffect(() => { api("/api/tagent/verification").then(v => setVerification(v?.status === "approved" && !v.accessVerified ? "Renewal required" : v?.status ?? "Not submitted")).catch(e => setMessage(e.message)); api("/api/tagent/keys").then(setKeys).catch(e => setMessage(e.message)); }, []);
    useEffect(()=>{const refreshStatus=()=>{api("/api/tagent/verification").then(v=>setVerification(v?.status==="approved"&&!v.accessVerified?"Renewal required":v?.status??"Not submitted")).catch(e=>setMessage(e.message));};window.addEventListener("tagent-verification-changed",refreshStatus);return ()=>window.removeEventListener("tagent-verification-changed",refreshStatus);},[]);
    async function run(fn: () => Promise<void>) { try {
        setMessage("");
        await fn();
    }
    catch (e) {
        setMessage(e instanceof Error ? e.message : "Unable to save");
    } }
    return <main className="mx-auto max-w-3xl space-y-8 p-6 text-white"><h1 className="text-3xl">Your private T-Agent workspace</h1><p>Free account storage. Files and folders belong only to your account.</p><p role="status">{message}</p>
 <section className="space-y-3"><h2 className="text-xl">Files and folders</h2>{parent && <button onClick={() => { setParent(trail.at(-1) ?? null); setTrail(trail.slice(0, -1)); }}>Back</button>}
 <form onSubmit={e => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); void run(async () => { await api("/api/tagent/entries", "POST", { name: f.get("name"), kind: f.get("kind"), text: f.get("text"), parentId: parent }); form.reset(); await refresh(); }); }} className="flex flex-col gap-2"><input className="bg-slate-900 p-2" name="name" placeholder="Name" required maxLength={200}/><select name="kind" className="bg-slate-900 p-2"><option value="note">Note</option><option value="folder">Folder</option></select><textarea name="text" className="bg-slate-900 p-2" placeholder="Note contents" maxLength={100000}/><button>Save</button></form>
 <label className="block">Upload a file (up to 1 MB)<input type="file" onChange={e => { const file = e.target.files?.[0]; if (!file)
        return; void run(async () => { if (file.size > 1024 * 1024)
        throw new Error("Maximum file size is 1 MB"); const bytes = new Uint8Array(await file.arrayBuffer()); let raw = ""; for (const b of bytes)
        raw += String.fromCharCode(b); await api("/api/tagent/entries", "POST", { name: file.name, kind: "file", base64: btoa(raw), parentId: parent }); await refresh(); }); }}/></label>
 <ul>{entries.map(e => <li key={e.id} className="flex gap-4 p-2"><button onClick={() => { if (e.kind === "folder") {
        setTrail([...trail, parent]);
        setParent(e.id);
    }
    else
        void run(async () => { const data = await api(`/api/tagent/entries/${e.id}`); const bytes = Uint8Array.from(atob(data.base64 ?? ""), c => c.charCodeAt(0)); const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })); const a = document.createElement("a"); a.href = url; a.download = e.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }); }}>{e.kind}: {e.name}</button><button onClick={() => void run(async () => { await api(`/api/tagent/entries/${e.id}`, "DELETE"); await refresh(); })}>Delete</button></li>)}</ul></section>
 <VerifyAgentEmail/><section><h2 className="text-xl">Heartland agent verification</h2><p>Status: {verification}. Matching directory records can be approved after email and state-license checks. Jared reviews exceptions. Submitting changes starts a new review.</p><form className="flex flex-col gap-2" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(async () => { const v = await api("/api/tagent/verification", "POST", Object.fromEntries(f)); setVerification(v.status); setMessage(v.automation?.message ?? "Submitted to HQ for review."); }); }}><input className="bg-slate-900 p-2" name="legalName" placeholder="Legal name" required/><input className="bg-slate-900 p-2" name="agentEmail" type="email" placeholder="Agent email" required/><select className="bg-slate-900 p-2" name="licenseState"><option>MO</option><option>KS</option></select><input className="bg-slate-900 p-2" name="licenseNumber" placeholder="License number" required/><button>Request verification</button></form></section>
 <section className="space-y-2"><h2 className="text-xl">Connect an AI agent</h2><p>Use /api/tagent/mcp with an MCP client supporting bearer API keys. Read access is the default. Save the key when shown; it cannot be retrieved again.</p><form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(async () => { const k = await api("/api/tagent/keys", "POST", { name: f.get("name"), write: f.get("write") === "on" }); setKey(k.token); setKeys(await api("/api/tagent/keys")); }); }}><input name="name" placeholder="Connection name" className="bg-slate-900 p-2" required/><label><input name="write" type="checkbox"/>Allow saving notes</label><button>Create key</button></form>{key && <pre className="overflow-auto">{key}</pre>}{keys.map(k => <p key={k.id}>{k.name} <button onClick={() => void run(async () => { await api("/api/tagent/keys", "DELETE", { id: k.id }); setKeys(await api("/api/tagent/keys")); setKey(""); })}>Revoke</button></p>)}</section></main>;
}
