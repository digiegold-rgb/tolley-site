"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";

const preferences = ["system", "light", "dark"] as const;
type Preference = (typeof preferences)[number];
const themeKey = "tolley:housing-theme";
const themeEvent = "tolley:housing-theme-change";

function savedPreference(): Preference {
  const current = document.getElementById("housing-frame")?.dataset.housingTheme;
  return current === "light" || current === "dark" ? current : "system";
}

function subscribe(onChange: () => void) {
  function sync(event: StorageEvent) {
    if (event.key !== themeKey && event.key !== null) return;
    const frame = document.getElementById("housing-frame");
    if (frame) frame.dataset.housingTheme = event.newValue ?? "system";
    onChange();
  }
  window.addEventListener("storage", sync);
  window.addEventListener(themeEvent, onChange);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(themeEvent, onChange);
  };
}

export function HousingThemeSelect() {
  const preference = useSyncExternalStore(subscribe, savedPreference, () => null);
  useLayoutEffect(() => {
    try {
      const stored = window.localStorage.getItem(themeKey);
      const frame = document.getElementById("housing-frame");
      if (frame && (stored === "light" || stored === "dark")) {
        frame.dataset.housingTheme = stored;
        window.dispatchEvent(new Event(themeEvent));
      }
    } catch {
      // System colors remain available when storage cannot be read.
    }
  }, []);

  function changeTheme(next: Preference) {
    const frame = document.getElementById("housing-frame");
    if (frame) frame.dataset.housingTheme = next;
    try {
      window.localStorage.setItem(themeKey, next);
    } catch {
      // The current selection still works when storage is unavailable.
    }
    window.dispatchEvent(new Event(themeEvent));
  }

  return (
    <label className="housing-theme-label">
      <span className="sr-only">Housing color theme</span>
      <select value={preference ?? "system"} disabled={preference === null} onChange={event => changeTheme(event.target.value as Preference)}>
        {preferences.map(option => <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}
      </select>
    </label>
  );
}

const navigation = [
  { href: "/housing/search", label: "Find homes" },
  { href: "/housing/sell", label: "Sell your home" },
  { href: "/housing/compare", label: "Compare" },
  { href: "/housing#market", label: "Market updates" },
  { href: "/housing/agents", label: "Connect assistant" },
];

export function HousingNavigation() {
  const pathname = usePathname();
  return (
    <nav className="housing-nav" aria-label="Housing">
      {navigation.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function CopyConnectorUrl({ url }: { url: string }) {
  const [status, setStatus] = useState("");
  return (
    <div>
      <div className="housing-connector-url">
        <input aria-label="Connector URL" type="url" value={url} readOnly onFocus={event => event.currentTarget.select()} />
        <button type="button" className="housing-primary" onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setStatus("Connector URL copied.");
          } catch {
            setStatus("Select the URL and copy it from the field.");
          }
        }}>Copy connector URL</button>
      </div>
      <p role="status" className="housing-copy-status">{status}</p>
    </div>
  );
}
