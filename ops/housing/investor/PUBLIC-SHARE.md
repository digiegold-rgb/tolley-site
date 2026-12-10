# Client investor study

`/agent/billma` is a public, unlisted client study. The owner explicitly requested
publication on December 10, 2026. Do not send the link to a client without a
separate instruction to communicate.

The private CRM activity `investor-share:billma` binds the page to its owner/lead.
No lead identifiers, contact details, correspondence, identity research or internal
review notes are serialized to the public page. Its server projection constructs
an explicit allowlist. It reads the current eligible report and fails closed when
the lead is suppressed, the owner is inactive or correspondence changes criteria.

Use the operator script with a protected DATABASE_URL, never a provider credential:

```
node --import /path/to/tsx/loader.mjs ops/housing/investor/share.ts publish LEAD_ID
node --import /path/to/tsx/loader.mjs ops/housing/investor/share.ts revoke LEAD_ID
```

The script refuses to reassign a share to another lead. Revocation returns 404;
the dynamic page and no-store response prevent a stale cached publication.
The public page is excluded from search indexing and the public route directory.
No contact details or real lead identifiers belong in this repository.

Area statistics retain their source dates. Public property cards require the
public-property feature switch, a fresh available feed, an allowlisted payload,
active status, matching price and an unchanged source revision. The worker's
private lease references are not public IDX records and are omitted. Entered
rents are explicitly scenarios. Stale feeds hide public listing cards while
leaving area evidence and the standalone calculator usable. Private owner
studies retain their existing saved-snapshot behavior.

All listing requests read the website cache. This feature never calls MLS Grid,
clears a hold or starts a worker. Recovery is governed by ~/mls-grid/OPERATIONS.md.

Validation: `tests/investor-public.ts` checks the projection and stale/withdrawn/
changed/invalid listing exclusions. `tests/investor-public-browser.mjs` runs only
against the disposable seller database and localhost:3087, testing anonymous
access, response privacy, noindex, area tabs, modal, scenario calculations,
reload persistence, mobile width, feed outage and revocation. Both accept a
private report fixture path; the fixture is never committed.
