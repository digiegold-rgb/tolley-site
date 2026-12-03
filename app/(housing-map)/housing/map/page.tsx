import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmbeddedAreaStreetMap } from "@/components/housing/area-map";
import { StreetMapDocument } from "@/components/housing/street-map-frame";
import { findHousingArea } from "@/lib/housing-area";
import "@/components/housing/property.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Local street map | Your KC Homes",
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default async function HousingMapPage({ searchParams }: { searchParams: Promise<{ area?: string | string[] }> }) {
  const { area: id } = await searchParams;
  const area = findHousingArea(id);
  if (!area) notFound();
  return <StreetMapDocument><EmbeddedAreaStreetMap area={area} /></StreetMapDocument>;
}
