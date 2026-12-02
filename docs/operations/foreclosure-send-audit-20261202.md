# Foreclosure send-path audit

Scope: `tolley-site` based on `a8907851`, plus read-only inspection of Spark's `growth-engine/outbound/send-approved-direct.mjs`. This is a code-path review, not evidence of deployed version, current scheduler enablement, campaign membership, configured keys, or recent live delivery. Other repositories and Mac mini processes were not audited.

## Property-owner contact paths

| Path | Finding and protection in this branch |
| --- | --- |
| `app/api/sms/webhook` | Generic AI replies already create W/D drafts in this tree. The only `sendSms` call is the fixed opt-in confirmation. No change to auto-reply behavior was needed. |
| `app/api/sms/send` → `lib/twilio.sendSms` | Legacy SYNC_SECRET sends do not carry pipeline approval. The shared boundary rejects protected recipients without a valid claimed, unchanged approved PipelineTouch. |
| `app/api/sms/sequences/[id]/enroll` | Protected recipients/lead IDs cannot enroll in automatic sequences. |
| `app/api/cron/sequence-process` | Existing protected enrollments are paused. Shared send guard is a second boundary. |
| `app/api/cron/deal-review-blast`, reviews, dispatch SMS, W/D welcome/messaging | They use shared `sendSms`. A number identified as a pipeline or legacy owner prospect requires the pipeline approval path; an unrelated transactional recipient retains existing behavior. |
| `app/api/wd/call`, `app/api/wd/voice/dial` | Protected targets are rejected both when creating a call and before the signed bridge actually dials. Manual approved call-script records are available in the new workspace. |
| `app/api/hq/touches/[id]`, `bulk-approve` | `offer=listing` approvals are blocked here; move seller drafts through the owner pipeline. Other unrelated B2B offers keep their existing behavior. |
| `scripts/hq-approved-touches.mjs list-approved-direct` | Returns no legacy seller touches, with an explicit blocked reason. |
| Spark `growth-engine/outbound/send-approved-direct.mjs` | Read only. It reads the bridge above, then calls `/api/sms/send` or `/api/hq/send-email`. Both transport paths now reject protected legacy outreach lacking the pipeline workflow. Its local LIVE flag and cron state were not changed or verified. |
| `app/api/hq/send-email` → `lib/leads/email-transport.sendPlainEmail` | Protected owner emails are rejected. The new pipeline email/mail/social workflow records reviewed manual delivery; no automatic email sender is connected. |
| `lib/hq-instantly`, non-listing `list-approved` | Existing non-listing B2B flow retained. Listing approvals/exports do not enter that flow; the new pipeline never enrolls an Instantly campaign. |
| New `/api/hq/foreclosure/send` | Owner/MFA + same-origin + explicit deployment flag + content-bound approval + current suppression/registry/consent checks + serialized claim. Ambiguous provider failure cannot auto-retry. |
| New Grok A–F | Proposal-only service has no sender dependency. Neither an agent response nor enrollment is message approval. |

Protection identifies current pipeline phone records, matching legacy property leads and legacy `offer=listing` contact records. A newly introduced sender that directly calls an external provider instead of the shared boundary must undergo its own review. A phone or email absent from every protected source cannot be classified from identity inference; do not claim universal coverage of unknown external lists.

## Other cron and outbound families

These are not consumers of the new PipelineTouch queue. No pipeline promotion writes to their recipient or content tables.

| Family | Behavior / boundary |
| --- | --- |
| `distress-scan`, `probate-scan`, research/dossier jobs | Research and owner reporting, not approved homeowner delivery. Legacy paid dossier tracing is now manual-only; provider keys alone cannot start paid tracing. |
| `leads-monday-digest` | Existing subscriber digest; distinct from a past-client newsletter. Pipeline promotion does not create DigestSubscriber rows. |
| `estate-sale-alert` | Existing event/subscriber email flow; pipeline promotion does not create VIP subscriptions. No claim of a new blanket approval requirement for unrelated estate alerts. |
| `treasure-haul-drop-email` | Existing store/drop subscriber mail; pipeline promotion does not subscribe owners. |
| `food-expiring`, `food-trial-ending`, `food-reengagement` | Existing food-app user emails, not foreclosure follow-up. |
| `smtp-health` | Operator diagnostic mail, not owner-prospect outreach. |
| `content-publish` → `lib/content/scheduler` | Existing scheduled content publication. Plug-in F writes only pipeline drafts and never schedules content here. |
| `treasure-haul-daily`, `treasure-haul-weekly`, `treasure-haul-spotlight`, `treasure-haul-guess-price` | Existing social publication jobs. F does not write their source queues or invoke Facebook publishing. |
| `customer-retention` | Retention/aggregation, not a customer messaging job. |
| New `foreclosure-maintenance` | Saves owner deadline reminders/history and notice/priority updates. No outbound provider or client reminder. |
| Auth/password reset, invoice email, lead intake owner notifications, W/D/shop autoresponders | Existing transactional paths retained. No new pipeline enrollment or notification subscription is created. |

This audit is not a live acceptance test. Before enabling any paid/live integration, inspect its actual configuration and recent logs, prove its recipient-source boundaries with fixtures, and test approval/suppression again at delivery. Newsletter/social integrations must implement their own unsubscribe/account/footer rules before activation; the current pipeline records manual delivery only.
