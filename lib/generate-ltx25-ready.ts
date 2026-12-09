import { prisma } from "./prisma";
import { LTX25_HEARTBEAT, ltxHeartbeatSupportsAddons } from "./generate-ltx25";
import { LTX25_BASE_PROFILE, ltxProfile } from "./generate-ltx25-presets";
export async function ltx25Capabilities() {
  if (process.env.GENERATE_LTX25_ENABLED !== "1") return {ready:false, profiles:[] as string[], addons:false};
  const row = await prisma.generateJob.findUnique({where:{id:LTX25_HEARTBEAT},select:{status:true,updatedAt:true,cardJson:true}});
  const ready = Boolean(row?.status === "done" && Date.now()-row.updatedAt.getTime()<300000);
  const card = row?.cardJson as {profiles?:unknown} | undefined;
  const profiles = Array.isArray(card?.profiles) ? card.profiles.filter((p):p is string=>typeof p === "string") : [LTX25_BASE_PROFILE];
  return {ready, profiles:ready?profiles:[], addons: ready && ltxHeartbeatSupportsAddons(card)};
}
export async function ltx25Ready(card?:{resolution:string;seconds:number}) {
  const capabilities=await ltx25Capabilities();
  return capabilities.ready && (!card || capabilities.profiles.includes(ltxProfile(card.resolution,card.seconds)));
}
