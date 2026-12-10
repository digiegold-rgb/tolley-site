import {PrismaClient} from '@prisma/client';
const globalDB=globalThis as unknown as {propertyIntelligenceDB?:PrismaClient};
export function researchDB(){
 const url=process.env.PROPERTY_RESEARCH_DATABASE_URL;
 if(!url)throw new Error('Property research database not configured');
 return globalDB.propertyIntelligenceDB??=new PrismaClient({datasourceUrl:url});
}
export function enabled(){return process.env.PROPERTY_INTELLIGENCE_ENABLED==='1'&&!!process.env.PROPERTY_RESEARCH_DATABASE_URL;}
