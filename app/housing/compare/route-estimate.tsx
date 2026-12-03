"use client";
import { useState } from "react";
import { directions,type RoutePreferences } from "@/lib/buyer-workspace";

export function RouteEstimate({mlsId,address,destination,route,enabled}:{mlsId:string;address:string;destination:string;route:RoutePreferences;enabled:boolean}) {
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(false);
  async function estimate() {
    setLoading(true);
    try {
      let scheduledEpoch:number|undefined;
      if (route.time) {
        const [hour,minute]=route.time.split(":").map(Number);
        const next=new Date();next.setHours(hour,minute,0,0);
        if (next.getTime()<=Date.now()+1000) next.setDate(next.getDate()+1);
        scheduledEpoch=Math.floor(next.getTime()/1000);
      }
      const res=await fetch("/api/housing/route-estimate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mlsId,destination,route,scheduledEpoch,requestId:crypto.randomUUID()})});
      const data=await res.json();
      setMessage(res.ok ? data.miles+" mi · about "+data.minutes+" min · checked "+new Date(data.checkedAt).toLocaleTimeString() : data.error || "Route estimate unavailable.");
    } catch {setMessage("Route estimate unavailable. Open Google Maps directions.");} finally {setLoading(false);}
  }
  return <div className="space-y-2 rounded-lg border p-3"><a className="underline" href={directions(address,destination,route)} target="_blank" rel="noreferrer">{route.mode} directions {route.direction==="outbound"?"to":"from"} {destination}</a>
    {enabled && <><button className="block underline" disabled={loading} onClick={estimate}>{loading?"Checking route…":"Check distance and time with Google Maps"}</button>
      <p className="text-sm">Sends this home and destination to Google Maps.</p></>}
    {message && <p role="status">{message} <span translate="no" className="whitespace-nowrap text-sm font-normal">Google Maps</span></p>}</div>;
}
