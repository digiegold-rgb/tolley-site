"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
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

const formatPinPrice = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

type ScreenGroup = { homes: MapListing[]; x: number; y: number; text: string; width: number };

function markerGroups(map: LeafletMap, listings: MapListing[]): ScreenGroup[] {
  const groups = listings.map(home => {
    const screen = map.latLngToLayerPoint(home.point);
    const text = formatPinPrice.format(home.price).replace(/K$/, "k");
    return { homes: [home], x: screen.x, y: screen.y, text, width: Math.max(55, text.length * 8 + 14) };
  });
  // The search ceiling is 20. Merge overlapping label footprints until the displayed
  // groups are separated; singles retain their exact, permissioned coordinates.
  for (let i = 0; i < groups.length; i++) {
    const first = groups[i];
    const otherIndex = groups.findIndex((other, index) => index > i &&
      Math.abs(first.x - other.x) < (first.width + other.width) / 2 + 8 &&
      Math.abs(first.y - other.y) < 36);
    if (otherIndex < 0) continue;
    const second = groups[otherIndex];
    const homes = [...first.homes, ...second.homes];
    groups[i] = {
      homes,
      x: (first.x * first.homes.length + second.x * second.homes.length) / homes.length,
      y: (first.y * first.homes.length + second.y * second.homes.length) / homes.length,
      text: `${homes.length} homes`,
      width: 78,
    };
    groups.splice(otherIndex, 1);
    i = -1;
  }
  return groups;
}

export function StreetMap({ label, center, listings, listingNote, mapsUrl, searchHref, children, embedded }: Props) {
  const target = embedded ? "_top" : undefined;
  const viewport = useRef<HTMLDivElement>(null);
  const revealListing = useRef<((id: string) => void) | null>(null);
  const [activeId, setActiveId] = useState("");
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [tileStatus, setTileStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const active = listings.find(listing => listing.id === activeId);
  const activeGroup = listings.filter(listing => groupIds.includes(listing.id));

  const selectListing = useCallback((id: string) => {
    setActiveId(id);
    setGroupIds([]);
  }, []);
  const [latitude, longitude] = center;

  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    let disposed = false;
    let started = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let map: import("leaflet").Map | undefined;
    let sizeObserver: ResizeObserver | undefined;
    let frame: number | undefined;

    async function load() {
      if (started) return;
      started = true;
      try {
        const leaflet = await import("leaflet");
        if (disposed || !node) return;

        const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const streetMap = leaflet.map(node, {
          scrollWheelZoom: false, zoomSnap: 1, maxZoom: 19,
          zoomAnimation: animate, fadeAnimation: animate, markerZoomAnimation: animate,
        });
        map = streetMap;
        streetMap.attributionControl.setPrefix(false);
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

        const layer = leaflet.layerGroup().addTo(streetMap);
        const markers = new Map<string, Marker>();
        let focusId: string | undefined;

        function renderMarkers() {
          frame = undefined;
          const focused = document.activeElement;
          const restoreFocus = focusId ?? [...markers].find(([, marker]) => marker.getElement() === focused)?.[0];
          focusId = undefined;
          markers.clear();
          layer.clearLayers();
          for (const group of markerGroups(streetMap, listings)) {
            const listing = group.homes[0];
            const clustered = group.homes.length > 1;
            const text = document.createElement("span");
            text.textContent = group.text;
            const label = clustered ? `Show ${group.homes.length} homes` :
              `${listing.address}, ${formatPrice.format(listing.price)}, ${listing.status}`;
            const position = clustered ? streetMap.layerPointToLatLng([group.x, group.y]) : listing.point;
            const marker = leaflet.marker(position, {
              icon: leaflet.divIcon({
                className: clustered ? "housing-street-pin housing-street-cluster" : "housing-street-pin",
                html: text, iconSize: [group.width, 34], iconAnchor: [group.width / 2, 34],
              }),
              alt: label,
              title: label,
            }).addTo(layer);
            const element = marker.getElement();
            element?.setAttribute("aria-label", label);
            function activate(keyboard: boolean) {
              if (!clustered) {
                selectListing(listing.id);
                return;
              }
              setActiveId("");
              setGroupIds(group.homes.map(home => home.id));
              const bounds = leaflet.latLngBounds(group.homes.map(home => home.point));
              const zoom = streetMap.getZoom();
              if (zoom >= streetMap.getMaxZoom() || bounds.getSouthWest().equals(bounds.getNorthEast(), 0)) return;
              const level = Math.min(streetMap.getMaxZoom(), Math.max(zoom + 1, streetMap.getBoundsZoom(bounds, false, leaflet.point(90, 80))));
              if (keyboard) focusId = listing.id;
              streetMap.setView(bounds.getCenter(), level, { animate: false });
            }
            element?.addEventListener("keydown", event => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              event.stopPropagation();
              activate(true);
            });
            marker.on("click", () => activate(false));
            for (const home of group.homes) markers.set(home.id, marker);
          }
          if (restoreFocus) markers.get(restoreFocus)?.getElement()?.focus({ preventScroll: true });
        }

        function queueMarkers() {
          if (frame === undefined) frame = requestAnimationFrame(renderMarkers);
        }

        renderMarkers();
        streetMap.on("zoomend moveend resize", queueMarkers);
        revealListing.current = id => {
          const listing = listings.find(home => home.id === id);
          if (!listing) return;
          focusId = id;
          streetMap.setView(listing.point, Math.max(17, streetMap.getZoom()), { animate: false });
          queueMarkers();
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
      if (frame !== undefined) cancelAnimationFrame(frame);
      visibility?.disconnect();
      sizeObserver?.disconnect();
      map?.remove();
    };
  }, [latitude, longitude, listings, selectListing]);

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
      {activeGroup.length > 0 && (
        <section className="housing-street-selected housing-street-group" aria-label="Selected map group">
          <p aria-live="polite">{activeGroup.length} homes in this map group</p>
          <ul>
            {activeGroup.map(listing => (
              <li key={listing.id}>
                <button type="button" onClick={() => selectListing(listing.id)}>
                  {listing.address} · {formatPrice.format(listing.price)}
                </button>
                <small>{listing.attribution}</small>
              </li>
            ))}
          </ul>
        </section>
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
                    selectListing(listing.id);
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
