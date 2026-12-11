const destinations:Record<string,string>={
 '/hq/property-intelligence':'/leads/tools/property-intelligence',
 '/hq/housing-intelligence':'/leads/tools/property-intelligence/systems',
 '/hq/housing-acquisition':'/leads/seller-engine/outcomes',
 '/hq/client-dossiers':'/leads/client-dossiers',
 '/hq/foreclosure':'/leads/tools/distress',
 '/hq?tab=inbound':'/leads/inquiries',
};
export function nativeDestination(href:string){return destinations[href]??(href.startsWith('/hq')?'/leads/admin':href);}
