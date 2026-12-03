import {GET as authorize} from "@/app/api/property-oauth/[action]/route";
export const dynamic="force-dynamic";
export function GET(request:Request){return authorize(request,{params:Promise.resolve({action:"authorize"})});}
