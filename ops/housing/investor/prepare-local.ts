// One-time operator dry run against an existing lead; does not write the database.
import {writeFileSync} from 'node:fs';
import {prisma} from '../../../lib/prisma';
import {currentMandate} from '../../../lib/leads/investor-research';
async function main(){
 const leadId=process.argv[2],output=process.argv[3];if(!leadId||!output)throw Error('leadId and private output path required');
 const lead=await prisma.lead.findUniqueOrThrow({where:{id:leadId},select:{ownerSubscriberId:true}});if(!lead.ownerSubscriberId)throw Error('Owner missing');
 const c=await currentMandate(lead.ownerSubscriberId,leadId);
 writeFileSync(output,JSON.stringify({profiles:[{leadId,briefId:c.briefId,researchMandate:c.mandate}]}),{mode:0o600});
 console.log(JSON.stringify({eligible:c.mandate.eligible,review:c.mandate.review}));
}
main().finally(()=>prisma.$disconnect());
