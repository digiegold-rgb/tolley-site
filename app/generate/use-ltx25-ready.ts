"use client";
import { useEffect, useState } from "react";

export function useLtx25Ready() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const response = await fetch("/api/generate/ltx25", { cache: "no-store" });
        const result = response.ok ? await response.json() : null;
        if (mounted) setReady(result?.ready === true);
      } catch { if (mounted) setReady(false); }
    };
    void check();
    const timer = setInterval(check, 60000);
    return () => { mounted = false; clearInterval(timer); };
  }, []);
  return ready;
}
