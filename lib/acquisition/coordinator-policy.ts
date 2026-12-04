import { z } from 'zod';
import { preferencesSchema } from './policy';

// Workers report only health/counts. No social identities, message bodies or secrets.
export const observationSchema = z.object({ sources: z.array(z.object({
  id: z.enum(['facebook','linkedin','buyer_match','social_timer','mailbox_timer']),
  status: z.enum(['ready','attention','unavailable']),
  checkedAt: z.iso.datetime(),
  count: z.number().int().min(0).max(1000000).optional(),
  detail: z.string().max(240),
}).strict()).max(5).refine(v => new Set(v.map(x=>x.id)).size === v.length, 'Duplicate source') }).strict();
export type Observation = z.infer<typeof observationSchema>;
export const reviewSchema=z.object({key:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}$/),model:z.string().min(1).max(160),priorities:z.array(z.string().max(80)).max(5).refine(v=>new Set(v).size===v.length)}).strict();
export type Requirement = { id:string; title:string; next:string; href:string; kind:'owner'|'connection'|'optional' };
export const OWNER_REQUIREMENTS: Requirement[] = [
 {id:'relationships',title:'People you already know',next:'In T-Agent, add real contacts who asked for help or whom you know personally. Record the relationship, their actual question, and the agreed next step. A promotion alone is not evidence of housing intent.',href:'/leads',kind:'owner'},
 {id:'buyer_preferences',title:'Buyer search details',next:'Ask for chosen cities or ZIPs, budget, bedrooms, timing and must-haves. Record what the buyer tells you. Existing private daily buyer matching still needs Jared-approved criteria.',href:'/hq?tab=housing',kind:'owner'},
 {id:'seller_details',title:'Seller property details',next:'Ask for the property address, condition, improvements, selling timeline and whether they want a pricing conversation. Verify property facts before preparing a recommendation.',href:'/housing/sell',kind:'owner'},
 {id:'outcomes',title:'Real conversations and results',next:'Record calls, replies, appointments and closings in this workspace; record the next task in T-Agent. Ask how they found you. Clicks and published posts do not establish a call or sale.',href:'/hq/housing-acquisition',kind:'owner'},
 {id:'phone',title:'Calls and text conversations',next:'Use your existing number for personal conversations. Select any additional phone threads you want retained in HQ Customers. Automated calling, SMS and scheduling are not connected to this coordinator.',href:'/hq?tab=customers',kind:'connection'},
 {id:'social_signals',title:'LinkedIn and Facebook incoming signals',next:'Publishing is connected. Promotion monitoring, page comments, DMs and lead-ad ingestion are not. Supply an authorized provider/feed with the relevant permissions, or record a relevant conversation yourself. Publishing credentials alone do not provide these capabilities.',href:'/leads',kind:'connection'},
 {id:'property_sources',title:'Additional property and contact sources',next:'Current listing matching uses the permitted Heartland feed. Redfin, Zillow and Realtor history ingestion and Apollo/PropStream contact enrichment are not connected. If needed, provide the licensed export/API, permitted use and an approved budget. No purchase or residential identity search is enabled.',href:'/hq/foreclosure',kind:'optional'},
 {id:'reviewed_outreach',title:'Property research requiring review',next:'Verify the property and contact evidence in the foreclosure workspace, review each proposed message and resolve its displayed contact/registry requirements before any outreach. A research record is not a confirmed seller.',href:'/hq/foreclosure',kind:'owner'},
 {id:'creative',title:'Your photos, market videos and voice',next:'Review finished housing videos before publishing through the separate video workflow. Add approved photos, success stories and offer details for future campaigns.',href:'/hq?tab=housing',kind:'owner'},
 {id:'ads',title:'Optional paid acquisition',next:'No new ad spend or paid data subscriptions are enabled. A paid campaign still needs your chosen budget, audience/area, approved creative, destination and account permissions.',href:'/hq/housing-acquisition',kind:'optional'},
 {id:'agency',title:'Agent work in person',next:'Handle relationship introductions, showings, pricing advice, representation agreements, negotiations and closing decisions. The system prepares information and follow-up tasks; you represent the client.',href:'/leads',kind:'owner'},
];
export function planInquiry(preferences:unknown, structured:unknown) {
 const parsed=preferencesSchema.safeParse(preferences);
 const facts=structured && typeof structured==='object' && !Array.isArray(structured)?structured as Record<string,unknown>:{};
 const intent=facts.intent==='buying'||facts.intent==='investing'?'buyer':'seller';
 if(!parsed.success)return {intent,missing:['Review invalid saved preferences'],query:null};
 const p=parsed.data, zip=typeof facts.zip==='string' && /^\d{5}$/.test(facts.zip)?facts.zip:undefined;
 const missing:string[]=[];
 if(intent==='buyer') {
   if(!p.city&&!zip)missing.push('Ask for a preferred city or ZIP');
   if(p.budgetMax===undefined)missing.push('Ask for a budget the buyer chooses to share');
   if(p.minBeds===undefined)missing.push('Ask for bedroom needs');
 } else missing.push('Review the supplied property details and confirm condition and selling timeline');
 return {intent,missing,query:intent==='buyer'&&(p.city||zip)?{city:p.city||undefined,zip,state:p.state,maxPrice:p.budgetMax,minBeds:p.minBeds,status:'Active' as const}:null};
}
export function isFreshObservation(source: Observation['sources'][number], now:Date) {
 const age=now.getTime()-Date.parse(source.checkedAt);
 return age>=-60000 && age<=15*60000;
}
