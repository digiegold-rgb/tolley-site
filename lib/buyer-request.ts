export function buyerSameOrigin(request:Request) {
  return request.headers.get("origin") === new URL(process.env.APP_URL || request.url).origin;
}
export async function buyerRequestBody(request:Request,limit:number):Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks:Uint8Array[]=[];
  let size=0;
  while (true) {
    const {value,done}=await reader.read();
    if (done) break;
    size+=value.length;
    if (size>limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  let body:unknown;
  try { body=JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch {return null;}
  return body;
}
