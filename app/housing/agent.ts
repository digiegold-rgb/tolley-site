import type { SubsiteManifest } from "@/lib/agent-manifest";
import { HM_AGENT_NAME, HM_BROKERAGE, HM_COMPANY } from "@/lib/homes";

export const manifest: SubsiteManifest = {
  name: "housing",
  title: "Your KC Homes — Housing & Market Updates",
  purpose:
    `${HM_AGENT_NAME} of ${HM_COMPANY} at ${HM_BROKERAGE}: Kansas City housing updates and help buying, selling, or investing. Choose a metro city for dated local market trends. Seller tools at /housing/sell include an editable proceeds worksheet and a request for a human property pricing review, not an instant valuation. Property search and read-only assistant connections: check /api/housing/property-capabilities for current activation and access requirements.`,
  url: "/housing",
  schemaType: "Service",
  jsonEndpoints: ["/api/housing/pulse", "/api/housing/property-capabilities"],
  leadEndpoint: "/api/lead/action",
  leadSource: "housing",
  shareEndpoint: "/api/share",
  mcpTools: [],
  category: "marketing",
  status: "public",
  serviceArea: "Kansas City metro (KS + MO)",
  actions: [
    {
      verb: "ask_about_my_home",
      description:
        "Ask Jared (Your KC Homes) about your home's value, selling, buying, or investing in the KC market.",
      fields: {
        intent: {
          type: "enum",
          required: true,
          enum: ["selling", "buying", "curious_value", "investing"],
        },
        zip: { type: "zip", required: false, description: "Property ZIP" },
        address: { type: "string", required: false, description: "Property address (optional)" },
        timeline: {
          type: "enum",
          required: false,
          enum: ["asap", "30_days", "90_days", "exploring"],
        },
        notes: { type: "string", required: false },
      },
    },
    {
      verb: "bay_lead_import",
      description:
        "Internal: nightly import of Back At You landing-page leads into the HQ inbox.",
      fields: {
        bay_lead_id: { type: "string", required: true },
        bay_page: { type: "string", required: false },
        imported_at: { type: "string", required: false },
      },
    },
  ],
};
