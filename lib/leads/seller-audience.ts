import {prisma} from '@/lib/prisma';
export type SellerAudience={id:string;name:string|null;email:string|null;city:string|null;consentedAt:Date|null;confirmedAt:Date|null;stoppedAt:Date|null;status:string;enrollment:string|null;block:string|null};
export async function sellerAudience(subscriberId:string){
 const rows=await prisma.$queryRaw<SellerAudience[]>`SELECT a.id,a.name,a.email,h.preferences->>'city' AS city,h."consentedAt",h."confirmedAt",h."stoppedAt",a.status,e.status AS enrollment,
 CASE WHEN EXISTS (SELECT 1 FROM "HousingAcquisition" h2 JOIN "LeadAction" a2 ON a2.id=h2.id WHERE lower(a2.email)=lower(a.email) AND h2."stoppedAt" IS NOT NULL) THEN 'Contact stopped or replied'
 WHEN a.email IS NULL THEN 'Email missing' WHEN h."consentedAt" IS NULL THEN 'Email permission missing' WHEN h."confirmedAt" IS NULL THEN 'Email confirmation pending'
 WHEN a.status NOT IN ('new','acknowledged') THEN 'Inquiry already handled' WHEN h.preferences->>'city' IS NULL THEN 'City missing'
 WHEN h.preferences->>'city' NOT IN ('Independence','Kansas City') THEN 'Outside campaign area' ELSE NULL END AS block
 FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id JOIN "CrmActivity" ca ON ca.id='housing-intel:'||a.id
 LEFT JOIN "SellerEnrollment" e ON e."subscriberId"=${subscriberId} AND e.email=lower(a.email)
 WHERE ca."subscriberId"=${subscriberId} AND a.structured->>'intent' IN ('seller','selling') ORDER BY h."createdAt" DESC LIMIT 100`;
 return rows;
}
