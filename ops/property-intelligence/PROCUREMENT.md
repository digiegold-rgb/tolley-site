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
