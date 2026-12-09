"use client";
import { useEffect, useState } from "react";

export function useLtx25Capabilities() {
  const [state, setState] = useState({ready:false, profiles:[] as string[], addons:false});
  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const response = await fetch("/api/generate/ltx25", { cache: "no-store" });
        const result = response.ok ? await response.json() : null;
        const ready = result?.ready === true;
        if (mounted) setState({ready, profiles: ready ? (result.profiles || ["720p:5"]) : [], addons: ready && result?.addons === true});
      } catch { if (mounted) setState({ready:false, profiles:[], addons:false}); }
    };
    void check();
    const timer = setInterval(check, 60000);
    return () => { mounted = false; clearInterval(timer); };
  }, []);
  return state;
}

export function useLtx25Ready() { return useLtx25Capabilities().ready; }
