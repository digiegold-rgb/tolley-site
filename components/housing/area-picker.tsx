"use client";

import { useEffect, useRef } from "react";
import styles from "./area-picker.module.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HOUSING_AREA_COOKIE, housingAreas, type HousingAreaSelection } from "@/lib/housing-area";

function remember(id: string) {
  document.cookie = `${HOUSING_AREA_COOKIE}=${encodeURIComponent(id)}; Path=/; Max-Age=15552000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
}

export function HousingAreaPicker({ selection, path = "/housing" }: { selection: HousingAreaSelection; path?: "/housing" | "/housing/sell" }) {
  const router = useRouter();
  const chips=useRef<HTMLElement>(null);
  useEffect(()=>{
    const nav=chips.current;
    if (!nav) return;
    function revealSelection() {
      const selected=nav?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!nav || !selected || nav.scrollWidth<=nav.clientWidth) return;
      const rail=nav.getBoundingClientRect(),chip=selected.getBoundingClientRect();
      if (chip.left<rail.left) nav.scrollLeft+=chip.left-rail.left-4;
      else if (chip.right>rail.right) nav.scrollLeft+=chip.right-rail.right+4;
    }
    revealSelection();
    const observer=new ResizeObserver(revealSelection);
    observer.observe(nav);
    return ()=>observer.disconnect();
  },[selection.area.id]);
  const href = (id: string) => `${path}?area=${encodeURIComponent(id)}`;
  return <section className={`housing-area-picker mb-6 ${styles.picker}`} aria-label="Choose your housing area">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p className="text-lg font-semibold">Your area: {selection.area.name}, {selection.area.state}</p>
      <p className="housing-muted text-sm">{selection.reason === "approximate" ? "Suggested from approximate network location—not your home address." : selection.reason === "saved" ? "Remembered on this device. You can change it anytime." : selection.reason === "default" ? "Start in Independence, or choose your area." : "Showing your selected area."}</p>
    </div>
    <nav ref={chips} className={`housing-area-buttons mt-3 ${styles.chips}`} aria-label="Popular Kansas City areas">
      {housingAreas.filter(area=>area.primary).map(area=><Link key={area.id} href={href(area.id)} onClick={()=>remember(area.id)} aria-current={selection.area.id===area.id ? "page" : undefined}>{area.name}{area.name === "Kansas City" || area.state === "KS" ? `, ${area.state}` : ""}</Link>)}
    </nav>
    <details className="housing-area-more mt-3"><summary>More cities &amp; location preferences</summary>
      <form action={path} method="get" className="mt-3 flex flex-wrap items-end gap-3" onSubmit={event=>remember(String(new FormData(event.currentTarget).get("area")))}>
        <label className="text-sm font-semibold">Choose any metro city<select name="area" defaultValue={selection.area.id} key={selection.area.id} className="block mt-1 rounded-lg border p-2" onChange={event=>{remember(event.currentTarget.value);router.push(href(event.currentTarget.value));}}>
          {(["MO","KS"] as const).map(state=><optgroup key={state} label={state === "MO" ? "Missouri" : "Kansas"}>{housingAreas.filter(area=>area.state===state).map(area=><option value={area.id} key={area.id}>{area.name}, {state}</option>)}</optgroup>)}
        </select></label>
        <button className="housing-secondary" type="submit">Show area</button>
        <button className="housing-link underline text-sm" type="button" onClick={()=>{document.cookie=`${HOUSING_AREA_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;router.push(path);router.refresh();}}>Forget saved area</button>
      </form>
      <p className="housing-muted mt-3 text-sm">We use the hosting network’s approximate city when available. It can be wrong, especially with a VPN or mobile connection. Your selection is remembered for six months; it does not identify your property. <Link className="underline" href="/privacy">Privacy</Link></p>
    </details>
  </section>;
}
