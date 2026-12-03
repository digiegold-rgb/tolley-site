import gazetteer from "./housing-areas.json";

export type HousingArea = { id: string; name: string; state: "MO" | "KS"; latitude: number; longitude: number; primary: boolean };
export const housingAreas = gazetteer.areas as HousingArea[];
export const HOUSING_AREA_COOKIE = "tolley_housing_area";
export type HousingAreaSelection = { area: HousingArea; reason: "link" | "saved" | "approximate" | "default" };
export function findHousingArea(value: unknown) {
  return typeof value === "string" ? housingAreas.find(area=>area.id===value) : undefined;
}
const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
function decoded(value?: string | null) {
  try { return decodeURIComponent(value || ""); } catch { return ""; }
}

/** Area preference only; no IP lookup, device coordinates, identity matching or storage. */
export function chooseHousingArea(input: { requested?: unknown; saved?: unknown; city?: string | null; region?: string | null; country?: string | null }): HousingAreaSelection {
  const requested = findHousingArea(input.requested);
  if (requested) return { area: requested, reason: "link" };
  const saved = findHousingArea(input.saved);
  if (saved) return { area: saved, reason: "saved" };
  const city = normalize(decoded(input.city));
  const region = (input.region || "").toUpperCase();
  const approximate = input.country === "US" && city && housingAreas.find(area=>area.state===region && normalize(area.name)===city);
  if (approximate) return { area: approximate, reason: "approximate" };
  return { area: housingAreas.find(area=>area.id === "independence")!, reason: "default" };
}

export function areaSearchLink(area: HousingArea) {
  return "/housing/search?" + new URLSearchParams({ query: area.name, state: area.state });
}
