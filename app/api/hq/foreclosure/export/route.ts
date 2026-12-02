import { owner,failure,response } from "@/lib/foreclosure/http";
import { csv,sheetRows,syncSheet } from "@/lib/foreclosure/sheets";
export const runtime="nodejs";
export async function GET(){try{await owner();return new Response(csv(await sheetRows()),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=foreclosure-pipeline.csv","Cache-Control":"private, no-store"}});}catch(e){return failure(e);}}
export async function POST(request:Request){try{return response(await syncSheet(await owner(request)));}catch(e){return failure(e);}}
