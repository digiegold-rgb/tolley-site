# Heartland IDX staging review — November 30, 2026

Review homepage and intended website URL: https://www.tolley.io/housing

Heartland requested brokerage name, logo, and agent name on the homepage for
the existing Marta Grace / yourkchomesllc license request. The page identifies
United Real Estate Kansas City, Marta as Broker/Owner, and Jared Tolley as agent
with Your KC Homes LLC. Contact details and brokerage artwork come from the
[brokerage office page](https://www.unitedrealestatekansascity.com/ouroffice.htm).
Logo source: https://media.bullseyeplus.com/Offices/4697/Logos/4697_330202291330AM.jpg
(PNG content, preserved locally). The parent Tolley homepage is unchanged.

## Existing request workflow

Reviewed the current [MLS Grid resources](https://www.mlsgrid.com/resources#dataconsumer),
including the November 2026 access, edit, resubmit, developer, and best-practices guides.

1. After public verification, open Manage Subscriptions, the existing subscription,
   Licenses, and Marta Grace's existing request.
2. Inspect existing broker/agent identities and selected uses. Preserve the signed
   broker identity; do not mistake the vendor account name for the brokerage name.
3. Use Edit Website URL and Edit Staging URL to point to the actual review homepage,
   https://www.tolley.io/housing, and save each field. This route is both the public
   preview and intended property-search destination.
4. Use **Resubmit to MLS** after completing the requested corrections. Resend Request
   emails a customer for signature and is a different operation.
5. Wait for MLS approval before finalizing the license and any payment. Do not
   describe submission or deployment as approval.

## Scope and activation requirements

This branding preview has no listing search, sample listings, MLS data connection,
or new AI integration. It does not establish full IDX compliance or MLS acceptance.
The existing housing digest and inquiry form remain separate from the planned search.

The [IDX rules](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
require prominent participant branding and visible brokerage identification.
Before activating listings, implement adjacent listing attribution, source credit
and approved source logo, consumer-use notices, actual retrieval timestamps,
seller display restrictions, and data removal/refresh controls. Heartland also
requires Coming Soon activation dates and restricts off-market statuses.
Confirm Heartland-specific documentation inside the account. Review the copyright
complaint process and designated-agent requirements before listing display.

The [AI Use Addendum](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf)
applies to T-Agent if it uses licensed data. Confirm selected uses, provider retention
and training controls, attribution, and end-user terms before connecting it. Persistent
embeddings/retrieval indexes and general model training are not implicitly authorized.

The developer checklist calls for separate test data/product environments before
replication. Use v2, sequential pagination and incremental cursors; handle deletion
flags and self-host media. This page release does not perform an import or modify
the existing replication worker.
