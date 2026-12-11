import {prisma} from '@/lib/prisma';
import {PipelineError} from '@/lib/foreclosure/policy';
import {propertySession,assertPropertyOrigin} from './property-research-access';
import {failure} from './service-http';
export async function nativeEnabled(){const [r]=await prisma.$queryRaw<{enabled:boolean}[]>`SELECT enabled FROM "PropertyResearchControl" WHERE id='tagent-native'`;return r?.enabled===true;}
export async function nativeSession(){const sub=await propertySession();if(!await nativeEnabled())throw new PipelineError('Native workspace is not enabled',503);return sub;}
export async function nativeRequest(req:Request,run:()=>Promise<Response>){
 try {await nativeSession();if(!['GET','HEAD'].includes(req.method))assertPropertyOrigin(req);
 const response=await run();response.headers.set('Cache-Control','private, no-store');response.headers.set('Vary','Cookie');return response;
 }catch(e){return failure(e);}
}
