import { headers } from "next/headers";
import { areaSearchLink, type HousingArea } from "@/lib/housing-area";
import { propertyRateLimit } from "@/lib/property-access";
import { propertyDisplayNotice, PROPERTY_NOTICE, PROPERTY_SOURCE } from "@/lib/property-public";
import { publicPropertiesEnabled, searchPublicProperties } from "@/lib/property-store";
import { dateTime, PropertySourceLogos, type PropertyView } from "./property-ui";
import { StreetMap, type MapListing } from "./street-map";
import { StreetMapFrame } from "./street-map-frame";

export function mapListings(properties: PropertyView[]): MapListing[] {
  return properties.flatMap(property => {
    const point = property.coordinates;
    if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) return [];
    return [{
      id: property.mlsId,
      address: property.address,
      locality: `${property.city}, ${property.state} ${property.zip}`,
      price: property.price,
      status: property.status,
      attribution: property.attribution,
      point: [point.latitude, point.longitude],
    }];
  });
}

export function MapListingSource({ checkedAt, embedded = false }: { checkedAt: string; embedded?: boolean }) {
  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2"><PropertySourceLogos /><p>{PROPERTY_SOURCE} · Feed checked {dateTime(checkedAt)}</p></div>
      <p>{PROPERTY_NOTICE}</p>
      <details>
        <summary className="cursor-pointer font-semibold">Property data notice</summary>
        <p className="mt-2">{propertyDisplayNotice(checkedAt)}</p>
        <a href="/housing/property-terms" target={embedded ? "_top" : undefined} className="mt-2 inline-block">Property data terms</a>
      </details>
    </div>
  );
}

function googleAreaUrl(area: HousingArea) {
  return `https://www.google.com/maps/@?${new URLSearchParams({ api: "1", map_action: "map", center: `${area.latitude},${area.longitude}`, zoom: "14" })}`;
}

export function AreaMap({ area }: { area: HousingArea }) {
  const title = `${area.name}, ${area.state} street map`;
  // Keep licensed facts in the isolated noindex map route.
  return (
    <figure className="housing-street-map" aria-label={title}>
      <StreetMapFrame key={area.id} title={title} src={`/housing/map?area=${encodeURIComponent(area.id)}`} />
      <figcaption className="housing-street-content housing-street-frame-links">
        <a href={areaSearchLink(area)}>Browse listing results</a>
        <a href={googleAreaUrl(area)}>Open in Google Maps</a>
      </figcaption>
    </figure>
  );
}

export async function EmbeddedAreaStreetMap({ area }: { area: HousingArea }) {
  const label = `${area.name}, ${area.state}`;
  let result: Awaited<ReturnType<typeof searchPublicProperties>> | null = null;

  if (publicPropertiesEnabled()) {
    try {
      await propertyRateLimit(new Headers(await headers()));
      result = await searchPublicProperties({ city: area.name, state: area.state, status: "Active" });
    } catch {
      // Street context remains available when the listing feed is unavailable.
    }
  }

  const listings = mapListings(result?.properties ?? []);
  const listingNote = listings.length > 0
    ? `${listings.length} active ${listings.length === 1 ? "listing" : "listings"} with a published map point.${result?.moreMatches ? " Narrow your search to see other results." : ""}`
    : result
      ? "Explore the streets and neighborhoods. No returned active listings have a published map point."
      : "Explore the streets and neighborhoods. Listing points are temporarily unavailable.";
  return (
    <StreetMap
      key={area.id}
      label={label}
      center={[area.latitude, area.longitude]}
      listings={listings}
      listingNote={listingNote}
      embedded
    >
      {listings.length > 0 && result && <MapListingSource checkedAt={result.checkedAt} embedded />}
    </StreetMap>
  );
}
