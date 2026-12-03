import "server-only";
import { cookies, headers } from "next/headers";
import { chooseHousingArea, HOUSING_AREA_COOKIE } from "./housing-area";

export async function resolveHousingArea(requested: unknown) {
  const [jar, request] = await Promise.all([cookies(), headers()]);
  return chooseHousingArea({ requested, saved: jar.get(HOUSING_AREA_COOKIE)?.value,
    city: request.get("x-vercel-ip-city"), region: request.get("x-vercel-ip-country-region"), country: request.get("x-vercel-ip-country") });
}
