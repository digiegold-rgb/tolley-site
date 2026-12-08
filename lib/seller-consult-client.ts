import { submitLead } from "./lead-capture-client";
import { browserAttribution } from "./discovery-browser";

export function saveSellerConsult(requestId:string,data:FormData,fields:Record<string,unknown>) {
  return submitLead("/api/lead/action",{
    requestId,subsite:"homes",action:"request_realtor_consult",
    contact:{name:data.get("name"),phone:data.get("phone") || undefined,email:data.get("email") || undefined},
    fields:{...fields,acquisition:{emailUpdates:data.get("housingEmailUpdates")==="yes",preferredContact:data.get("preferredContact")==="email"?"email":"phone",...(data.get("sellerCity")?{city:String(data.get("sellerCity")).slice(0,100)}:{})}},attribution:browserAttribution(String(data.get("source") || "")),
  });
}
