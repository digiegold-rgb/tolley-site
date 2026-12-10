import { manifest as pc } from '@/app/pc/agent';
import { manifest as repair } from '@/app/repair/agent';
import { isRetiredSitePath } from "@/lib/retired-sites";
import { manifest as post } from "@/app/post/agent";
import { manifest as fit } from "@/app/fit/agent";
import { UNPROMOTED_SUBSITES } from "@/lib/public-route-policy";
import { withDiscoveryFacts } from "./discovery-facts";
import { manifest as job } from "@/app/job/agent";
import type { SubsiteManifest } from "./agent-manifest";
import { manifest as business } from "@/app/business/agent";

// Per-subsite manifests are imported here. Each app/<name>/agent.ts exports
// `manifest: SubsiteManifest`. Adding a new subsite = adding a row below + the
// agent.ts file. This is the single source of truth for agent discovery.

import { manifest as about } from "@/app/about/agent";
import { manifest as advertising } from "@/app/advertising/agent";
import { manifest as agents } from "@/app/agents/agent";
import { manifest as mortgageCalculator } from "@/app/agent/calculator/agent";
import { manifest as agent } from "@/app/agent/agent";
import { manifest as animate } from "@/app/animate/agent";
import { manifest as realestateanimated } from "@/app/realestateanimated/agent";
import { manifest as billing } from "@/app/billing/agent";
import { manifest as blog } from "@/app/blog/agent";
import { manifest as circle } from "@/app/circle/agent";
import { manifest as cleanouts } from "@/app/cleanouts/agent";
import { manifest as net } from "@/app/net/agent";
import { manifest as crazybins } from "@/app/crazybins/agent";
import { manifest as estate } from "@/app/estate/agent";
import { manifest as client } from "@/app/client/agent";
import { manifest as crypto } from "@/app/crypto/agent";
import { manifest as dataRetention } from "@/app/data-retention/agent";
import { manifest as food } from "@/app/food/agent";
import { manifest as game } from "@/app/game/agent";
import { manifest as generator } from "@/app/generator/agent";
import { manifest as go } from "@/app/go/agent";
import { manifest as gpu } from "@/app/gpu/agent";
import { manifest as homes } from "@/app/homes/agent";
import { manifest as housing } from "@/app/housing/agent";
import { manifest as hvac } from "@/app/hvac/agent";
import { manifest as leads } from "@/app/leads/agent";
import { manifest as markets } from "@/app/markets/agent";
import { manifest as pay } from "@/app/pay/agent";
import { manifest as pools } from "@/app/pools/agent";
import { manifest as pricing } from "@/app/pricing/agent";
import { manifest as privacy } from "@/app/privacy/agent";
import { manifest as realEstateAgent } from "@/app/real-estate-agent/agent";
import { manifest as rental } from "@/app/rental/agent";
import { manifest as rentals } from "@/app/rentals/agent";
import { manifest as results } from "@/app/results/agent";
import { manifest as sales } from "@/app/sales/agent";
import { manifest as scan } from "@/app/scan/agent";
import { manifest as security } from "@/app/security/agent";
import { manifest as shop } from "@/app/shop/agent";
import { manifest as signup } from "@/app/signup/agent";
import { manifest as start } from "@/app/start/agent";
import { manifest as terms } from "@/app/terms/agent";
import { manifest as tools } from "@/app/tools/agent";
import { manifest as trailer } from "@/app/trailer/agent";
import { manifest as vater } from "@/app/vater/agent";
import { manifest as video } from "@/app/video/agent";
import { manifest as water } from "@/app/water/agent";
import { manifest as wd } from "@/app/wd/agent";
import { manifest as live } from "@/app/live/agent";

import { manifest as bob } from "@/app/bob/agent";
import { manifest as bob2 } from "@/app/bob2/agent";

const registered: SubsiteManifest[] = [
  bob, bob2,
  business,
  job,
  pc,
  repair,
  post, fit,
  about,
  advertising,
  agents,
  agent,
  mortgageCalculator,
  animate,
  realestateanimated,
  billing,
  blog,
  circle,
  cleanouts,
  net,
  client,
  crazybins,
  estate,
  crypto,
  dataRetention,
  food,
  game,
  generator,
  go,
  gpu,
  homes,
  housing,
  hvac,
  leads,
  markets,
  pay,
  pools,
  pricing,
  privacy,
  realEstateAgent,
  rental,
  rentals,
  results,
  sales,
  scan,
  security,
  shop,
  signup,
  start,
  terms,
  tools,
  trailer,
  vater,
  video,
  water,
  wd,
  live,
];

export const SUBSITES: SubsiteManifest[] = registered.map(withDiscoveryFacts);

export function getSubsite(name: string): SubsiteManifest | undefined {
  return SUBSITES.find((s) => s.name === name);
}

export function publicSubsites(): SubsiteManifest[] {
  return SUBSITES.filter((s) => s.status === "public" && s.discovery?.disposition !== "private" && s.discovery?.disposition !== "retired" && !isRetiredSitePath(s.url));
}

export function discoverableSubsites(): SubsiteManifest[] {
  // public + auth-gated (auth ones expose product metadata via /api/<name>/public)
  return SUBSITES.filter((s) => !UNPROMOTED_SUBSITES.has(s.name));
}

export function subsiteNames(): string[] {
  return SUBSITES.map((s) => s.name);
}
