import {readResearch} from '@/lib/bob/store';
export async function GET(){
 return Response.json(await readResearch(),{headers:{'Cache-Control':'public, max-age=0, s-maxage=300','X-Robots-Tag':'noindex'}});
}
