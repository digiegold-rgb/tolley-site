export const METRO_COUNTIES = [
  "MO:Jackson",
  "MO:Clay",
  "MO:Platte",
  "MO:Cass",
  "KS:Johnson",
  "KS:Wyandotte",
  "KS:Leavenworth",
  "KS:Miami",
] as const;
const cities: Record<string, string[]> = {
  "MO:Jackson": [
    "independence",
    "blue springs",
    "grandview",
    "grain valley",
    "oak grove",
    "lee's summit",
    "lees summit",
    "raytown",
  ],
  "MO:Clay": [
    "liberty",
    "gladstone",
    "north kansas city",
    "kearney",
    "smithville",
    "excelsior springs",
  ],
  "MO:Platte": ["parkville", "platte city", "riverside", "weston"],
  "MO:Cass": [
    "belton",
    "raymore",
    "harrisonville",
    "peculiar",
    "pleasant hill",
  ],
  "KS:Johnson": [
    "overland park",
    "olathe",
    "lenexa",
    "shawnee",
    "leawood",
    "mission",
    "prairie village",
    "gardner",
    "merriam",
    "roeland park",
  ],
  "KS:Wyandotte": ["kansas city", "bonner springs", "edwardsville"],
  "KS:Leavenworth": ["leavenworth", "lansing", "tonganoxie", "basehor"],
  "KS:Miami": ["paola", "louisburg", "osawatomie"],
};
export function inTerritory(
  p: { state?: string | null; city?: string | null; county?: string | null },
  selected: readonly string[] = METRO_COUNTIES,
) {
  const state = p.state?.toUpperCase();
  const county =
    typeof p.county === "string"
      ? p.county
          .replace(/ county$/i, "")
          .trim()
          .toLowerCase()
      : null;
  if (county)
    return selected.some(
      (k) => k.toLowerCase() === `${state}:${county}`.toLowerCase(),
    );
  if (state === "MO" && p.city?.toLowerCase() === "kansas city")
    return ["MO:Jackson", "MO:Clay", "MO:Platte", "MO:Cass"].every((k) =>
      selected.includes(k),
    );
  return selected.some(
    (k) =>
      k.startsWith(`${state}:`) &&
      cities[k]?.includes(p.city?.trim().toLowerCase() || ""),
  );
}

export function selectedCounties(raw: unknown): string[] {
  const a = (raw as { counties?: unknown })?.counties;
  return Array.isArray(a) &&
    a.length &&
    a.every((x) => METRO_COUNTIES.includes(x))
    ? [...new Set<string>(a)]
    : [...METRO_COUNTIES];
}
