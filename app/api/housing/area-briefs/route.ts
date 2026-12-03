import { areaBriefs } from "@/lib/housing-intelligence/area-briefs";
export function GET() {
  return Response.json({ metric: "Estimated total housing units", areas: areaBriefs() });
}
