// Operator-only: fills the public snapshot; no provider credentials or private portfolios.
import {refreshResearch} from '../../lib/bob/store';
import {prisma} from '../../lib/prisma';
async function main(){for(let i=0;i<5;i++)console.log(await refreshResearch());}
main().catch(()=>{console.error('Public research initialization failed');process.exitCode=1}).finally(()=>prisma.$disconnect());
