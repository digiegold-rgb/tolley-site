import {z} from 'zod';
export const propertyId=z.string().regex(/^\d{5}:.{1,300}$/);
export const criteriaSchema=z.object({
 county:z.string().regex(/^\d{5}$/).optional(),q:z.string().max(100).default(''),owner:z.enum(['individual','llc','trust','other','unknown']).optional(),
 city:z.string().max(100).optional(),zip:z.string().regex(/^\d{5}$/).optional(),
 mode:z.enum(['off_market','mls','both','inventory']).default('off_market'),strategy:z.enum(['research','rental','flip']).default('research'),
 minUnits:z.number().int().min(1).max(4).default(1),maxUnits:z.number().int().min(1).max(4).default(4),permitsOnly:z.boolean().default(false),
 budget:z.number().positive().max(1e12).nullable().default(null),
 bounds:z.object({west:z.number().min(-97).max(-92),east:z.number().min(-97).max(-92),south:z.number().min(37).max(41),north:z.number().min(37).max(41)}).refine(b=>b.west<b.east&&b.south<b.north).optional(),
}).strict().refine(c=>c.minUnits<=c.maxUnits);
export type Criteria=z.infer<typeof criteriaSchema>;
export type PropertyFact={id:string;county:string;address:string;disposition:string;ownerType:string;ownerName:string|null;units:number|null;permitCount:number;taxPriority:number;financing:string;inventoryAsOf:string|null;evaluatedAt:string;sourceIds:string[];city:string|null;zip:string|null;yearBuilt:number|null;assessedValue:number|null;assessmentYear:number|null;askingPrice:null;estimatedDebt:number|null;equity:{low:number;high:number}|null;reasons:string[];missing:string[];fingerprint:string};
export const commandSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('link'),leadId:z.string().max(100),propertyId,kind:z.enum(['subject','candidate'])}).strict(),
 z.object({action:z.literal('unlink'),id:z.string().max(100)}).strict(),
 z.object({action:z.literal('promote'),propertyId}).strict(),
 z.object({action:z.literal('criteria'),id:z.string().max(100).optional(),leadId:z.string().max(100).nullable().default(null),label:z.string().min(1).max(100),criteria:criteriaSchema,enabled:z.boolean().default(true)}).strict(),
 z.object({action:z.literal('refresh'),cursor:z.string().max(100).default(''),dryRun:z.boolean().default(false)}).strict(),
 z.object({action:z.literal('links'),cursor:z.string().max(100).default(''),dryRun:z.boolean().default(false)}).strict(),
 z.object({action:z.literal('reconcile'),cursor:z.string().max(100).default(''),dryRun:z.boolean().default(false)}).strict(),
]);
