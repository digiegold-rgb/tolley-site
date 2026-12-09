"use client";
import { useEffect, useState } from "react";

export function useLtx25Capabilities() {
  const [state, setState] = useState({ready:false,profiles:[] as string[]});
  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const response = await fetch("/api/generate/ltx25", { cache: "no-store" });
        const result = response.ok ? await response.json() : null;
        if (mounted) setState({ready:result?.ready === true, profiles:result?.ready ? (result.profiles || ["720p:5"]) : []});
      } catch { if (mounted) setState({ready:false,profiles:[]}); }
    };
    void check();
    const timer = setInterval(check, 60000);
    return () => { mounted = false; clearInterval(timer); };
  }, []);
  return state;
}

export function useLtx25Ready() { return useLtx25Capabilities().ready; }
