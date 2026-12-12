# T-Agent roster verification

The CSV fallback below is superseded, when available, by the [connected daily Heartland directory](tagent-directory-verification.md). No CSV is required for the connected source. This feature records verified identity/membership; it does not open unreviewed legacy MLS routes or grant administration.

## Prepare the roster

Use `public/templates/tagent-roster.csv` (also downloadable from the HQ import panel).

| Column | Value |
| --- | --- |
| legal_name | Full state-license name. Exact normalized matching; no fuzzy matching or inferred nicknames. `Last, First` is accepted when quoted in CSV. |
| email | Agent’s known email from the trusted source. Never derived from the applicant’s claims. |
| license_state | MO or KS |
| license_number | Text, preserving leading zeroes. Case is normalized; punctuation is preserved. |
| brokerage | Brokerage name, required for owner evidence/review |
| heartland_member_id | Heartland ID, or blank if unavailable |
| heartland_status | active, inactive, or unknown |
| email_type | individual, shared, or unknown. Only individual can auto-approve. |
| last_updated | YYYY-MM-DD when the source last confirmed this membership/contact information; not merely the CSV export date |

All columns must exist; order may vary. CSV accepts UTF-8 BOM, CRLF, quoted commas, escaped quotes, and quoted newlines. Maximum 8 MB / 20,000 rows. Duplicate state+license is rejected; repeated emails are flagged and kept for manual review (including a dual-state agent appearing twice). Future dates and malformed records are rejected before any import occurs. Empty rosters cannot replace an existing roster.

## Import in HQ

Open `/hq/tagent-reviews`. The Trusted agent roster panel accepts CSV and a source description. Preview shows total, active, stale, non-individual, and repeated-email counts. Confirm that the file is a trusted complete snapshot, then select Replace active roster. Owner authentication, completed MFA and same-origin writes are required; impersonation cannot import.

The server compares the preview checksum to the submitted file and commits the entire new snapshot atomically. It retains provenance and previous snapshots. Replacing the roster invalidates all outstanding verification links and returns all automatically approved accounts to pending; manual approvals remain owner-managed. Review lists can be refreshed after importing. No bulk email is sent during import. Existing applicants request a new verification link from their workspace after the import.

## Automatic approval

1. Signup or submission saves a pending application. A matching record must have active Heartland status, individual and unique email, matching state/license and normalized legal name, and membership/contact evidence no older than 30 days.
2. Email goes only to the matching roster address. Three requests/hour per account and per hashed recipient are allowed. The link contains a 256-bit random secret in a URL fragment. Only its SHA-256 hash is stored; it is bound to the account, application revision and roster snapshot, expires after 30 minutes, and is single-use. Mail failure leaves the application pending and invalidates the challenge.
3. Applicant signs into the same account, opens the link and selects Confirm email. GET requests/email security scanners cannot approve. A wrong account cannot consume the challenge.
4. The state adapter checks active licensure and an exact normalized state-returned name. An expired/unparseable expiration date, unmatched name, inactive license or registry outage sends the application to HQ. Missouri uses the existing MOPro adapter with bounded fetch timeouts. Kansas currently returns manual review; no reliable automated KREC adapter is claimed.
5. A transaction rechecks current application, roster, freshness, token and unique license ownership. Only then does it mark the account automatically approved, retain state evidence and write an audit entry. The same license cannot auto-approve a second account. Owner rejection/revocation disables future automatic approval, even if the applicant resubmits their details.

The state lookup does not establish Heartland membership or email ownership. Those come from the owner-attested roster and the email challenge. Brokerage is retained as roster evidence; state brokerage matching is not claimed because the current state adapter does not return that field.

`hasVerifiedAgentAccess(userId)` checks current status, current active roster, roster freshness and a maximum 30-day state-check age. All future licensed feature gates must use this check rather than a cached `status`, session role or MCP scope. A stale automatic approval is ineligible; requesting a new link moves it back to pending. This does not yet replace the unfinished legacy entitlement audit.

## Interfaces

- Owner `GET /api/hq/tagent-roster`: current batch provenance/count, no public roster enumeration.
- Owner `POST /api/hq/tagent-roster`: `{csv,source,mode:"preview"}`; activation adds `mode:"import",checksum,trusted:true`.
- Account `POST /api/tagent/verification/email`: begin/retry a challenge.
- Account `POST /api/tagent/verification/confirm`: `{token}`; CSRF-protected, authenticated, bounded body.
- Account `GET /api/tagent/verification`: application plus `accessVerified`.
- Existing application submission and owner review endpoints retain their forms, with automatic workflow and revocation handling added.

## Deployment and validation

Apply the foundation migration `20261212120000_tagent_private_workspace`, then `20261212140000_tagent_roster_verification` before deploying. Never run every pending migration in this shared checkout without reviewing its unrelated changes. The second migration preserves previous rejected/revoked decisions by backfilling the automatic-approval block.

Configure the existing `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`, `EMAIL_SERVER_USER`, `EMAIL_SERVER_PASSWORD`, and `EMAIL_FROM`. `TAGENT_PUBLIC_ORIGIN` defaults to `https://www.tolley.io`; it must be a trusted HTTPS origin. The link origin never comes from request headers. SMTP connection/greeting/socket timeouts are bounded. No new paid identity provider is required.

Tests run only against isolated PostgreSQL at `postgresql://postgres@127.0.0.1:55449/tagent_test`:

- `node tests/tagent-auto-verification.mjs`: actual migrated schema; roster parsing/preview/import; owner/CSRF; hashed mailbox proof; concurrent use; account claims; stale/replaced roster; expiry; state outages/inactive/name mismatch; shared/duplicate emails; SMTP failure; owner revocation and resubmission bypass denial. Email delivery and state responses are test doubles, not live acceptance tests.
- `node tests/tagent-private-workspace.mjs`: existing isolation/MCP regression suite.

Before production: complete the parent release requirements, restore missing installed dependencies, verify the migration on a release copy, run full build/browser checks, then test one owner-controlled roster record and mailbox with the live state adapter. The new route returns verification status only; no admin, global MLS switch, or shared credentials are exposed.
