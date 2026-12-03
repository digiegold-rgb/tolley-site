import { GoogleAuth } from "google-auth-library";
import { prisma } from "@/lib/prisma";
import { PipelineError } from "./policy";
export function csv(rows:(string|number)[][]) {
 return rows.map(row=>row.map(value=>{
   let s=String(value);if(/^[\s]*[=+@-]/.test(s))s=`'${s}`;
   return `"${s.replaceAll('"','""')}"`;
 }).join(",")).join("\r\n");
}
export async function sheetRows() {
 const rows=await prisma.leadPipeline.findMany({where:{mergedIntoId:null},orderBy:[{saleDate:{sort:"asc",nulls:"last"}},{id:"asc"}],include:{notices:{select:{sourceUrl:true}},receipts:{select:{amountCents:true}}}});
 return [["Opportunity ID","Business","Stage","Property","Owner","Sale date","Priority","Source type","Source reference","Collected revenue USD"],
 ...rows.map(p=>[p.id,p.business,p.stage,p.propertyAddress||"not_stated",p.ownerName||"not_stated",p.saleDate?.toISOString().slice(0,10)||"not_stated",p.priorityScore,p.sourceType,p.notices[0]?.sourceUrl||p.sourceRefId,(p.receipts.reduce((n,r)=>n+r.amountCents,0)/100).toFixed(2)])];
}
// One dedicated tab, fully replaced with literal cells in one atomic batch.
// No row append race, formulas, phone export or Sheet-to-DB decision import.
export async function syncSheet(actor:string) {
 const spreadsheetId=process.env.FORECLOSURE_SHEET_ID;
 const raw=process.env.FORECLOSURE_GOOGLE_SERVICE_ACCOUNT_JSON;
 if(!spreadsheetId || !raw)throw new PipelineError("Configure the shared sheet and service account before syncing");
 if(!/^[A-Za-z0-9_-]+$/.test(spreadsheetId))throw new PipelineError("Invalid configured spreadsheet ID");
 const credentials=JSON.parse(raw);
 // Use only the selected service-account identity; do not accept credential
 // configuration that can run an external executable or redirect token hosts.
 const auth=new GoogleAuth({credentials:{client_email:credentials.client_email,private_key:credentials.private_key},scopes:["https://www.googleapis.com/auth/spreadsheets"]});
 const client=await auth.getClient();
 const base=`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
 const metadata=await client.request<{sheets?:{properties:{sheetId:number;title:string}}[]}>({url:base,params:{fields:"sheets.properties"}});
 const title="Foreclosure pipeline";
 let sheetId=metadata.data.sheets?.find(s=>s.properties.title===title)?.properties.sheetId;
 if(sheetId===undefined) {
   const added=await client.request<{replies:{addSheet:{properties:{sheetId:number}}}[]}>({url:`${base}:batchUpdate`,method:"POST",data:{requests:[{addSheet:{properties:{title}}}]}});
   sheetId=added.data.replies[0].addSheet.properties.sheetId;
 }
 const values=await sheetRows();
 await client.request({url:`${base}:batchUpdate`,method:"POST",data:{requests:[{updateSheetProperties:{properties:{sheetId,gridProperties:{rowCount:Math.max(1000,values.length),columnCount:10,frozenRowCount:1}},fields:"gridProperties"}},{updateCells:{range:{sheetId},rows:values.map(row=>({values:row.map(value=>({userEnteredValue:typeof value === "number"?{numberValue:value}:{stringValue:value}}))})),fields:"userEnteredValue"}}]}});
 await prisma.pipelineAction.create({data:{key:`sheet:${crypto.randomUUID()}`,actor,requestHash:"sheet-mirror",response:{rows:values.length-1}}});
 return {ok:true,rows:values.length-1};
}
