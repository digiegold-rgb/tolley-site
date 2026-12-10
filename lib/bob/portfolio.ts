import { z } from 'zod';

const money = z.number().finite().min(0).max(1e10).nullable();
export const costFields = ['purchase','closing','renovationBudget','renovationActual','holding','borrowed','principalRepaid','debt','value','salePrice','sellingCosts','rent','operating','monthlyDebt'] as const;
export type CostField = typeof costFields[number];
export const propertySchema = z.object({
 id:z.string().min(1).max(80), address:z.string().trim().min(3).max(240), strategy:z.enum(['rental','flip']),
 purchase:money, closing:money, renovationBudget:money, renovationActual:money, holding:money,
 borrowed:money, principalRepaid:money, debt:money, value:money, salePrice:money, sellingCosts:money,
 rent:money, operating:money, monthlyDebt:money,
 realizedProfit:z.number().finite().min(-1e10).max(1e10).nullable().default(null),
 location:z.object({lat:z.number().min(37).max(41),lng:z.number().min(-97).max(-92),method:z.enum(['census','manual'])}).strict().nullable().default(null),
}).strict();
export type Property = z.infer<typeof propertySchema>;
export const portfolioSchema = z.object({version:z.literal(1), properties:z.array(propertySchema).max(200)}).strict()
 .refine(p=>new Set(p.properties.map(x=>x.id)).size===p.properties.length,'Duplicate property IDs');
export const STORAGE_KEY='tolley.bob.portfolio.v1';
export function newProperty(address:string,id:string):Property {
 return propertySchema.parse({id,address,strategy:'rental',...Object.fromEntries(costFields.map(k=>[k,null]))});
}
const sum=(...v:(number|null)[])=>v.some(x=>x===null)?null:v.reduce<number>((a,b)=>a+b!,0);
const difference=(a:number|null,b:number|null)=>a===null||b===null?null:a-b;
export function calculate(p:Property){
 const spent=sum(p.purchase,p.closing,p.renovationActual,p.holding);
 const projected=sum(p.purchase,p.closing,p.renovationBudget===null||p.renovationActual===null?null:Math.max(p.renovationBudget,p.renovationActual),p.holding);
 return {
 spent,projected,
 cashContributed:difference(sum(spent,p.principalRepaid),p.borrowed),
 equity:difference(p.value,p.debt),
 renovationRemaining:difference(p.renovationBudget,p.renovationActual),
 monthlyCashFlow:difference(p.rent,sum(p.operating,p.monthlyDebt)),
 saleCash:difference(p.salePrice,sum(p.sellingCosts,p.debt)),
 flipProfit:difference(p.salePrice,sum(projected,p.sellingCosts)),
 };
}
export function portfolioTotals(properties:Property[]){
 const values=properties.map(calculate);
 return {spent:sum(...values.map(x=>x.spent)),cashContributed:sum(...values.map(x=>x.cashContributed)),equity:sum(...values.map(x=>x.equity)),debt:sum(...properties.map(x=>x.debt))};
}
export function parseBackup(text:string){
 if(text.length>1_000_000)throw new Error('Backup is too large.');
 return portfolioSchema.parse(JSON.parse(text));
}
export function csv(properties:Property[]){
 const cell=(v:unknown)=>'"'+(typeof v==='string'?v.replace(/^[=+@\-\t\r]/,"'$&"):String(v??'')).replaceAll('"','""')+'"';
 const keys=['address','strategy',...costFields,'realizedProfit'] as const;
 return [keys.join(','),...properties.map(p=>keys.map(k=>cell(p[k])).join(','))].join('\r\n');
}
