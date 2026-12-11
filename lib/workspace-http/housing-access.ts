import {buyerSameOrigin,buyerRequestBody} from "@/lib/buyer-request";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {owner,response,failure} from "@/lib/foreclosure/http";
import {OAuthError,eligiblePropertyUser,propertyAccountBlocked,setPropertyAccountBlocked} from "@/lib/property-oauth";
export const dynamic="force-dynamic";
export async function GET(request:Request){try{await owner();const email=new URL(request.url).searchParams.get("email")?.trim().toLowerCase();if(email && !z.email().max(254).safeParse(email).success)return response({error:"Enter an exact email address."},400);const users=await prisma.user.findMany({where:{email:email?{equals:email,mode:"insensitive"}:{not:null}},select:{id:true,email:true,emailVerified:true},orderBy:{createdAt:"desc"},take:100});return response({accounts:await Promise.all(users.map(async user=>({...user,blocked:await propertyAccountBlocked(user.id),eligible:!!user.email && await eligiblePropertyUser({id:user.id,email:user.email})})))});}catch(e){return e instanceof OAuthError?response({error:e.error},e.status):failure(e);}}
export async function POST(request:Request){try{const actor=await owner();if(!buyerSameOrigin(request))return response({error:"Invalid request origin"},403);const input=z.object({userId:z.string().min(1).max(200),blocked:z.boolean()}).parse(await buyerRequestBody(request,2048));await setPropertyAccountBlocked(input.userId,input.blocked,actor);return response({ok:true});}catch(e){return e instanceof OAuthError?response({error:e.error},e.status):failure(e);}}
