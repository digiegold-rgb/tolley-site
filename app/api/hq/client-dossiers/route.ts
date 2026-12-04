import {ownerToolSession} from '@/lib/leads/owner-tool-auth';
import {body,response,failure} from '@/lib/foreclosure/http';
import {applyDossier,dossierHistory,DossierError} from '@/lib/client-dossiers/store';
export const runtime='nodejs';
export async function POST(req:Request){
 try{
  const session=await ownerToolSession();if(!session?.user?.id)return response({error:'Owner MFA required'},401);
  if(req.headers.get('origin')!==new URL(req.url).origin)return response({error:'Invalid origin'},403);
  return response(await applyDossier(session.user.id,await body(req,16000)));
 }catch(e){if(e instanceof DossierError)return response({error:e.message},e.status);return failure(e);}
}
export async function GET(req:Request){
 try{
  const session=await ownerToolSession();if(!session?.user?.id)return response({error:'Owner MFA required'},401);
  return response(await dossierHistory(session.user.id,new URL(req.url).searchParams.get('id')||''));
 }catch(e){if(e instanceof DossierError)return response({error:e.message},e.status);return failure(e);}
}
