"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function Review({ id, endpoint='/api/hq/housing-qualification' }: { id: string; endpoint?:string }) {
  const [status, setStatus] = useState("");
  const router = useRouter();
  async function save(qualified: boolean) {
    setStatus("Saving…");
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ actionId: id, qualified }) });
      if (!res.ok) throw new Error();
      setStatus("Saved"); router.refresh();
    } catch { setStatus("Unable to save. Try again."); }
  }
  return <span className="inline-flex gap-3"><button disabled={status === "Saving…"} onClick={() => save(true)}>Qualified</button>
    <button disabled={status === "Saving…"} onClick={() => save(false)}>Unqualified</button><span role="status">{status}</span></span>;
}
