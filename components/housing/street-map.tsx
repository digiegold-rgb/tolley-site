"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import "leaflet/dist/leaflet.css";
import "./street-map.css";

export type MapListing = {
  id: string;
  address: string;
  locality: string;
  price: number;
  status: string;
  attribution: string;
  point: [number, number];
};

type Props = {
  label: string;
  center: [number, number];
  listings: MapListing[];
  listingNote: string;
  mapsUrl?: string;
  searchHref?: string;
  children?: ReactNode;
  embedded?: boolean;
};

const formatPrice = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function StreetMap({ label, center, listings, listingNote, mapsUrl, searchHref, children, embedded }: Props) {
  const target = embedded ? "_top" : undefined;
  const viewport = useRef<HTMLDivElement>(null);
  const revealListing = useRef<((id: string) => void) | null>(null);
  const [activeId, setActiveId] = useState("");
  const [tileStatus, setTileStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const active = listings.find(listing => listing.id === activeId);
  const [latitude, longitude] = center;

  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    let disposed = false;
    let started = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let map: import("leaflet").Map | undefined;
    let sizeObserver: ResizeObserver | undefined;

    async function load() {
      if (started) return;
      started = true;
      try {
        const leaflet = await import("leaflet");
        if (disposed || !node) return;

        map = leaflet.map(node, { scrollWheelZoom: false, zoomSnap: 1 });
        map.attributionControl.setPrefix(false);
        const bounds = leaflet.latLngBounds(listings.map(listing => listing.point));
        if (listings.length > 1 && bounds.isValid()) {
          map.fitBounds(bounds, { maxZoom: 14, padding: [35, 32] });
        } else {
          map.setView(listings[0]?.point ?? [latitude, longitude], 14);
        }
        if (map.getContainer().querySelector(".leaflet-control-zoom-in")) {
          const zoomIn = map.getContainer().querySelector(".leaflet-control-zoom-in")!;
          const zoomOut = map.getContainer().querySelector(".leaflet-control-zoom-out")!;
          zoomIn.setAttribute("aria-label", "Zoom in on street map");
          zoomOut.setAttribute("aria-label", "Zoom out on street map");
        }

        const tiles = leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          keepBuffer: 2,
          updateWhenIdle: true,
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        });
        tiles.on("tileload", () => {
          if (timeout) clearTimeout(timeout);
          if (!disposed) setTileStatus("ready");
        });
        tiles.on("load", () => {
          if (!disposed && !node.querySelector(".leaflet-tile-loaded")) setTileStatus("unavailable");
        });
        tiles.addTo(map);
        timeout = setTimeout(() => {
          if (!disposed && !node.querySelector(".leaflet-tile-loaded")) setTileStatus("unavailable");
        }, 5000);

        const markers = new Map<string, import("leaflet").Marker>();
        for (const listing of listings) {
          const text = document.createElement("span");
          const price = formatPrice.format(listing.price);
          const pinWidth = Math.max(74, price.length * 8 + 16);
          text.textContent = price;
          const accessibleLabel = `${listing.address}, ${price}, ${listing.status}`;
          const marker = leaflet.marker(listing.point, {
            icon: leaflet.divIcon({
              className: "housing-street-pin", html: text,
              iconSize: [pinWidth, 34], iconAnchor: [pinWidth / 2, 34],
            }),
            alt: accessibleLabel,
            title: accessibleLabel,
          }).addTo(map);
          const element = marker.getElement();
          element?.setAttribute("aria-label", accessibleLabel);
          element?.addEventListener("keydown", event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            setActiveId(listing.id);
          });
          marker.on("click", () => setActiveId(listing.id));
          markers.set(listing.id, marker);
        }
        revealListing.current = id => {
          const marker = markers.get(id);
          if (marker) {
            map?.setView(marker.getLatLng(), Math.max(15, map.getZoom()));
            marker.getElement()?.focus({ preventScroll: true });
          }
        };
        if (typeof ResizeObserver !== "undefined") {
          sizeObserver = new ResizeObserver(() => map?.invalidateSize({ pan: false }));
          sizeObserver.observe(node);
        }
      } catch {
        if (!disposed) setTileStatus("unavailable");
      }
    }

    const visibility = typeof IntersectionObserver === "undefined" ? undefined : new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      visibility?.disconnect();
      void load();
    });
    if (visibility) visibility.observe(node);
    else void load();

    return () => {
      disposed = true;
      revealListing.current = null;
      if (timeout) clearTimeout(timeout);
      visibility?.disconnect();
      sizeObserver?.disconnect();
      map?.remove();
    };
  }, [latitude, longitude, listings]);

  return (
    <figure className="housing-street-map">
      <div className="housing-street-heading">
        <h3>{label} street map</h3>
        <p>{listingNote}</p>
      </div>
      <div className="housing-street-stage">
        <div ref={viewport} className="housing-street-viewport" role="region" aria-label={`Interactive street map of ${label}`} />
        {tileStatus !== "ready" && (
          <p role="status" className="housing-street-message">
            {tileStatus === "unavailable" ? "Street tiles are temporarily unavailable. Browse the listing links or use the Google Maps option beside this map." : "Street map loads as you scroll into view."}
          </p>
        )}
      </div>
      <noscript><p className="housing-street-content">Use the listing links or open Google Maps with JavaScript disabled.</p></noscript>
      {active && (
        <div className="housing-street-selected" aria-live="polite">
          <div><a target={target} href={`/housing/property/${encodeURIComponent(active.id)}`}>{active.address}</a>
            <p>{active.locality} · {active.status} · {formatPrice.format(active.price)}</p>
            <p>{active.attribution}</p>
          </div>
          <a className="housing-secondary" target={target} href={`/housing/property/${encodeURIComponent(active.id)}`}>View listing</a>
        </div>
      )}
      <figcaption className="housing-street-content">
        {listings.length > 0 && (
          <details className="housing-street-list">
            <summary>Listing addresses and prices on this map</summary>
            <ul>
              {listings.map(listing => (
                <li key={listing.id}>
                  <a target={target} href={`/housing/property/${encodeURIComponent(listing.id)}`}>{listing.address} · {formatPrice.format(listing.price)}</a>
                  <small>{listing.locality} · {listing.status} · {listing.attribution}</small>
                  {tileStatus === "ready" && <button type="button" onClick={() => {
                    setActiveId(listing.id);
                    revealListing.current?.(listing.id);
                    viewport.current?.scrollIntoView({ block: "nearest" });
                  }}>Show on map <span className="sr-only">{listing.address}</span></button>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {children}
        <div className="housing-street-links">
          {searchHref && <a target={target} href={searchHref}>Browse listing results</a>}
          {mapsUrl && <a target={target} href={mapsUrl}>Open in Google Maps</a>}
          <a target={target} href="https://www.openstreetmap.org/fixthemap">Report a map issue</a>
        </div>
      </figcaption>
    </figure>
  );
}
