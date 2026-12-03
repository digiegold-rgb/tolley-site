import {OAUTH_HEADERS,propertyResourceMetadata} from "@/lib/property-oauth";
export function GET(){return Response.json(propertyResourceMetadata(),{headers:OAUTH_HEADERS});}
