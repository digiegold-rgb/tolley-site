# Data procurement worksheet — December 10, 2026

No provider contacted, purchased, or activated. Compare written quotes before
choosing a recurring budget. Obtain contractual rights for the intended public
aggregates and signed-in investor research separately; an MLS login does not
establish those rights.

## County scope

Kansas: Johnson (20091), Leavenworth (20103), Linn (20107), Miami (20121),
Wyandotte (20209).

Missouri: Bates (29013), Caldwell (29025), Cass (29037), Clay (29047), Clinton
(29049), Jackson (29095), Lafayette (29107), Platte (29165), Ray (29177).

All 14 are in the initial coverage registry. No county's full parcel population,
complete mortgage history, or tax-delinquency feed has yet been verified for this
new system. Existing KC renovation research remains independently available.

## Source candidates to compare

| Candidate | Published capability | What still needs a quote/sample |
| --- | --- | --- |
| County assessor/GIS, recorder, collector and courts | Authoritative records; Johnson County AIMS publishes data-access options | Per-county bulk availability, permitted uses, cost, identifiers, updates and historical completeness |
| Regrid parcel files | County-organized bulk parcel delivery, formats including CSV and NDGeoJSON | All 14 county field completeness, refresh terms, ownership availability and rights; do not assume enhanced ownership bulk is available to new customers |
| ATTOM bulk / transactions | Advertises assessor, deed, mortgage and related property data | County-level loan/release coverage, delinquent-vs-assessed tax distinction, historical depth, minimum licensing fees and downstream display rights |
| Existing Heartland MLS replica | Existing local listing fields | Authorized analytics use, applicable listing statuses, complete historical availability and redistribution terms; no direct API calls from this system |

Sources checked:
- Johnson County: https://aims.jocogov.org/aimsdata/
- Regrid delivery: https://support.regrid.com/docs/parcel-data-onboarding-faq
- Regrid ownership limitations: https://support.regrid.com/docs/enhanced-ownership
- ATTOM bulk fields: https://www.attomdata.com/solutions/delivery/bulk-data-licensing/how-it-works/
- MLS Grid uses: https://docs.mlsgrid.com/api-documentation/api-version-2.0

## Quote request contents (draft, not sent)

Request a baseline plus incremental updates across the 14 FIPS codes, with stable
parcel/document identifiers, parcel split/merge handling, 20-year available deed
and mortgage history, releases/refinances/lien positions, actual delinquent tax
years and resolutions, property units/new-construction flags, and recording dates.
Ask for field-level county coverage and missing-value definitions, retention and
retraction requirements, sample files, historical backfill price, recurring fee,
minimum term, update costs, request/byte caps, and rights for public aggregate
maps and authenticated investor research. Quotes should explicitly distinguish
assessed taxes from unpaid taxes and modeled debt from recorded instruments.

Record each proposal's first-year total (setup + baseline + backfill + 12 months
updates + expected overages), renewal total, coverage gaps and contractual rights.
A quote is not permission to purchase. Infrastructure storage/backup costs must
also be estimated from the provider's sample before loading a regional baseline.

Acceptance: unique county/parcel coverage reconciles to stated source inventory;
unit/condo treatment is documented; sample ownership, loan/release and unpaid-tax
histories agree with official records; source and update timestamps are supplied;
source permissions map to registry flags; missing fields remain unknown.

## December 11 live acquisition findings

- KCMO authoritative live service discovered via official ArcGIS item
  `66462d38afed44998e634ae9ffdbd3f4`, explicitly licensed “For Public/Internal Use”:
  https://mapd.kcmo.org/kcgis/rest/services/AGOL/MapServer/6 . City says quarterly
  maintenance. Captured 203,733 shapes; reconciled to 197,841 addressable parcels
  (Cass 12, Clay 47,911, Jackson 132,057, Platte 17,861). Missing/ambiguous records
  remain in private originals. This is city coverage, not four complete counties.
- Superseded discovery: Socrata 6g4y-sh3m contains a 2023 snapshot. A partial
  download was stopped; none of that historical baseline was imported.
- KCMO issued renovation records: 1,033 permits with unambiguous parcel matches from the
  trailing year; source version December 8. Three records lack a valid link to
  an addressable imported parcel. Two initial orphan links were withdrawn with
  retained corrections; the empty parcel was rejected. No tax-debt inference.
- Wyandotte's published parcel metadata reserves secondary distribution to
  permission: https://gisapp.wycokck.org/gisdata/shp/vacant_py_metadata.htm .
  Public endpoint existence does not authorize redistribution; not loaded.
- Johnson AIMS explicitly puts property services in its secured/subscriber tier:
  https://aims.jocogov.org/AIMSData/aimsonline.aspx . No subscription purchased.
- Clay official ArcGIS parcel service found; no affirmative bulk redistribution
  terms located. County directs data requests to its GIS office. Not activated.
- Jackson's full-county endpoint timed out during bounded discovery. Its 2026
  tax sale was canceled for record verification; an auction list is not a current
  year-by-year delinquency feed:
  https://www.jacksongov.org/Government/Departments/Collection/Delinquent-Land-Tax-Sale .
- No full mortgage/deed/release or delinquent-tax feed was obtained. Original
  mortgage principal must remain distinct from modeled balance. Quitclaim deeds
  are transfers, not evidence of a market-price sale, payoff, or distress.

### Heartland member exports (public documentation, not signed-in account limits)

Heartland includes Remine Insights, advertises mortgage rate/age and ownership/
transaction history, and lists Pro upgrades at $49/month or $499/year:
https://kcrar.com/kcrar-members/heartland-mls/benefits-and-tools/remine/ .
Remine's November 2026 terms list 3,500 property exports/month for Insights and
10,000 for Pro; account-specific agreements may override. They restrict combining
service data into other products and public bulk display. Export availability is
not permission to populate this product: https://remine.com/reminetos/ .

Heartland's older Realist guide documents CSV/custom exports, up to 3,000 per
export; its screenshot shows a 5,000/month allowance. Neither number establishes
Jared's current account allowance. Confirm the live Export Status and selected
export fields. A property-history panel may contain deed/loan events that are not
included in a bulk export:
https://www.heartlandmls.com/matrixdocs/Realist_Introductory_Guide_to_Realist_V3.pdf .
No Remine/Realist data was downloaded, account upgraded, quota spent, or provider
contacted. No source was enabled on assumed reuse rights.
