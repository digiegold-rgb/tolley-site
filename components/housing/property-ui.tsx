import Link from "next/link";
import { HM_AGENT_NAME, HM_BROKERAGE, HM_COMPANY, HM_CONTACT_PHONE } from "@/lib/homes";
import { PROPERTY_NOTICE, PROPERTY_SOURCE, propertyDisplayNotice, type propertyView } from "@/lib/property-public";

export type PropertyView = ReturnType<typeof propertyView>;

export const money = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
}).format(value);

export const dateTime = (value: string) => new Date(value).toLocaleString("en-US", {
  timeZone: "America/Chicago",
  dateStyle: "medium",
  timeStyle: "short",
}) + " CT";

export function PropertySourceLogos() {
  return (
    <div className="housing-credit-logos">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/homes/heartland-mls.png" alt="Heartland MLS" width={96} height={44} className="h-auto w-24" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/homes/mls-grid.png" alt="MLS GRID" width={74} height={49} className="h-auto w-[4.625rem]" />
        </div>
  );
}

export function PropertyFooter({ checkedAt }: { checkedAt?: string } = {}) {
  return (
    <footer className="mt-12 border-t border-slate-200 pb-2 pt-6 text-sm leading-6 text-slate-600">
      <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <PropertySourceLogos />
        <div>
          <p className="font-semibold text-(--tolley-text)">{HM_BROKERAGE}</p>
          <p>{HM_AGENT_NAME} · {HM_COMPANY} · <a href={`tel:+1${HM_CONTACT_PHONE.replace(/\D/g, "")}`} className="underline">{HM_CONTACT_PHONE}</a></p>
        </div>
      </div>
      <p className="font-semibold text-(--tolley-text)">{PROPERTY_SOURCE}</p>
      <p className="mt-2">{PROPERTY_NOTICE}</p>
      {checkedAt && <p className="mt-3">{propertyDisplayNotice(checkedAt)}</p>}
      <p className="mt-3">The data relating to real estate displayed on this website comes in part from the Heartland Multiple Listing Service database compilation. This website does not display all properties in that compilation or all participating brokers’ listings.</p>
      <p className="mt-3">© {new Date().getFullYear()} Heartland Multiple Listing Service, Inc. All Rights Reserved. Equal Housing Opportunity.</p>
      <nav aria-label="Property resources" className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
        <Link href="/housing/property-terms" className="underline">Property data terms</Link>
        <Link href="/housing/property-terms#copyright" className="underline">Copyright / DMCA · Marta Grace</Link>
        <Link href="/privacy" className="underline">Privacy</Link>
        <Link href="/housing#ask" className="underline">Ask Jared</Link>
      </nav>
    </footer>
  );
}

export function ComparePropertyLink({ mlsId }: { mlsId: string }) {
  return <Link href={`/housing/compare?mlsId=${encodeURIComponent(mlsId)}`} className="housing-secondary">Compare this home</Link>;
}

export function PropertyCard({ property }: { property: PropertyView }) {
  return (
    <article className="housing-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-2xl font-bold tracking-tight">{money(property.price)}</p>
        <span className="rounded-full bg-(--tolley-raised) px-3 py-1 text-sm font-medium text-(--tolley-accent)">{property.status}</span>
      </div>
      <h3 className="mt-4 text-xl font-semibold">
        <Link href={`/housing/property/${property.mlsId}`} className="underline decoration-slate-300 underline-offset-4">{property.address}</Link>
      </h3>
      <p className="housing-muted mt-1">{property.city}, {property.state} {property.zip}</p>
      <p className="mt-4">{property.beds ?? "—"} beds · {property.baths ?? "—"} baths · {property.sqft === null ? "Area unavailable" : `${property.sqft.toLocaleString()} sq ft`}</p>
      <div className="housing-muted mt-5 border-t border-slate-200 pt-4 text-sm leading-6">
        <p>{property.attribution}</p>
        <p>{PROPERTY_SOURCE} · {property.mlsId}</p>
        <p>Feed checked {dateTime(property.checkedAt)}</p>
      </div>
      <div className="mt-4"><ComparePropertyLink mlsId={property.mlsId} /></div>
    </article>
  );
}
