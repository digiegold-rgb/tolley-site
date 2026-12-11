import {PrismaClient} from '@prisma/client';
// This credential may SELECT only the application review table, never customer data or notes.
export async function readReviewDecisions(){
 const url=process.env.PROPERTY_REVIEW_DATABASE_URL;if(!url)return [];
 const db=new PrismaClient({datasourceUrl:url});
 try{return await db.$queryRaw<{listingId:string;fingerprint:string;propertyId:string|null;decision:string;updatedAt:Date}[]>`SELECT DISTINCT ON("listingId") "listingId",fingerprint,"propertyId",decision,"updatedAt" FROM "PropertyMatchReview" ORDER BY "listingId","updatedAt" DESC LIMIT 100000`;}finally{await db.$disconnect();}
}
