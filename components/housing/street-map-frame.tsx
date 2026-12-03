"use client";

import { useEffect, useRef, useState } from "react";
import "./street-map.css";

export const mapHeightMessage = "tolley-housing-map-height";

export function StreetMapFrame({ src, title }: { src: string; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(510);
  useEffect(() => {
    function resize(event: MessageEvent) {
      const next = event.data?.height;
      if (event.origin === window.location.origin && event.source === frame.current?.contentWindow &&
          event.data?.type === mapHeightMessage && typeof next === "number" && Number.isFinite(next)) {
        setHeight(Math.max(300, Math.min(1100, Math.ceil(next))));
      }
    }
    window.addEventListener("message", resize);
    return () => window.removeEventListener("message", resize);
  }, []);
  return <iframe ref={frame} title={title} src={src} loading="lazy" className="housing-street-frame" style={{ height }} />;
}

export function StreetMapDocument({ children }: { children: React.ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = content.current;
    if (!node) return;
    function syncTheme() {
      try {
        const theme = window.localStorage.getItem("tolley:housing-theme");
        node!.dataset.housingTheme = theme === "light" || theme === "dark" ? theme : "system";
      } catch {
        // Follow system colors when browser storage is unavailable.
      }
    }
    function sendHeight() {
      if (window.parent !== window) {
        window.parent.postMessage({type: mapHeightMessage, height: node!.scrollHeight}, window.location.origin);
      }
    }
    syncTheme();
    sendHeight();
    window.addEventListener("storage", syncTheme);
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(sendHeight);
    observer?.observe(node);
    return () => {
      window.removeEventListener("storage", syncTheme);
      observer?.disconnect();
    };
  }, []);
  return <main ref={content} className="tolley-site property-portal housing-street-document" data-housing-theme="system">{children}</main>;
}
