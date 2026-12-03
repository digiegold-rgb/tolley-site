import {OAUTH_HEADERS,propertyOAuthMetadata} from "@/lib/property-oauth";
export function GET(){return Response.json(propertyOAuthMetadata(),{headers:OAUTH_HEADERS});}
