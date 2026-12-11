import {prisma} from '@/lib/prisma';
import {ownerToolSession} from './owner-tool-auth';
import {isAdminEmail} from '@/lib/admin-auth';
import {PipelineError} from '@/lib/foreclosure/policy';
export async function researchFeatureEnabled(){const [r]=await prisma.$queryRaw<{enabled:boolean}[]>`SELECT enabled FROM "PropertyResearchControl" WHERE id='owner'`;return r?.enabled===true;}
export async function propertySubscriber(subscriberId:string){
 const sub=await prisma.leadSubscriber.findUnique({where:{id:subscriberId},select:{id:true,userId:true,status:true,user:{select:{email:true}}}});
 if(!sub||sub.status!=='active'||!isAdminEmail(sub.user.email))throw new PipelineError('Owner workspace required',403);
 if(!await researchFeatureEnabled())throw new PipelineError('Property integration is not enabled',503);
 return sub;
}
export async function propertySession(){const session=await ownerToolSession();if(!session?.user?.id)throw new PipelineError('Owner sign-in and MFA required',401);
 const sub=await prisma.leadSubscriber.findUnique({where:{userId:session.user.id},select:{id:true}});if(!sub)throw new PipelineError('Activate your owner workspace in Today',403);
 return propertySubscriber(sub.id);
}
export function assertPropertyOrigin(req:Request){const allowed=[new URL(req.url).origin,...[process.env.APP_URL,process.env.AUTH_URL].filter((v):v is string=>!!v).map(v=>new URL(v).origin)];if(!allowed.includes(req.headers.get('origin')||''))throw new PipelineError('Same-origin request required',403);}
