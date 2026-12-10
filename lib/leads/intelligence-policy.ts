import {z} from 'zod';
import {PipelineError} from '@/lib/foreclosure/policy';
import {inquiryProfile,investorQuestions,type InquiryStatement} from './inquiry-profile';
export const intakeSchema=z.object({
 name:z.string().trim().min(1).max(150),phone:z.string().max(30).optional(),email:z.email().max(254).optional(),
 role:z.enum(['buyer','seller','both','unknown']),source:z.enum(['broker_referral','site_form','hq_inbound','manual']),
 sourceRef:z.string().trim().min(1).max(250),inquiryAt:z.iso.datetime(),
 comments:z.string().max(4000).default(''),permissionEvidence:z.string().trim().min(10).max(1000),
}).strict().superRefine((v,ctx)=>{
 if(!v.email){try{if(!phoneAnchor(v.phone))throw new Error();}catch{ctx.addIssue({code:'custom',message:'A valid phone or email is required',path:['phone']});}}
});
export function intakePhone(phone:string|undefined){try{return phoneAnchor(phone);}catch{return null;}}
export function phoneAnchor(phone:string|undefined){
 if(!phone)return null;const n=phone.replace(/\D/g,'');
 const local=n.length===11&&n.startsWith('1')?n.slice(1):n;
 if(!/^[2-9]\d{2}[2-9]\d{6}$/.test(local))throw new PipelineError('Invalid US phone',400);return '+1'+local;
}
export const factSchema=z.object({
 type:z.enum(['name','email','phone','property_address','property_owner','employer','job_title','city','stated_timing','stated_budget','source_status']),
 value:z.string().trim().min(1).max(500),sourceUrl:z.url().refine(v=>new URL(v).protocol==='https:'),
 observedAt:z.iso.datetime(),confidence:z.enum(['unconfirmed','confirmed']),
}).strict();
export const enrichmentSchema=z.object({facts:z.array(factSchema).max(40),unknowns:z.array(z.string().max(200)).max(20),
 identity:z.enum(['unconfirmed','conflict','no_match']),}).strict();
export function identityDecision(anchor:{name:string;phone?:string|null;email?:string|null},candidate:{name:string;phones:string[];emails:string[]}){
 const words=(v:string)=>v.toLowerCase().replace(/[^a-z ]/g,'').trim().split(/\s+/);
 const a=words(anchor.name),b=words(candidate.name);
 const exactPhone=!!anchor.phone&&candidate.phones.includes(anchor.phone);
 const exactEmail=!!anchor.email&&candidate.emails.some(e=>e.toLowerCase()===anchor.email!.toLowerCase());
 if(a.at(-1)!==b.at(-1))return 'conflict';
 if(!exactPhone&&!exactEmail)return 'unconfirmed';
 return 'review'; // Vendor agreement is evidence, never human confirmation.
}
export function briefText(value:string,words:number){const parts=value.split(/\s+/);return parts.length>words?parts.slice(0,words).join(' ')+'…':value;}
export function makeBrief(input:z.infer<typeof intakeSchema>,enrichment:z.infer<typeof enrichmentSchema>,context:{version?:number;statements?:InquiryStatement[]}={}){
 const facts=enrichment.facts.filter(f=>f.confidence==='confirmed').slice(0,8).map(f=>({...f,value:briefText(f.value,24)}));
 const statements=context.statements||[{text:input.comments,receivedAt:input.inquiryAt,messageId:input.sourceRef,source:'inquiry' as const,sourceRef:input.sourceRef}];
 const profile=inquiryProfile(statements);
 if(input.role==='seller')profile.buyerType='unspecified';
 return {version:context.version||1,name:input.name,role:input.role,source:input.source,inquiryAt:input.inquiryAt,profile,statements,
 identity:enrichment.identity,facts,unknowns:enrichment.unknowns.slice(0,5).map(v=>briefText(v,20)),
 questions:profile.buyerType==='investor'?investorQuestions:input.role==='seller'?['When would you ideally move?','What property are you considering selling?','What preparation would be useful?','What price expectations should we discuss?','What would make a selling plan useful to you?']:
 ['What is your timeline?','Which areas interest you?','What price range have you chosen?','What are your must-haves?','Do you have a home to sell?'],
 nextAction:'Review identity and contact the inquirer through their requested channel.',
 notice:'No budget, motivation, ownership, or identity is inferred from a phone area code.'};
}
export const campaignSchema=z.object({
 name:z.string().trim().min(1).max(100),offer:z.literal('personalized_selling_plan'),
 cities:z.array(z.enum(['Independence','Kansas City'])).min(1),
 newProspectsPerDay:z.number().int().min(1).max(5),messagesPerDay:z.number().int().min(1).max(15),
 steps:z.array(z.object({day:z.union([z.literal(0),z.literal(3),z.literal(8)]),channel:z.enum(['email','sms']),
 subject:z.string().max(150).optional(),body:z.string().trim().min(10).max(1500)}).strict()).length(3),
}).strict().refine(v=>v.steps.map(s=>s.day).join(',')==='0,3,8',{message:'Steps must be days 0, 3, 8'});
