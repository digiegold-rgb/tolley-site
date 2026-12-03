export function propertyFixture(overrides:Record<string,unknown>={}) {
  return {ListingKey:"fixture-1",ListingId:"HMSTEST001",OriginatingSystemName:"hmls",MlgCanView:true,MlgCanUse:["IDX"],
    InternetEntireListingDisplayYN:true,InternetAddressDisplayYN:true,StandardStatus:"Active",PropertyType:"Residential",
    StreetNumber:"100",StreetName:"Example",StreetSuffix:"Lane",City:"Independence",StateOrProvince:"MO",PostalCode:"64055",
    ListPrice:275000,BedroomsTotal:3,BathroomsFull:2,BathroomsHalf:1,LivingArea:1650,
    ListOfficeName:"Example Listing Brokerage — synthetic test data",ListAgentFullName:"Example Agent",AttributionContact:"example@example.invalid",
    ModificationTimestamp:new Date(Date.now()-60000).toISOString(),PrivateRemarks:"SECRET_PRIVATE_NOTE",OwnerPhone:"SECRET_OWNER_PHONE",
    score:99,_firstObservedPrice:999999,Media:[{MediaURL:"https://private.invalid/token=SECRET"}],...overrides};
}
