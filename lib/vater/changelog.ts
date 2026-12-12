/**
 * lib/vater/changelog.ts — the single source of truth for "what version of
 * Jelly Studio is this, and what changed in it".
 *
 * ───────────────────────────────────────────────────────────────────────────
 * BUMP RULE (follow it, don't improvise)
 *
 *   MINOR (1.3 → 1.4)  one per SHIPPED user-facing feature. If Trey asked
 *                      for it and a customer can now see or click something
 *                      new, that is a new minor. Several small features that
 *                      ship together share one minor entry.
 *   PATCH (1.3 → 1.3.1) fixes, copy changes, perf, anything a user would
 *                      describe as "it works right now" rather than "there's
 *                      a new thing".
 *
 *   The CHANGELOG entry lands in the SAME COMMIT as the feature. A feature
 *   shipped without its entry is a regression in this file, not a nicety —
 *   the in-app "What's new" panel and GET /api/vater/changelog both read
 *   straight from here, and the unread dot on the header pill keys off
 *   APP_VERSION.
 * ───────────────────────────────────────────────────────────────────────────
 *
 * Dates are the SHIP dates, verified against
 *   git log --date=short -- app/animate components/animate lib/vater app/api/vater
 * Newest entry first; the UI renders this array in order.
 */

export const APP_VERSION = '1.116.1';

export interface ChangelogEntry {
  /** Semver-ish, matches APP_VERSION for the newest entry. */
  version: string;
  /** ISO date (YYYY-MM-DD) the version shipped to production. */
  date: string;
  /** One short line — what this release IS. */
  title: string;
  /** Bullets, customer-readable. No commit hashes, no file paths. */
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  { version: '1.116.1', date: '2026-12-12', title: 'A cleaner Generate page, with 16:9 back', items: ['Repeated titles, status lines, and the second Advanced section are gone. Each setting shows once.', '720p, 1080p, and 2K can be 16:9, and that shape is sent to the Spark. 2K at 5 or 10 seconds still pauses the chat model and runs one at a time.'] },
  { version: '1.116',date:'2026-12-12',title:'Connect agent verification to the private Heartland directory',items:['Agent signup now checks the daily private directory, confirms the listed mailbox and independently checks the state license.','Added private saved workspaces, account-scoped MCP keys and an owner review queue for ambiguous or unavailable checks.','MLS Stop, stale directory records, membership removals and owner revocation block automatic eligibility.'] },
  { version: '1.115.1', date: '2026-12-12', title: 'Consistent directory dates', items: ['Agent update dates display consistently in Central time while filtering.'] },
  { version: '1.115', date: '2026-12-12', title: 'Search agents and properties as you type', items: ['Agent and property results narrow automatically while typing, with no Search click required.', 'Property exploration starts with the full inventory, while saved searches retain their filters.', 'Older searches are cancelled so the latest text always controls the results.'] },
  { version: '1.114.1', date: '2026-12-12', title: 'Agent directory theme coverage', items: ['The agent directory uses the shared T-Agent theme in light and dark modes.'] },
  { version: '1.114', date: '2026-12-12', title: 'Private agent directory', items: ['T-Agent Admin can search Heartland agents by name, email, phone, license number and brokerage.', 'Daily updates keep agent contact details current.'] },
  { version: '1.113.1', date: '2026-12-12', title: 'Separate stores from T-Agent', items: ['Store management has its own Shop workspace, with existing bookmarks preserved.', 'T-Agent navigation removes the duplicate All features menu and retains Unclaimed Funds.'] },
  { version: '1.113', date: '2026-12-12', title: 'Copy long-form effect settings forward', items: ['Each long-form scene can copy its effect and look settings onto the scenes after it.', 'A second control raises LoRA and image strength by 10% on every later scene, up to the control maximum.', 'The change confirms what it updated and can be undone. Prompts, reference images, and seeds stay on their own scenes.'] },
  { version: '1.112', date: '2026-12-12', title: 'Stitch library videos in the order you tap', items: ['The Generate library shows rendered videos. Saved stills stay stored and can still be picked for Image to Video.', 'Select clips one at a time, in any order. Each clip shows its number, and tapping it again removes it and renumbers the rest.', 'Stitch joins those clips with hard cuts and their audio, pads mismatched sizes to the first clip, and saves the new video while progress is visible.'] },
  { version: '1.111', date: '2026-12-12', title: 'LTX sizes match what the Spark actually rendered', items: ['720p can be 5 to 20 seconds. 1080p and 2K can be 5 or 10 seconds. Other sizes, including 4K upscale, are locked.', 'Bigger jobs pause the chat model, keep more memory free, and run one at a time. A short test-results note lists today’s Spark times.', 'Control explanations show when you hover, focus, or tap a button, so the buttons stay in line.'] },
  { version: '1.110', date: '2026-12-11', title: 'Choose light or dark throughout T-Agent', items: ['Added a persistent top-bar appearance switch across T-Agent, including private research, maps, pricing and the calculator.', 'Unified card, form, navigation and status colors, with visible keyboard focus and consistent control sizing.'] },
  { version: '1.109.3', date: '2026-12-11', title: 'Director plans accept any length cap', items: ['A Spark or Modal length cap is rounded to the scene length instead of stopping the director.', 'The planner cap shows the rounded length and the step it uses.'] },
  { version: '1.109.2', date: '2026-12-11', title: 'A simpler Generate page', items: ['Generate now starts with the working modes: Stills, Text to Image, Text to Video, Image to Video, Long form, and Cinema.', 'Reference, prompt, and the main settings come first. LoRA, seed, audio, and extra notes sit in a closed Advanced section.', 'Long-form scenes are cards with their own prompt, size, and length. Results stay in one strip, and the director chat opens only when you ask for it.'] },
  { version: '1.109.1', date: '2026-12-11', title: 'Generate only the scenes you ask for', items: ['Long form renders a scene only when you press Generate this scene or Render the filled-in scenes. A scene without an action stays unqueued.', 'The length control caps a drafted plan and does not add scenes. Motion asks for an action instead of filling a canned line. Switching generators clears the previous result.'] },
  { version: '1.109', date: '2026-12-11', title: 'A self-contained T-Agent investment workspace', items: ['Research notes, source health, match reviews, inquiries and client analyses now open directly inside T-Agent.', 'Added private account-saved investment portfolios, backup imports, profit maps and protection against conflicting edits.', 'Added coverage-qualified local market observations and repaired the general co-pilot model connection. Missing mortgage and tax feeds remain explicitly unknown.'] },
  { version: '1.108.1', date: '2026-12-11', title: 'Label the complete property inventory accurately', items: ['The T-Agent inventory total counts imported properties, including records whose residential scope still needs review.'] },
  { version: '1.108', date: '2026-12-11', title: 'Connect metro property research to T-Agent', items: ['Owner T-Agent now searches county inventory, links properties to leads and saves separate investor shortlists.', 'Added scoped, repeatable matching checks, Today updates and source-grounded property queries in the co-pilot.', 'Private evidence remains owner-only; existing MLS reports and the original Bob workspace are unchanged.'] },
  { version: '1.107.1', date: '2026-12-11', title: 'Page through unresolved property matches', items: ['Owner research can advance through all unresolved matches without waiting for earlier reviews to clear.'] },
  { version: '1.107', date: '2026-12-11', title: 'Private metro research and Bob preview comparisons', items: ['Added an owner-only property inventory map, source evidence, saved research lists and match review.', 'Added local-replica closing-date screening and observed listing history without estimating missing mortgage data.', 'Added county change tracking and side-by-side property comparisons on /bob2. The original Bob workspace is unchanged.'] },
  { version: '1.106.1', date: '2026-12-11', title: 'Recover MLS updates after connection interruptions', items: ['Temporary control-connection failures pause MLS requests and reconnect automatically after a cooldown.', 'Stop and provider safety holds still require an authorized Start. Admin now distinguishes reconnecting from a safety lock.'] },
  { version: '1.106.0', date: '2026-12-11', title: 'Connect the investor preview to real parcel records', items: ['Bob2 now uses the official Kansas City parcel baseline, linked issued-renovation records and local MLS matches to exclude marketed properties.', 'Source coverage and observation dates stay visible; missing mortgage, purchase and unpaid-tax facts remain unknown. The original Bob workspace stays unchanged.'] },
  { version: '1.105.5', date: '2026-12-10', title: 'Render preview timestamps consistently', items: ['Research timestamps now use an explicit UTC display so the server and browser agree when their time zones differ.'] },
  { version: '1.105.4', date: '2026-12-10', title: 'Preview the research engine separately at Bob2', items: ['Moved the new investor research interface to the unlisted /bob2 preview. The original /bob retains its simple map, area overview, renovation research and local portfolio.'] },
  { version: '1.105.3', date: '2026-12-10', title: 'Make Bob’s free research sign-in clear', items: ['Investor research sign-in and account creation now clearly state that no subscription or payment is required, while preserving the return to Bob’s workspace.'] },
  { version: '1.105.2', date: '2026-12-10', title: 'Keep current parcel inventory accurate', items: ['Retired parcels remain in property history after splits and merges, but no longer contribute to current inventory totals, map concentration or address matching.'] },
  { version: '1.105.1', date: '2026-12-10', title: 'Register Bob’s research access boundaries', items: ['Classified the public aggregate and private property research endpoints for the deployment route checks.'] },
  { version: '1.105', date:'2026-12-10',title:'Bob’s metro property intelligence foundation',items:['Added a dedicated property history database, resumable bulk imports, controlled source adapters and evidence-based acquisition screening across 14 counties.','Added public market coverage and inventory summaries, with free sign-in for source-permitted property timelines and separate flip/rental scenarios.','Unconnected feeds and incomplete history remain explicitly unavailable; existing renovation research and local portfolios are preserved.']},
  { version: '1.104.1', date: '2026-12-10', title: 'Scroll straight into Bob’s area and home research', items: ['Area context and renovation research now appear together below the map summary, without switching tabs.', 'My properties remains a separate, unnumbered workspace for saved investment numbers.'] },
  { version: '1.104', date: '2026-12-10', title: 'A simple investor workspace for Bob', items: ['Track rental and flip projects without an account, with device-local saving and backup export.', 'Explore public KC metro Census evidence and dated Kansas City renovation permits, with coverage gaps clearly labeled.'] },
  { version: '1.103', date: '2026-12-10', title: 'Share an investor study with your client', items: ['Client study pages bring together area evidence, property research and editable rental scenarios without a workspace login.', 'Public studies exclude private correspondence and contact details, and check listing display permissions before showing property cards.', 'A standalone rental calculator remains available while listing updates are pending.'] },
  { version: '1.102.2', date: '2026-12-10', title: 'Restart MLS Grid from a stopped service', items: ['Start MLS Grid now launches correctly when the sync service has been fully stopped.'] },
  { version: '1.102.1', date: '2026-12-10', title: 'Keep MLS controls connected after updates', items: ['MLS Grid controls keep reporting their current status after the Start control upgrade.'] },
  { version: '1.102', date: '2026-12-10', title: 'Start MLS Grid after access is restored', items: ['T-Agent Admin now has Start MLS Grid beside Stop, with confirmation that provider access has been restored.', 'The controlled sync runs successfully before schedules resume; a failed start locks access again.', 'Start shows its progress and waits for Spark confirmation. Legacy unthrottled listing jobs stay disabled.'] },
  { version: '1.101.1', date: '2026-12-10', title: 'Keep saved investor studies available', items: ['Saved area research and property analysis stay visible with dated availability notices during MLS outages.', 'Property research opens inside the study, and calculator drafts survive a tab reload.', 'Area evidence has selectable topics and sortable columns.'] },
  { version: '1.101', date: '2026-12-10', title: 'One-button MLS Grid emergency stop', items: ['T-Agent admins can lock MLS Grid access from Admin with one button.', 'See when the website lock is saved and when Spark confirms its jobs and timers are stopped.', 'The lock survives restarts and provider reinstatement; investor research uses the controlled local replica.'] },
  { version: '1.100.1', date: '2026-12-10', title: 'Keep investor research on the lead record', items: ['Lead records show the latest inquiry brief, email criteria and full investment study with area evidence, MLS candidates and the calculator.', 'Inquiries without a linked property display the contact name and working research navigation.'] },
  { version: '1.100.0', date: '2026-12-10', title: 'Turn investor replies into market research', items: ['Investor email criteria start a private Kansas City single-family rental study across price bands.', 'Compare Census housing evidence, county employment and historical prices beside current MLS candidates.', 'Test financing, operating costs and rent assumptions with visible data gaps and freshness checks.'] },
  { version: '1.99.2', date: '2026-12-09', title: 'Keep inbound investor briefs current', items: ['Broker referrals preserve linked phone numbers, buyer flags and original inquiry times.', 'Customer replies refresh private call prep with stated rental criteria, source messages and questions for qualification.', 'Identity conflicts stay visible, and incomplete buyer profiles wait for confirmed search criteria.'] },
  { version: '1.99.1', date: '2026-12-09', title: 'Repair timed scene planning', items: ['Spark and Modal planning now sends the single system instruction required by Qwen.', 'Structured scene cards enforce the selected local clip length and scene count.', 'Planner connection, response-limit and formatting failures are reported separately while preserving existing scenes.'] },
  { version: '1.99', date: '2026-12-09', title: 'LTX scene length, resolution and longer projects', items: ['Choose locally validated LTX resolution and clip-length presets, with native and upscaled 4K clearly distinguished.', 'Add scenes in batches, see the final running time, and export larger projects without loading the entire movie into memory.', 'Detailed prompt guidance explains the model token limit and prevents silent prompt truncation.'] },
  { version: '1.98', date: '2026-12-09', title: 'LTX-2.5 local video generation', items: ['Choose LTX-2.5 on Spark for text-to-video, image-to-video and Motion 2 scenes once the local worker is ready.', 'Create five-second portrait or landscape clips with optional generated audio and private saved outputs.'] },
  { version: '1.97', date: '2026-12-09', title: 'Choose Spark, Modal, or fal for scene rendering', items: ['Select a renderer with visible buttons before generating clips.', 'Spark runs five-second silent Wan clips locally with no cloud render fee; saved clips and approvals stay attached.'] },
  { version: '1.96.4', date: '2026-12-09', title: 'Build manual scenes without a target mismatch', items: ['Each manual scene line becomes one review clip; the target duration follows the resulting plan.', 'Planning errors appear and receive focus beside the button instead of at the bottom of the page.'] },
  { version: '1.96.3', date: '2026-12-09', title: 'Fill review clips directly from scene planning', items: ['Guided plans and director chat save timed scene cards directly to Review clips before render approval.', 'New plans preserve previously rendered projects, and manual text must become review cards before generation.'] },
  { version: '1.96.2', date: '2026-12-08', title: 'Show saved clips before scene settings', items: ['Saved Motion 2 and Cinema clips appear at the top, with library unlock beside the preview.', 'Opening Generate keeps the page at the top; unlocking the library loads players without a refresh.'] },
  { version: '1.96.1', date: '2026-12-08', title: 'Clarify video renderer status', items: ['Scene planning and background progress reflect the choice of Modal or fal.'] },
  { version: '1.96', date: '2026-12-08', title: 'Modal scene rendering and saved-video previews', items: ['Choose Modal Wan on H100 for new five-second silent scenes while retaining existing clips and approvals.', 'Video thumbnails render as images, saved-project links open the video workflow, and clip previews include retry and download controls.'] },
  { version: '1.95', date: '2026-12-08', title: 'Guided video scenes and compact playback', items: ['Draft timed scenes from a video idea, then review individual durations, audio and generation estimates.', 'Compact clip previews keep the main player stable; edits preserve earlier clips and reset dependent continuity.', 'Export reuse avoids repeating unchanged work. Starting-image animation is clearly distinguished from face replacement and upscaling.'] },
  { version: '1.94.1', date: '2026-12-08', title: 'Use the new starting image in Generate', items: ['Changing the starting image rebuilds the clip plan and clears old missing-image errors and continuity frames.', 'Segment-length changes now update the planned clips and their cost estimate; previous renders remain in the library.'] },
  { version: '1.94', date: '2026-12-08', title: 'Watch lead research in Spark Live', items: ['An owner-only live view brings Spark health, property research and inquiry verification into T-Agent.', 'Follow recorded checks, open the evidence, and see stale or interrupted work without mistaking a finished check for a verified lead.'] },
  {version: '1.93.2', date: '2026-12-08', title: 'Restore Unclaimed Funds with Studio tabs', items: ['Unclaimed Funds keeps your T-Agent account when a Jelly Studio tab is selected.', 'Failed or expired dashboard requests now show recovery links and retry controls instead of crashing.', 'SMS sequences retain the T-Agent account with a selected Studio tab, and the RPR CSV import page opens correctly.']},
  {version: '1.93.1', date: '2026-12-08', title: 'T-Agent navigation and saved tasks', items: [
    'Start in Today, follow linked workflow guidance, and return from HQ inquiries to your follow-ups.',
    'Business tools preserve their destination through sign-in; plan choices stay selected through signup.',
    'Pipeline loads saved tasks with a dedicated mobile task view and the same calendar boundaries as Today.'
  ]},
  { version: '1.93',date:'2026-12-07',title:'Seller inquiries, research and reviewed follow-up',items:['T-Agent brings inquiry briefs, identity review, campaign messages and eligible audiences together.','Seller email follow-ups have approval versions, daily limits, reply stops and delivery review. Live delivery remains gated by owner activation.']},
  { version: '1.92', date: '2026-12-08', title: 'Furnace supply and return on Heat', items: ['The private Heat page shows upstairs supply and return temperatures, the rise between them, and the shaded deck probe as the outdoor temperature.', 'A 24-hour chart marks heating cycles. Snapshots from before these probes still load.'] },
  { version: '1.91.1', date: '2026-12-07', title: 'Invoice draft recipients and flat-rate notes', items: ['Saved email drafts include the billing contact’s CC recipients.', 'Flat-rate delivery drafts describe the per-stop charges shown on the invoice.'] },
  { version: '1.91', date: '2026-12-04', title: 'Requested client property analyses', items: ['Prepare private property dossiers with sourced inputs, value and loan scenarios, uncertainty and next verification steps.', 'Save analysis versions, review appointment invitations and record outcomes; edits clear prior draft approval.'] },
  { version: '1.90', date: '2026-12-03', title: 'Hourly housing coordination', items: ['HQ shows hourly inquiry review, current listing research, deduplicated T-Agent tasks and connection issues.', 'An owner checklist identifies the real conversations, buyer preferences and source access still needed.'] },
  { version: '1.89.1', date: '2026-12-03', title: 'Read prose foreclosure notices', items: ['The private pipeline reads sale dates, times, original deed references and trustee details across newspaper line breaks.', 'Conflicting dates remain unresolved for owner review; every outreach approval and contact block stays in place.'] },
  { version: '1.89', date: '2026-12-03', title: 'KC inquiries and follow-up controls', items: ['Housing inquiries can include shared search preferences and optional confirmed email updates.', 'The private acquisition workspace records conversations and appointments by campaign, with pause and unsubscribe controls. Email delivery requires deployment configuration.'] },
  { version: '1.88.1', date: '2026-12-03', title: 'Clearer housing maps on phones', items: ['Nearby homes group together when zoomed out, keeping streets readable; zoom in or use the address list to explore individual listings.'] },
  { version: '1.88', date: '2026-12-03', title: 'Explore homes on a street map', items: ['Buyer and seller area views include interactive streets, neighborhood context and available listing price pins.', 'The mortgage percentage and its change are visible for every city, with independent hourly source checks.', 'Seller pages explain listing fees starting at 1% with no extra or hidden listing fees; seasonal accents and a compact mobile city picker make the first visit easier.'] },
  { version: '1.87', date: '2026-12-03', title: 'Local housing views and seller tools', items: ['Choose from 26 KC-area cities, remember your area and see a clearly labeled approximate city suggestion on arrival.', 'Published city trends and a regional map support buyers and sellers, with a new proceeds worksheet and property-specific pricing-review request.'] },
  { version: '1.86.1', date: '2026-12-03', title: 'Find housing tools in HQ', items: ['A Housing tab brings private research, buyer comparisons and client setup together in HQ.', 'HQ Docs now includes a shareable office-agent guide and printable PDF explaining the housing tools and their current limits.'] },
  { version: '1.86', date: '2026-12-03', title: 'Invite clients to connect their own AI', items: ['Share one setup link with app-specific connection steps and ready-to-copy invitations.', 'New housing customers can sign in by email without creating a password; verified customers can approve their own read-only connection.'] },
  { version: '1.85.1', date: '2026-12-03', title: 'Clearer local market comparisons', items: ['Compare dated Independence ZIP asking prices, days on market and active listings without reading a video transcript.', 'Housing video publishing is paused for review; silent county videos are blocked and narrated briefings require approval of the finished artifact.'] },
  { version: '1.85', date: '2026-12-03', title: 'Homes that fit your life', items: ['A consistent housing experience with light and dark modes, clearer assistant setup and direct access to Jared.', 'Compare home costs and chosen destinations, and save a shared client workspace.', 'Private property evidence, source freshness and qualified inquiry review help turn research into useful conversations.'] },
  { version: '1.84.2', date: '2026-12-03', title: 'Property assistant connection repair', items: ['Fixes an access-denied error when approving a property assistant connection in the browser.'] },
  { version: '1.84.1', date: '2026-12-02', title: 'More assistant connections and clearer sign-in help', items: ['Compatible assistants can register property connections regardless of provider, with exact callback matching and read-only consent.', 'An unapproved or expired Tolley sign-in now shows recovery instructions.'] },
  { version: '1.84', date: '2026-12-02', title: 'Scheduled property pipeline preparation', items: ['The private workspace collects published sale listings, prepares review drafts, updates its sheet and keeps an owner briefing.', 'Contact CSV and registry imports include previews, coverage checks and resumable uploads. Contract documents can propose explicit dates for review.', 'Outreach still requires exact approval; the call connector remains disabled until configured.'] },
  { version: '1.83', date: '2026-12-02', title: 'Connect assistants to current property facts', items: ['Adds approved-account OAuth sign-in for read-only property tools, source notices and brokerage copyright contact.'] },
  { version: '1.82', date: '2026-12-02', title: 'Property facts and assistant connections', items: ['Property search and individual home pages show permitted listing facts, brokerage attribution and source dates when the feed is enabled.', 'Read-only assistant search and lookup have separate access controls; private research and customer records stay separate.'] },
  { version: '1.81', date: '2026-12-02', title: 'Review property opportunities through closing', items: ['The private owner workspace connects published notices and seller leads to contact verification, reviewed messages, contracts, deadlines and collected revenue.', 'Message edits clear approval, and protected owner outreach requires current contact evidence before delivery.', 'Agent proposals remain drafts for owner review.'] },
  { version: '1.80.2', date: '2026-11-30', title: 'Housing brokerage information', items: ['The housing homepage clearly identifies United Real Estate Kansas City, broker Marta Grace, and agent Jared Tolley.', 'The property-search preview explains that IDX approval is pending while home inquiries remain available.'] },
  { version: '1.80.1', date: '2026-11-30', title: 'Video review survives reopening', items: ['Saved clip approvals and rejections stay intact when completed video jobs refresh.'] },
  { version: '1.80', date: '2026-11-30', title: 'Long videos render in the background', items: ['Plan connected clips, approve an estimated generation budget, and let the background worker continue after closing the page.', 'Pause and resume a video, review individual clips, and export a downloadable MP4 after approval.', 'Video storage accepts larger MP4 exports and preserves existing clips. Modal credits and fal generation costs are shown separately.'] },
  { version: '1.79', date: '2026-11-30', title: 'Generate clips chain and keep their sound', items: ['Cinema, Motion, and Motion 2 hand each clip’s last frame to the next clip.', 'Stitch keeps audio, including a silent track when a clip has none, and Motion crossfades follow the real clip lengths.', 'Cinema can load a private identity reference pack. The pictures stay off the public site until the server is pointed at them.'] },
  { version: '1.78', date: '2026-11-30', title: 'Evidence-first property research', items: ['The owner research desk separates seller and investor briefings, source gaps, contact candidates and financial assumptions.', 'County selection and full-address matching improve research targeting while preserving existing records.', 'Source health distinguishes saved evidence from successful link-only research steps. Outreach stays in review-only drafts.'] },
  { version: '1.77.1', date: '2026-11-30', title: 'Portal Hoppers gets serious', items: ['Super Hopper now has three hearts, narrow platforms, more guards and faster hazards across all ten worlds.', 'Dodge armored guards before striking and jump multiple boss rings to earn a short attack opening.', 'Falls cost health, defeats reset local threats, and the selected difficulty now applies when continuing a saved adventure.'] },
  { version: '1.77', date: '2026-11-29', title: 'A cozier Heat dashboard', items: ['The private Heat page has rounded type, softer cards and a simpler chart-led overview.', 'Monthly Spire guesses stay saved for comparison with uploaded bills; confirmed charges help refine future estimates.'] },
  { version: '1.76', date: '2026-11-28', title: 'Marketplace inbox in HQ', items: ['Review Marketplace conversation history, pause item replies, and send personal responses from the owner inbox.', 'Keep private notes, customer links and follow-up dates beside each conversation; connector health and queued actions stay visible.'] },
  { version: '1.75', date: '2026-11-27', title: 'Practical software for businesses worldwide', items: ['Explore custom business software and workflow automation with Jared, remotely worldwide.', 'See example workflows for job paperwork, inventory, and orders, then send a project inquiry with your tools, country, and time zone.', 'The new business offering is included in Tolley’s service directory and public search and AI discovery information.'] },
  { version: '1.74', date: '2026-11-27', title: 'Heat cost and comfort accounting', items: ['The private Heat dashboard separates furnace and fireplace readings, shows estimated costs by furnace, and identifies missing costs.', 'Morning reviews compare actual room comfort with the target and the first warm-up forecast; fixed basement boosts are no longer presented as proven savings.'] },
  { version: '1.73', date: '2026-11-26', title: 'Furnace power and blower runtime', items: ['The private Heat dashboard shows furnace watts, inferred blower runtime, and electricity measured since sensor installation.', 'Power history stays available while thermostat automation is paused, with missing readings and provisional calibration clearly labeled.'] },
  { version: '1.72', date: '2026-11-23', title: 'Home heat planner in shadow', items: ['The private Heat dashboard shows proposed warm-up plans, decision history, learning and controller health.', 'Comfort requests are acknowledged by Spark; shadow mode changes proposals without operating thermostats.'] },
  { version: '1.71.1', date: '2026-11-22', title: 'Network consulting for home and business', items: ['Tolley Net offers network planning, Wi-Fi and gaming setup, and small-business infrastructure consulting in the Kansas City metro.', 'Explore assessment deliverables and request a free phone consult with your project needs, timing, and a phone number or email.'] },
  { version: '1.71', date: '2026-11-20', title: 'Home and gaming network setup', items: ['Tolley Net is in-person network setup in Independence and the Kansas City metro, with a free consult and a custom quote.', 'Tell Jared what is wrong with the Wi-Fi, whether you game, and when to talk. The request is saved the same way as a cleanout quote, and he gets the alert.'] },
  { version: '1.70.3', date: '2026-11-22', title: 'Public pages and AI discovery checks', items: ['Fixed phone and tablet layouts for washer/dryer updates, market navigation, legal pages and agent guides.', 'Corrected public canonical URLs, retired links, washer/dryer structured prices and ended estate-sale labels.', 'Public knowledge lookups read current service facts automatically, and daily checks cover sitemap pages, search crawlers and structured data.'] },
  { version: '1.70.2', date: '2026-11-16', title: 'Consistent font delivery', items: ['Font downloads are recognized by their file format, keeping publication reliable when the font provider changes its URLs.'] },
  { version: '1.70.1', date: '2026-11-16', title: 'Reliable typography for the new company site', items: ['The Nunito typeface is bundled with the site so a third-party font download cannot block publication.'] },
  { version: '1.70', date: '2026-11-16', title: 'Meet the technology behind Tolley.io', items: ['A new homepage introduces our AI software, consumer electronics, custom computers, and founder story.', 'Explore Jared’s hardware background, creator channels, and work with technology-rich homes on the new About page.', 'Company contact information appears across the site, with consistent public facts for search and AI discovery.'] },
  { version: '1.69', date: '2026-11-11', title: 'Local part-time work, paid daily', items: ['The new job page explains the $28/hour helper role, neighborhood requirement, provided equipment, and starting hours.', 'Apply with five short answers, then send the prefilled text straight to Jared.'] },
  { version: '1.68', date: '2026-11-11', title: 'A custom PC, built around you', items: ['Tolley PC offers custom computers, workstations, and assembly using your own parts.', 'Tell Jared about your goals, parts, budget, and preferred timing to request a personal quote.'] },
  { version: '1.67', date: '2026-11-09', title: 'One call for repairs and property help', items: ['Tolley Repair brings small repairs, furniture removal, cleanouts, estate sales, and home-sale options together.', 'Send one request to Jared for help with the whole property.'] },
  { version: '1.66.1', date: '2026-11-07', title: 'Easier cleanout quotes and reliable owner alerts', items: ['The cleanout quote form is near the top of the page, with a direct shortcut beside the call and text options.', 'Quote confirmations require a saved inquiry receipt, and owner alerts retry when delivery fails.'] },
  { version: '1.66', date: '2026-11-03', title: 'Wash & Dry activity across the city', items: ['Explore rental installations and subscription starts on a public calendar and city map, with a maintenance overview.', 'First names and broad city summaries keep customer locations and financial details private.', 'Shared activity links include a custom illustrated preview.'] },
  { version: '1.65.1', date: '2026-11-03', title: 'Open and share delivery history', items: ['The delivery calendar and territory map open without an account.', 'Shared Route links include a picture and description for messaging previews. Record corrections remain restricted to the owner.'] },
  { version: '1.65', date: '2026-11-03', title: 'Delivery history at a glance', items: ['A private delivery dashboard compares order counts and recorded pounds on a yearly calendar.', 'Explore delivery activity by area, destination and weekday, with source references and saved corrections.'] },
  { version: '1.64.2', date: '2026-10-29', title: 'Measure and discover cleanout inquiries', items: ['Cleanout quote requests can now be attributed to ChatGPT ads after the inquiry is saved, without sending contact details or job notes.', 'Ad measurement respects browser privacy signals and cannot interrupt a quote request.', 'Public agent documentation now describes the free cleanout quote form and its saved-inquiry receipt.'] },
  { version: '1.64.1', date: '2026-10-28', title: 'Reliable private video uploads', items: ['Owner video uploads reconnect to the restored upload service with authenticated, resumable transfers.', 'Failed uploads no longer appear as completed.'] },
  { version: '1.64', date: '2026-10-23', title: 'Explore your home equity payment', items: ['The free calculator now has a HELOC tab with equity limits, draw and repayment periods, interest-only or principal payments, rate scenarios and fixed-rate portions.', 'Compare fees, extra payments, balloon payoffs and total costs, then share your HELOC estimate from your phone.'] },
  { version: '1.63', date: '2026-10-23', title: 'A clearer home payment', items: ['The free Agent mortgage calculator compares conventional, FHA, VA and USDA purchase loans with live price sliders, down-payment presets and a complete monthly breakdown.', 'Explore closing costs and full-term costs, switch between light and dark, and share your estimate from your phone.'] },
  { version: '1.62.1', date: '2026-10-21', title: 'Cleanouts on Facebook', items: ['The Cleanouts page links to the official Tolley Clean Outs Facebook page, with the same profile included in public business information for search.'] },
  { version: '1.62', date: '2026-10-18', title: 'Agent services and company operations', items: ['Discover public capabilities, authorize scoped agent access and submit quoted tasks with durable receipts.', 'Company operations adds isolated knowledge, research budgets, verified guides and owner controls.'] },
  { version: '1.61.2', date: '2026-10-16', title: 'Readable AI totals on phones', items: ['The HQ AI summary wraps within narrow screens while keeping the ledger accessible.'] },
  { version: '1.61.1', date: '2026-10-16', title: 'AI referral profit in HQ', items: ['HQ separates collected referral revenue, job costs and profit, and applies profit against AI investment.', 'Future bookings stay separate from earned income; private job details remain behind owner login.'] },
  { version: '1.61', date: '2026-10-13', title: 'Customer history and home-seller discovery', items: ['HQ connects saved inquiries, selected phone conversations, private photos and website referral evidence in customer history.', 'Home sellers can request a consultation with Jared and explore separately quoted property cleanout and estate-sale help.'] },
  { version: '1.60.1', date: '2026-10-08', title: 'Reliable image artwork', items: ['Original content images use bundled font outlines so the lettering stays readable on the production server.'] },
  { version: '1.60', date: '2026-10-08', title: 'Original content and real income reporting', items: ['Treasure Haul can publish original text and image tips on a measured schedule, sharing daily feed slots with shows and clips.', 'Meta earnings, audience measurements and cash receipts are tracked separately, with missing access and uncertain publishes visible in Growth HQ.'] },
  { version: '1.59', date: '2026-10-07', title: 'Shop Video Batch in Growth HQ', items: ['Create eight-second product videos with fal.ai or Modal, review each output and finish the product-linked post in TikTok.', 'Account verification, posting allowances and separate pending, settled and reversed commissions keep the affiliate workflow measurable.'] },
  { version: '1.58', date: '2026-10-05', title: 'Mac mini control hub setup', items: ['HQ links directly to Show Assistant and a private Mac mini setup guide.', 'The setup download adds Safari shortcuts, Spark Terminal access and shared-file instructions; remote access still needs to be enabled and verified on the mini.'] },
  { version: '1.57', date: '2026-09-30', title: 'Simpler house controls and guided Facebook setup', items: ['House status and Arm house come first, with camera selection, YouTube and Now selling kept in view.', 'Facebook shows one step at a time, ending with a picture-and-sound check and a one-second hold to go live.', 'Help and optional tools open on hover or tap; the chat panel is replaced by the existing Show Assistant link.'] },
  { version: '1.56.4', date: '2026-09-30', title: 'Portal Hoppers preview: the blocky rebuild begins', items: ['A preview of the rebuilt Portal Hoppers is playable at /game/next: a blocky first world with three key rooms, levers, crumbling floors, a sealed vault and a mouse-aimed reticle.', 'Cubo can be stood on and lifts you four blocks; glide runs on a stamina budget and the sky has a ceiling, so flying cannot skip a level.', 'The live game at /game is unchanged; the unused Whisperwood prototype was removed.'] },
  { version: '1.56.3', date: '2026-09-30', title: 'The next-show checklist is in HQ Docs', items: ['The streaming guide now starts with the single Show Assistant workflow, safe answer previews and the first live-question check.', 'Daily inventory guidance explains minute updates from Tolley and the remaining Facebook-only draft import gap.'] },
  { version: '1.56.2', date: '2026-09-29', title: 'One Show Assistant for greetings and inventory', items: ['A single Show Assistant combines welcomes, thank-yous and inventory answers, with existing settings and history carried forward.', 'Previous assistant links open the same controls; no version selection is needed.'] },
  { version: '1.56.1', date: '2026-09-29', title: 'Keep product follow-up questions flowing', items: ['Inventory V2 can answer a viewer’s follow-up after the normal one-minute gap while keeping repeated greetings restrained.'] },
  { version: '1.56', date: '2026-09-29', title: 'A separate inventory-aware show assistant', items: ['Keep Classic greetings or choose Inventory V2 from separate stream buttons.', 'Preview answers from saved products and drafts without posting, and confirm a lineup for each show.', 'Inventory answers use recorded facts with freshness checks, shared cooldowns and restrained reply limits.'] },
  { version: '1.55', date: '2026-09-29', title: 'Facebook live previews and combined chat', items: ['Prepare the Treasure Hauls Facebook preview, send the house feed, then publish when ready in Facebook Live Producer.', 'Facebook live comments join YouTube and TikTok chat, with timestamps and connection status.', 'Stream controls start with destinations off; the nightly Whatnot workflow remains visible.'] },
  { version: '1.54.4', date: '2026-09-29', title: 'Clearer nightly streaming setup', items: ['The stream controls now show the Windows Whatnot startup steps without opening a hidden section.', 'HQ Docs includes a private streaming guide with camera, audio and delay checks, plus the planned Facebook live-chat connection.'] },
  { version: '1.54.3', date: '2026-09-29', title: 'A visual Growth tab inside HQ', items: ['Growth now lives in the HQ tabs with big totals, color-coded status cards and daily charts.', 'Seven days of real activity load first, with post links and details one tap away.'] },
  {
    version: '1.54.2',
    date: '2026-09-29',
    title: 'Daily growth reporting and the Tolley build journal',
    items: ['HQ now brings show promotion, worker outcomes, tracked clicks, and daily stories together.', 'Treasure Hauls adds private seller inquiries and resale planning tools.', 'Confirmed shows can announce across connected accounts, with half-hour reminders on show accounts.'],
  },
  {
    version: '1.54.1',
    date: '2026-09-28',
    title: 'Show only verified schedule details',
    items: ['Imported Whatnot schedules show the confirmed start without presenting an estimated runtime as a platform-supplied duration.'],
  },
  {
    version: '1.54.0',
    date: '2026-09-28',
    title: 'Sync Treasure Hauls shows directly from Whatnot',
    items: ['Scheduled Whatnot shows refresh automatically, with Central times and queued feed previews.', 'Schedule changes update unsent reminders; expired verification pauses automatic promotion.'],
  },
  {
    version: '1.53.1',
    date: '2026-09-27',
    title: 'Make affiliate impressions measurable on the show hub',
    items: ['The disclosed profile link is visible to the optional publisher tag, while show links retain their schedule checks.'],
  },
  {
    version: '1.53.0',
    date: '2026-09-27',
    title: 'Connect Treasure Hauls to Whatnot affiliate reporting',
    items: ['The show hub supports disclosed Impact affiliate links and optional publisher measurement.', 'Growth reports Impact commissions separately from show sales and buyer referral clicks.'],
  },
  {
    version: '1.52.4',
    date: '2026-09-27',
    title: 'Allow time for complete show-result imports',
    items: ['Larger sale-result imports keep their all-or-nothing save behavior with a longer transaction window.'],
  },
  {
    version: '1.52.3',
    date: '2026-09-27',
    title: 'Prepare Instagram campaign artwork',
    items: ['Instagram feed campaigns use a dedicated JPEG graphic with the show time and brand.'],
  },
  {
    version: '1.52.2',
    date: '2026-09-27',
    title: 'Match posting health to the active show campaign',
    items: ['Posting health now respects replaced jobs, connected accounts, and nights with no scheduled campaign.', 'Daily posting limits follow Central calendar days and preserve the evening show-preview slot.'],
  },
  {
    version: '1.52.1',
    date: '2026-09-27',
    title: 'Keep Treasure Hauls channel connections isolated',
    items: ['Dedicated show credentials no longer affect the default account used for other businesses.'],
  },
  {
    version: '1.52.0',
    date: '2026-09-27',
    title: 'Treasure Hauls: the 8:31 show',
    items: [
      'Find the next confirmed show, real past deals, and the Treasure Hauls invitation on the refreshed live page.',
      'Prepare daily show campaigns with Central-time scheduling, cancellation controls, and editable social posts.',
      'Track show clicks, referral clicks, verified sale results, and the first-month promotion budget separately.',
    ],
  },
  {
    version: '1.51.1',
    date: '2026-09-26',
    title: 'Inspect stock manifests before buying',
    items: ['Saved supplier manifests open as readable item tables directly from sourcing cards.'],
  },
  {
    version: '1.51.0',
    date: '2026-09-26',
    title: 'Stock for the next show',
    items: ['Private stock sourcing connects supplier alerts, landed costs, received inventory, show lineups, and actual sale profit.'],
  },
  {
    version: '1.50.6',
    date: '2026-09-25',
    title: 'Honest Bing check counts',
    items: ['The monthly Bing visibility check reports queries it had to skip for budget instead of counting them as recorded.'],
  },
  {
    version: '1.50.5',
    date: '2026-09-25',
    title: 'Bing check records every query',
    items: ['The monthly Bing visibility check finishes all its queries before reporting, so none are dropped.'],
  },
  {
    version: '1.50.4',
    date: '2026-09-25',
    title: 'Complete Bing checks',
    items: ['The monthly Bing visibility check runs its queries concurrently so every query is recorded.'],
  },
  {
    version: '1.50.3',
    date: '2026-09-25',
    title: 'Findable by AI assistants',
    items: [
      'Service pages answer with their real FAQs (cleanouts, estate sales, washer & dryer, real estate, Jelly Studio, Listing Studio) and publish them as FAQ structured data.',
      'Treasure Hauls Live joins the public directory and AI guide, with a details section and consignment contact.',
      'Cleanouts, estate sales, real estate, and washer & dryer titles and descriptions state the service, the metro, and the phone number.',
      'Common guessed URLs (/cleanout, /estate-sales, /whatnot, …) land on the real page instead of a 404.',
      'Bing: IndexNow submissions and Webmaster verification, plus a monthly Bing top-10 check and an AI-assistant referral tile in HQ Site Visits.',
    ],
  },
  {
    version: '1.50.2',
    date: '2026-09-25',
    title: 'Current rental descriptions',
    items: ['The rental directory summary now reflects the currently offered equipment.'],
  },
  {
    version: '1.50.1',
    date: '2026-09-25',
    title: 'Reliable studio typography',
    items: ['Studio and portal headings use a bundled font so releases no longer depend on a remote font response.'],
  },
  {
    version: '1.50.0',
    date: '2026-09-25',
    title: 'Clearer service information and referral tracking',
    items: [
      'Explore services, rentals, real estate help, and creative tools in one public directory.',
      'Find consistent contact details and rental prices across service pages.',
      'Tell us how you found us when requesting a quote or a studio invitation.',
    ],
  },
  {
    version: '1.49.2',
    date: '2026-09-24',
    title: 'Cleanout quotes are open again',
    items: ['The Kansas City cleanouts page is back, including the free quote form.'],
  },
  {
    version: '1.49.1',
    date: '2026-09-21',
    title: 'Keep uncertain live status visible',
    items: ['Incomplete YouTube status data stays unknown, so missing fields cannot finish automatic tracking.'],
  },
  {
    version: '1.49.0',
    date: '2026-09-21',
    title: 'Automatic stream data tracking',
    items: [
      'Verified YouTube and TikTok live shows start tracking automatically, even with Stream Coach closed.',
      'Save timestamped audience measurements, observed peaks and chat history with each show.',
      'Track public Whatnot follower and lifetime sold counts separately from your manual show sales.',
    ],
  },
  {
    version: '1.48.0',
    date: '2026-09-21',
    title: 'A private coach for your live shows',
    items: [
      'Stream Coach saves connected chat, flags buyer questions and keeps manually entered show sales together.',
      'Review saved show recaps and ask a private AI coach for suggestions grounded in your show records.',
      'Tracking works while the page is closed and never starts or stops your broadcast.',
    ],
  },
  {
    version: '1.47.0',
    date: '2026-09-20',
    title: 'The original Portal Hoppers adventure comes to life in 3D',
    items: [
      'Return to the original ten worlds, rescue fifteen friends from Captain Clank, earn their powers, and hop through portals with Cubo.',
      'Zip, Ember, and Moxie now have rounded, animated 3D character models in colorful worlds, with the original music and sound effects.',
      'Super Hopper adds quicker hazards and tighter timing. Play with a keyboard, controller, or touch controls, with separate music and effects volumes.',
    ],
  },
  {
    version: '1.46.3',
    date: '2026-09-20',
    title: 'HQ document links fit phone screens',
    items: ['The HQ Docs and Ideas dropdowns stay within the screen on mobile, including the new Whatnot report link.'],
  },
  {
    version: '1.46.2',
    date: '2026-09-20',
    title: 'Whatnot market study in HQ Docs',
    items: ['HQ Docs now includes an illustrated Whatnot report with seller observations, sourcing examples, margin charts and a starter-budget test.'],
  },
  {
    version: '1.46.1',
    date: '2026-09-20',
    title: 'Whisperwood physics loads under the live security policy',
    items: ['The 3D adventure can load its physics engine while the rest of the site keeps its existing security policy.'],
  },
  {
    version: '1.46.0',
    date: '2026-09-20',
    title: 'Portal Hoppers explores Whisperwood in 3D',
    items: [
      'Explore an original woodland adventure with Ember, Zip, Moxie, and Cubo, using a keyboard and mouse or controller.',
      'Awaken three beacons, solve five temple rooms, and challenge the Heartwood Guardian with your sword, shield, and boomerang.',
      'Choose Adventure or Challenge, save your discoveries in this browser, and return to the original co-op game through Classic.',
    ],
  },
  {
    version: '1.45.0',
    date: '2026-09-20',
    title: 'Try the Tolley Post interactive demo',
    items: [
      'Try sample photos, edit product drafts and watch simulated delivery to five marketplaces without signing in.',
      'A guided tour walks through the workflow; sample data stays in your browser and nothing is posted or charged.',
    ],
  },
  {
    version: '1.44.0',
    date: '2026-09-20',
    title: 'Meet Tolley Post',
    items: [
      'A new Post introduction previews a separate photo-to-marketplace-draft workspace for sellers.',
      'Public signup and subscriptions remain closed while marketplace connections are validated.',
    ],
  },
  {
    version: '1.43.0',
    date: '2026-09-20',
    title: 'Treasure Hauls live hub and show management',
    items: [
      'A public Treasure Hauls page brings together the next show, highlights and the drop list.',
      'Private show management tracks schedules, costs, promotion results and automatic clip publishing.',
      'Stream controls distinguish arming from broadcasting, surface failed camera cuts and show recording health.',
    ],
  },
  {
    version: '1.42.5',
    date: '2026-09-17',
    title: 'Fewer authenticator prompts',
    items: [
      'Authenticator verification now lasts 30 days in each signed-in browser.',
      'When verification expires, enter a new code without having to sign out and back in first.',
      'Signing out, clearing cookies or resetting your password still requires verification again.',
    ],
  },
  {
    version: '1.42.4',
    date: '2026-09-14',
    title: 'Full-resolution listing photo uploads',
    items: [
      'Upload JPG, PNG and WebP photos up to 100 MB, with visible progress and automatic retries for interrupted parts.',
      'Your full-resolution original stays intact. A separate copy is prepared for the AI so large photos do not exceed its input limit.',
    ],
  },
  {
    version: '1.42.3',
    date: '2026-09-14',
    title: 'Choose your Beauty Shot length and price',
    items: [
      'Beauty Shots now cost $1 per second: the default five-second video is $5.',
      'Choose 4–30 seconds with a slider and see the total update immediately, including a separate vertical version when selected.',
      'Your saved length carries through confirmation, billing and rendering; the end card adds no extra charge.',
      'Open a completed Beauty Shot and choose Change video length to reuse its photo and details for a new version.',
    ],
  },
  {
    version: '1.42.2',
    date: '2026-09-14',
    title: 'Reliable Listing Studio delivery',
    items: [
      'Fixed a file upload failure that left generated photos missing at approval.',
      'Beauty Shots film the original room directly, with clearer camera-motion descriptions.',
      'Missing previews cannot be approved or trigger a paid retry; missing render files enter the failure and refund flow.',
      'Beauty Shot proof pages show the original photo and finished video.',
    ],
  },
  {
    version: '1.42.1',
    date: '2026-09-14',
    title: 'Listing Studio starts online',
    items: [
      'Listing Studio emails signup links automatically, including for visitors arriving directly or from search.',
      'Available photo and video options lead straight to signup; the unfinished tour bundle is no longer advertised for sale.',
      'Help in the listing studio connects you to instructions and support tickets.',
    ],
  },
  {
    version: '1.42',
    date: '2026-09-14',
    title: 'A simpler Tolley directory and Launchpad',
    items: [
      'Replaced the T-Agent background video with an interactive property research illustration.',
      'Find current services faster with a refreshed Start page and clearer business support on the Launchpad.',
      'Retired Kerplunk, picnic tables, tables and chairs, moving supplies, and Home Essentials Box.',
      'Paused pool supply background work for the off-season and removed seasonal offers from promotion.',
    ],
  },
  {
    version: '1.41.4',
    date: '2026-09-14',
    title: 'Retired unused sites',
    items: [
      'Removed Moupins, Junkin Jays, Last-Mile Delivery, Drive, Cleanouts, and E & T from the site directory and navigation.',
      'Retired pages now show that they are no longer available.',
    ],
  },
  {
    version: '1.41.3',
    date: '2026-09-14',
    title: 'T-Agent owner sign-in routing',
    items: [
      'Owners go from pricing to their included T-Agent workspace without checkout.',
      'Pricing sign-in opens T-Agent and resumes authenticator verification when needed.',
      'Switching Jelly Studio tabs no longer changes your T-Agent account or subscription.',
    ],
  },
  {
    version: '1.41.2',
    date: '2026-09-12',
    title: 'Clearer discovery for AI tools',
    items: [
      'AI tools can find public guides and API documentation directly from Tolley pages.',
      'Crawler guidance consistently permits AI search, citation, and training on allowed public content.',
    ],
  },
  {
    version: '1.41.1',
    date: '2026-09-12',
    title: 'Private Fixes workspace doorway',
    items: [
      'Owners can open their private repair triage workspace from Fixes after connecting their approved devices.',
    ],
  },
  {
    version: '1.41',
    date: '2026-09-12',
    title: 'Live private MLS research for Today',
    items: [
      'Owner desks can collect verified Independence and Kansas City properties from their signed-in Remine account before the weekday drop.',
      'Review private MLS facts, scoring reasons and capture times; stale or relisted matches are excluded.',
      'Eligible captures feed up to five personal drafts at 8am Chicago time. Sending stays manual.',
    ],
  },
  {
    version: '1.40.1',
    date: '2026-09-12',
    title: 'Business funding guide in HQ Docs',
    items: [
      'HQ Docs now includes a sourced guide to grants, Missouri and federal loans, and local business support for Your KC Homes.',
    ],
  },
  {
    version: '1.40',
    date: '2026-09-12',
    title: 'Weekday seller drafts in Today',
    items: [
      'Owner desks can receive up to five scored Independence and Kansas City targets each weekday at 8am Chicago time.',
      'Review the dossier, edit and copy a personal draft, then log your manual outreach and next follow-up.',
      'Shortfalls are visible; drafts are never sent automatically.',
    ],
  },
  {
    version: '1.39.2',
    date: '2026-09-10',
    title: 'Shared Tolley theme and Shop tools inside T-Agent',
    items: [
      'Shop dashboard sections now route into T-Agent owner tools with the same sign-in rules.',
      'Tolley public pages share forest, cream, and sage styling; product apps keep their own look.',
    ],
  },
  {
    version: '1.39.1',
    date: '2026-09-10',
    title: 'T-Agent daily desk typechecks for production',
    items: [
      'The command palette now types the owner flag, so production typecheck can finish and Today can deploy.',
    ],
  },
  {
    version: '1.39.0', date: '2026-09-09', title: 'T-Agent brings follow-ups and business tools together',
    items: ['Today brings your due follow-ups, contact details, and next steps into one place.', 'Save a person and a promise together; log an attempt, conversation, or appointment and schedule the next follow-up.', 'Owner accounts can bring new website inquiries into their private workspace without a subscription purchase.', 'Owner tools bring seller signals, marketing visibility, inventory, affiliates, and revenue operations into T-Agent.', 'Approved probate and distress opportunities can be saved with a private Today follow-up.', 'A first-week guide links directly to your daily workflow; owners can read and download their original personal-use plan.'],
  },
  {
    version: '1.38.2', date: '2026-09-09', title: 'Clearer service routes and fewer empty pages',
    items: ['All Services includes contact routing and email updates; hauling and cleanouts share one destination.', 'Empty shop videos and neighborhood indexes lead to useful pages until content is published.', 'Owner tools stay accessible from HQ, and returning video customers keep their original workspaces and credits.', 'GPU and Game remain available.'],
  },
  {
    version: '1.38.1', date: '2026-09-09', title: 'Safer accounts and more reliable reporting',
    items: ['Owner dashboards require account sign-in and an authenticator, with recovery codes.', 'Each T-Agent customer keeps separate lead notes and pipeline changes.', 'Page visits are recorded once, and the public studio page loads less editor code.', 'Updated security dependencies and browser protections.'],
  },
  {
    version: '1.38.0', date: '2026-09-08', title: 'A new Tolley home, with T-Agent at /agent',
    items: ['The Tolley homepage introduces T-Agent, Jelly Studio, and Kansas City services.', 'T-Agent keeps its full homepage at /agent, with connected navigation, pricing, signup, and discovery links.', 'Jelly Studio signup is clearly open. T-Agent annual pricing is shown only when configured, using actual checkout amounts.'],
  },
  {
    version: '1.37.9', date: '2026-09-08', title: 'Posts reporting with clear coverage and dates',
    items: ['Posts separates current activity, stored video counts, reported publications, and estimated costs.', 'Stale channels and missing dates are disclosed; repeated submissions do not create duplicate reports.', 'Video refreshes include older tracked uploads, and rankings preserve prior observations when collection fails.'],
  },
  {
    version: '1.37.8', date: '2026-09-08', title: 'Clearer rental and pool offers',
    items: ['The optional washer/dryer signup form sits above the footer without covering the rental page.', 'Removed unverified competitor-price claims from the pool page and search descriptions.'],
  },
  {
    version: '1.37.7', date: '2026-09-08', title: 'Reduce release build memory overhead',
    items: ['Release builds keep their memory limit consistent and avoid a large temporary cache.'],
  },
  {
    version: '1.37.6',
    date: '2026-09-08',
    title: 'Release builds skip the Sentry webpack plugin on Standard',
    items: [
      'Production compile no longer wraps Next in the Sentry webpack plugin on the Standard 8 GB box. Error reporting at runtime stays. Maps can still be built on a bigger machine.',
    ],
  },
  {
    version: '1.37.5',
    date: '2026-09-08',
    title: 'Release builds skip Sentry source maps on Standard',
    items: [
      'Production compile no longer builds Sentry source maps on the Standard 8 GB box. That extra webpack heap was killing the deploy after the revenue work landed.',
    ],
  },
  {
    version: '1.37.4',
    date: '2026-09-08',
    title: 'HQ and Generate skip static collect',
    items: [
      'HQ and Generate no longer prerender on deploy. That keeps the Standard build from sitting in page-data collect until the slot times out.',
    ],
  },
  {
    version: '1.37.3',
    date: '2026-09-08',
    title: 'Release builds fit Standard memory again',
    items: [
      'Production compile keeps one Next worker and a 6 GB webpack heap. The tighter 4 GB cap and extra webpack worker were killing the Standard 8 GB box.',
    ],
  },
  {
    version: '1.37.2', date: '2026-09-08', title: 'More reliable release builds',
    items: ['Release builds use memory more efficiently while retaining validation checks.'],
  },
  {
    version: '1.37.1', date: '2026-09-08', title: 'Completed animation batches stay completed',
    items: ['Repeating finalization for unchanged clips preserves completed videos in the Library.', 'Missing upstream batches appear in HQ for delivery and billing review.'],
  },
  {
    version: '1.37', date: '2026-09-08', title: 'Reliable inquiries and clearer collection reporting',
    items: ['Rental inquiries now reach HQ and remain retryable after errors.', 'Mobile estate booking and public pricing fit phone screens.', 'Collection reporting separates verified cash from usage and historical imports.', 'API reliability and sign-in security updates.'],
  },
  {
    version: '1.36',
    date: '2026-09-07',
    title: 'Generate library needs a second passcode',
    items: [
      'The /generate stills library stays locked after HQ / admin login until you enter the library passcode. Logging out clears that unlock.',
      'Anonymous visitors do not see the library, the job list, or still URLs. Motion / Cinema / generate forms still use the existing admin gate.',
    ],
  },
  {
    version: '1.35.2',
    date: '2026-09-06',
    title: 'Cinema beats stay at 15 seconds max',
    items: [
      'Cinema length is a fal hard limit: 3–15 seconds on Kling 3 Pro, 4–15 on Seedance. Default is still 10 seconds; pick 15s max when you want the longest single beat.',
      'Longer clips are stitched beats, not one longer call. Kling with audio on is about $0.168/s — 15 seconds is about $2.52.',
      'Kling no longer fails when you only paste one or two identity stills — it always sends a reference image with the frontal.',
    ],
  },
  {
    version: '1.35.1',
    date: '2026-09-06',
    title: 'Cinema lane typechecks for production',
    items: [
      'Cinema can deploy. The estate proof beats and pasted image refs typecheck, so production build can finish.',
    ],
  },
  {
    version: '1.35',
    date: '2026-09-06',
    title: 'Cinema lane + Motion 2 reliability',
    items: [
      'Cinema on /generate is the estate-lady path: Seedance 2.0 reference-to-video, Kling 3 Pro elements fallback, native audio, sequential Run remaining, and concat stitch. Wan Motion 2 is still Wan — it is not this short.',
      'Load estate proof template fills c01–c08 VO lines and shot scaffolds. Paste Spark-gated estate-a refs, then Go. Estimate ~$0.30/s Seedance; confirm when remaining spend is over about $5.',
      'Motion 2 now binds the parent queue id in the URL and this browser, runs remaining drafts (Go is not beat 1 only), unlocks a stuck fal child after ~11 minutes, and asks before a spend over $5. Motion 1 is unchanged.',
    ],
  },
  {
    version: '1.34.2',
    date: '2026-09-06',
    title: 'Motion 2 last-frame continuity on production',
    items: [
      'Motion 2 can finish a beat on production and hand the last frame to the next beat. Continuity no longer dies with “ffmpeg not available”.',
      'Remux, stitch, and last-frame extract share one ffmpeg lookup, so Motion 1 slow-mo and stitch stay on the same binary.',
    ],
  },
  {
    version: '1.34.1',
    date: '2026-09-06',
    title: 'Motion 2 stays bound while fal is running',
    items: [
      'Motion 2 no longer flips back to Generate while a beat’s child job is still queued or running on fal — including after a hard refresh or a cleared local stage.',
      'Refresh, tab focus, and poll ticks resume the in-flight child and update the beat to ready when the clip lands. A second Generate on a live beat is a no-op.',
      'If fal fails (including a Partner content-policy 422), Motion 2 shows the error instead of idle Generate. Generate stays off until you dismiss or retry — no silent second charge.',
    ],
  },
  {
    version: '1.34',
    date: '2026-09-06',
    title: 'Generate library privacy + Motion 2 Go',
    items: [
      'The generated library on /generate (model stills and prior jobs) stays hidden until you show it. First visit is private; once you expand, this browser remembers.',
      'Motion 2 Go stays off until you Plan a queue. Spawn no longer false-refuses the default negative (“child” as a reject token). A 200 without a clip job now shows an error instead of looking idle.',
    ],
  },
  {
    version: '1.33',
    date: '2026-09-06',
    title: 'Generate Motion 2 + Wan 3.0 segments',
    items: [
      'Motion 1 stays on fal Wan I2V (~5 second / 81 frame clips). The filmstrip, Beat 1 form, and stitch are unchanged.',
      'A new Motion 2 · Longform tab runs Wan 3.0 (5 / 15 / 30s, default 15s). After each beat, ffmpeg grabs the last frame for the next first frame. Review or regenerate a bad beat; ripple continuity is opt-in.',
      'Motion 2 dry-run shows beat count and a ~$0.10/s (720p) / ~$0.20/s (1080p) estimate before you spend. Native audio stays off unless you opt in.',
    ],
  },
  {
    version: '1.32.1',
    date: '2026-09-06',
    title: 'Generate Motion prompt is Beat 1',
    items: [
      'The Motion form (source, prompt, end still, slow-mo) is Beat 1. Go generates that beat — there is no second orphan prompt.',
      'The filmstrip still reads Beat 1 → 2 → 3. Select Beat 1 to highlight the form above; select Beat 2+ to edit that beat below.',
      'Copy Beat 1 as next (or the selected beat) to add another clip. Stitch still waits until every beat is approved.',
    ],
  },
  {
    version: '1.32',
    date: '2026-09-06',
    title: 'Generate Motion beat queue is a left-to-right timeline',
    items: [
      'Beats on Generate Motion now sit in a horizontal filmstrip so you can read Beat 1 → 2 → 3 without stacking full cards.',
      'Select a beat to edit stills and watch the clip below the row. Stitch stays at the end of the timeline. Phone widths scroll sideways.',
      'Typing a space in a beat prompt no longer gets eaten on the next keystroke.',
    ],
  },
  {
    version: '1.31.2',
    date: '2026-09-05',
    title: 'Generate Motion beat stitch typechecks for production',
    items: [
      'The beat-queue save path now types the parent job as a real row, so production typecheck can finish and Motion stitch can deploy.',
    ],
  },
  {
    version: '1.31.1',
    date: '2026-09-05',
    title: 'Generate Motion deploys again',
    items: [
      'The Motion clip player, slow-mo, and beat stitch can ship. Their time limits live on the routes, not in the shared functions list that was already full.',
    ],
  },
  {
    version: '1.31',
    date: '2026-09-05',
    title: 'Generate stills get Location, Hair, and Camera chips',
    items: [
      'On Modal stills, one-tap chips rewrite setting, hair, and camera in the prompt so you do not have to edit the whole card.',
      'Clear drops that section. Face still follows the identity photos. Wardrobe still needs Extra image #1 when you want a clothes keep-still.',
    ],
  },
  {
    version: '1.30.1',
    date: '2026-09-05',
    title: 'Generate stills stay off the public web',
    items: [
      'Modal stills on Generate are no longer posted as a public web link. Sign in at HQ and they still show in the gallery.',
      'Identity reference photos may still use the old public link for now.',
    ],
  },
  {
    version: '1.30',
    date: '2026-09-05',
    title: 'Generate Motion turns a keep still into a short identity-locked clip',
    items: [
      'A Motion tab on Generate takes a Modal still URL, a pasted Blob URL, or an upload and runs fal Wan image-to-video — the still is the first frame, about five seconds.',
      'An optional last-frame still (another photo, not a skeleton video) uses Wan first-to-last-frame. Face-lock follow-up (LatentSync) and beat stitch are not in this release.',
      'Same Jared/admin gate as Modal stills. Dry run still spends nothing. Adult Lady / Lady2 clips stay allowed; CSAM and minors stay refused.',
    ],
  },
  {
    version: '1.29',
    date: '2026-09-05',
    title: 'Allow NSFW now rewrites Modal still wardrobe, not only the negative',
    items: [
      'On Modal stills, Allow NSFW strips adult NSFW-block terms and adds a wardrobe override so grey-shirt identity refs no longer lock clothes.',
      'Block NSFW puts those terms back and removes the override. Child and minor stay in the negative. A lingerie or nude keep-still can go in extra image URLs.',
    ],
  },
  {
    version: '1.28',
    date: '2026-09-05',
    title: 'Generate Modal stills get Allow NSFW / Block NSFW chips',
    items: [
      'On Modal stills, two chips next to Negative prompt merge or strip adult NSFW-block terms without wiping identity or quality negatives.',
      'Child and minor stay in the negative if they were already there. Chat can still write the negative prompt freely.',
    ],
  },
  {
    version: '1.27.1',
    date: '2026-09-05',
    title: 'Generate stills save again after the extra Diffusers knobs',
    items: [
      'Confirm/Go can persist a job card again. The extra Diffusers knobs (attention and the free-form pipe bag) are stored as plain JSON.',
      'Still headless Diffusers kwargs only — no Comfy nodes, no denoise/strength, no tokens or Spark paths.',
    ],
  },
  {
    version: '1.27',
    date: '2026-09-05',
    title: 'Generate Modal stills type every Diffusers creative kwarg',
    items: [
      'The job card now types attention_kwargs and still accepts pipe_overrides (or modal_kwargs) for any future pipe arg.',
      'Denoise/strength, Spark paths, and tokens are stripped. This recipe still has no Comfy nodes.',
    ],
  },
  {
    version: '1.26',
    date: '2026-09-05',
    title: 'Generate Modal stills get a pipe_overrides escape hatch',
    items: [
      'Advanced JSON and chat can set pipe_overrides — a free-form bag of extra Diffusers pipe() kwargs for rare args the typed card does not cover.',
      'Secrets, tokens, and Spark filesystem paths are stripped before Modal. Unknown override keys raise a clear worker error. Still no Comfy nodes or denoise/strength.',
    ],
  },
  {
    version: '1.25',
    date: '2026-09-05',
    title: 'Generate Modal stills get more Diffusers knobs',
    items: [
      'Modal stills now expose max sequence length, up to three extra HTTPS edit/style image URLs, and optional sigmas — still headless kwargs, not Comfy nodes.',
      'CFG is labeled as true_cfg_scale (the CFG that matters on this recipe). Guidance stays at 1. There is no denoise/strength — use steps, CFG, and the negative prompt.',
    ],
  },
  {
    version: '1.24.4',
    date: '2026-09-02',
    title: 'Tolley TV Analytics splits stuck vs moving processing',
    items: [
      'Processing and waiting titles now show how long they have been in that state, like “in queue 3h 12m”.',
      'The old single processing number is split into moving (bytes or time left) and stuck (idle for two hours, or import pending / blocked).',
      'A built-in watcher retries FAILED Overseerr requests only — that button re-approves and re-sends to Arr; it does not restart Transmission. Stalled downloads retry through tv-stats. Import-blocked titles are left alone.',
      'A read-only NAS snapshot (tv-stats) fills the storage bar and live peers / percent when it is up. If it is down, Overseerr lists still load.',
      'Search, request, and Live & DVR are still untouched. No Arr / Transmission / Plex keys on this site.',
    ],
  },
  {
    version: '1.24.3',
    date: '2026-09-02',
    title: 'Tolley TV Analytics shows downloads without touching requests',
    items: [
      'A last Analytics tab on Tolley TV lists Overseerr processing, failed, and available titles, with 4K vs HD on movies.',
      'Search, browse, request, and Live & DVR are unchanged. Queue and disk stay on the NAS — this tab does not take Arr, Transmission, or Plex keys.',
    ],
  },
  {
    version: '1.24.2',
    date: '2026-09-01',
    title: 'Socials keeps up when you switch studios',
    items: [
      'Switching studios keeps you on the screen you were on — compare Socials (or Library) across studios one click per tab, instead of landing back on the Dashboard every time.',
      'Video tiles no longer paint a black square: the resting frame now sits past the fade-in, so a full library looks full.',
      'Listing Studio reels now show up on Socials with their staged still, and the make-a-video button there opens the listing wizard.',
      'A clip our house channels already posted now reads "Live on" that channel instead of "Ready — post this".',
    ],
  },
  {
    version: '1.24.1',
    date: '2026-09-01',
    title: 'Socials and Library stay snappy with a lot of finished videos',
    items: [
      'Socials paints the studio name and tiles right away from a light list — performance numbers fill in after. Opening the tab no longer waits on every clip.',
      'Small thumbs use a still when we have one. If the only file is the finished video, we load that file only for tiles you can see, a few at a time.',
      'Tap a Socials tile and Library opens that video immediately. The rest of the grid loads in the background and stays lazy off-screen.',
    ],
  },
  {
    version: '1.24',
    date: '2026-09-01',
    title: 'Socials is per studio; the house dump lives on the dashboard',
    items: [
      'The main dashboard is where you see everything that is live — house HQ numbers for the owner login, and every studio’s active videos for everyone else.',
      'Socials now follows the studio tab you are on. Ruthann shows Ruthann. Estate shows Estate. Empty Zernio no longer blanks the page — you still get this studio’s video thumbs and a push to make another.',
      'Winning clips pulse. Tiles reuse the Library first-frame preview. Tap a tile to open it in Library.',
    ],
  },
  {
    version: '1.23.1',
    date: '2026-09-01',
    title: 'Library cards show a real frame before you hover',
    items: [
      'A finished video in Library shows a frame from the mp4 even when it has no thumbnail yet.',
      'Hover still plays a silent preview. We did not generate a thumbnail file for every imported clip.',
    ],
  },
  {
    version: '1.23',
    date: '2026-08-31',
    title: 'Owner Socials shows house posts, and each studio tab keeps its own library',
    items: [
      'If you are the house login, Socials now shows the same HQ Posts numbers — DGX, ads Day $ / Life $, the view counter, every video, and channel health — without connecting Zernio or opening extra studio tabs.',
      'Switching studio tabs keeps Socials and Library on that tab. An empty Ruthann, Estate, or Housing library is correct until those videos are imported.',
      'Studio and beta accounts still see only their own socials. They never see house ads or the view counter.',
    ],
  },
  {
    version: '1.22.3',
    date: '2026-08-30',
    title: 'Public beta signup — no invite code on the ad path',
    items: [
      'Create an account from Roll camera or a credit pack with no invite code. Public beta, $10 starter credit on a card on file, no subscription.',
      'Sign-in and sign-up page titles say Jelly Studio · Tolley.io, not t-agent.',
      'The pricing calculator and landing copy match the real beta length: default 5:00, cap 9:00.',
    ],
  },
  {
    version: '1.22.2',
    date: '2026-08-30',
    title: 'Approve & Animate actually starts the render',
    items: [
      'Approving a script in Script Review starts the priced render (Jelly or Fable 5) instead of parking with nothing queued.',
      'A render that has a job is no longer stuck on “script ready” after Spark finishes — the studio keeps polling until the file is ready.',
      'Own-script videos keep the Jeff/Linda look and voice, and opening motion uses Narrative pricing, not Action.',
    ],
  },
  {
    version: '1.22.1',
    date: '2026-08-30',
    title: 'Finished videos show in Library without a human deliver click',
    items: [
      'When the stitch finishes and the final mp4 is live, the video is Ready in your Library — even if Fable 5 is still in QA or the audit file is missing.',
      'A finished file can no longer sit in Moving Now after the studio has already sewn it. Opening Library or the project flips any row that got stuck.',
    ],
  },
  {
    version: '1.22',
    date: '2026-08-30',
    title: 'Fable generate gets five minutes, and production can actually deploy',
    items: [
      'Generate from the video and Talk to Claude can run up to five minutes, so a long Fable write is not cut off at 60 seconds.',
      'If the writer still runs too long, you see that nothing was billed and you can click generate again — not a raw HTTP 504.',
      'Script writes now go through the studio AI Gateway. What you pay is still the published Claude rates plus 30%, never under 5¢.',
      'Production can deploy again. The five-minute window lives on the routes themselves so we stay under Vercel’s 50-function config cap.',
    ],
  },
  {
    version: '1.21',
    date: '2026-08-30',
    title: 'Fable generate gets five minutes, and the writer goes through AI Gateway',
    items: [
      'Generate from the video and Talk to Claude can run up to five minutes, so a long Fable write is not cut off at 60 seconds.',
      'If the writer still runs too long, you see that nothing was billed and you can click generate again — not a raw HTTP 504.',
      'Script writes now go through the studio AI Gateway. What you pay is still the published Claude rates plus 30%, never under 5¢.',
    ],
  },
  {
    version: '1.20',
    date: '2026-08-30',
    title: 'Talk to Claude on Review, Script on Current due, and Standard deploys finish',
    items: [
      'On Review script you can Talk to Claude about the draft in the box. Each send is quoted first and billed after, on the same Fable / Opus / Sonnet picker. Editing the box stays free. If Claude returns a full revised narration, Apply to editor is free and goes through Undo / History.',
      'Current due now includes unpaid script-writer charges the moment they land — generate and Talk — with a Script line on the since-last-payment card. The header pill updates without a reload.',
      'Production builds finish on the Standard 8 GB machine. The Review and Talk screens no longer tip the collect-page-data step over memory.',
    ],
  },
  {
    version: '1.19',
    date: '2026-08-30',
    title: 'Talk to Claude on Review, and script charges on Current due',
    items: [
      'On Review script you can Talk to Claude about the draft in the box. Each send is quoted first and billed after, on the same Fable / Opus / Sonnet picker. Editing the box stays free. If Claude returns a full revised narration, Apply to editor is free and goes through Undo / History.',
      'Current due now includes unpaid script-writer charges the moment they land — generate and Talk — with a Script line on the since-last-payment card. The header pill updates without a reload.',
    ],
  },
  {
    version: '1.18',
    date: '2026-08-30',
    title: 'Fable generate and header Force Kill, actually live',
    items: [
      'Fable, Opus, and Sonnet write the script instead of thinking the token budget away. An empty or refused write is still not billed.',
      'A red Force Kill sits in the studio header on every video, script, and generation screen once a project is selected. Confirm kills the project and lands you on a fresh Source step.',
    ],
  },
  {
    version: '1.17',
    date: '2026-08-30',
    title: 'Fable generate actually returns a script, and Force Kill sits in the header',
    items: [
      'Fable (and Opus / Sonnet 5) now write the script instead of thinking until the token budget is gone and coming back empty. A failed or empty write is still not billed.',
      'A red Force Kill sits in the studio header on every video, script, and generation screen once a project is selected — Create, Progress, Library, the editors, Script Review, and the rest of the generation chrome. Confirm kills the project and lands you on a fresh Source step.',
    ],
  },
  {
    version: '1.16',
    date: '2026-08-30',
    title: 'Force Kill on Create actually starts you over from step 1',
    items: [
      'A red Force Kill sits at the top of Create, and on Progress when a project is open. It stays visible once a project is loaded — including while the writer is pulsing, when a step failed, or when something needs you.',
      'Confirm and the project is gone. You land on a fresh Source step, not a transcribed lock. You will need to regenerate from step one.',
    ],
  },
  {
    version: '1.15',
    date: '2026-08-30',
    title: 'Script quotes show the final price',
    items: [
      'Script quotes show the final price, no +30% note.',
    ],
  },
  {
    version: '1.14',
    date: '2026-08-30',
    title: 'Script writes never cost less than 5¢, and you can change the length',
    items: [
      'Script generation quotes and charges never go below 5¢. A short Sonnet job is 5¢; a longer Fable job still bills the tokens that were actually used.',
      'On the Writing step, Change length takes you back to the minutes slider so you can pick a different length before you generate. Nothing is charged for going back.',
    ],
  },
  {
    version: '1.13',
    date: '2026-08-29',
    title: 'Pick Fable, Opus or Sonnet — pay what the writer actually used',
    items: [
      'On the Writing step you pick Fable, Opus or Sonnet. Sonnet stays the product default; your last pick is remembered. The script is always editable, with Undo and Redo, and you can generate a new draft from the text in the box — not only from the original video.',
      'Before you generate you see a quoted estimate. After it lands you are billed the actual usage. Quoted vs billed stays on the job. Switching models is a new charge.',
      'A small Stay close / Restructure / Rewrite control sets how far the draft may move from the transcript. Start from your own script or from a video and you land on the same editor — paste, generate, edit, iterate.',
    ],
  },
  {
    version: '1.12',
    date: '2026-08-29',
    title: 'Scripts written by Claude',
    items: [
      'The Writing step now runs on Claude Sonnet 5 and reads your whole transcript, not a summary of it. The script says what your video said, restructured in your voice, with your Script Rules applied — the same workflow you would run by hand in Claude.',
      'Script generation and rewrites are now $0.25 each (was $0.05), shown next to the button before you click.',
    ],
  },
  {
    version: '1.11',
    date: '2026-08-27',
    title: 'Listing Studio — a real-estate front door',
    items: [
      'New at tolley.io/realestateanimated: "Listing Studio by Jelly!" — the same studio, same credits, same login, re-skinned for real-estate agents. Upload one listing photo, pick Virtual Staging ($4.99) or a Before → After Reveal ($29 photoreal / $19 economy), approve the staged still, and get a 1080p video back — usually in 10–15 minutes.',
      'Fair-Housing safe by default: Equal Housing Opportunity on every export, an on-frame "AI-generated - virtually staged" label, your broker name + phone sized to your state\'s rule (MO/KS/PA), a Fair-Housing check on anything you type, an MLS-safe (unlabeled) still for the photo slot, and a public proof page showing the original next to the generated image.',
      'Listing Studio accounts show up in /hq with an origin chip and a license status (Missouri licenses verify live; others go to manual review).',
      'Jelly! Studio itself is unchanged — same colours, same screens, same prices.',
    ],
  },
  {
    version: '1.10',
    date: '2026-08-26',
    title: 'Optional text when your film is ready',
    items: [
      'On Request a seat — and later in Account settings — you can opt in to a text when a film is done, plus studio-account notices. The box is never pre-checked, and you can still request a seat without it.',
      'Reply STOP to cancel, HELP for help. Text START or YES to 913-914-9429, or check the box on Request a seat.',
    ],
  },
  {
    version: '1.9',
    date: '2026-08-26',
    title: 'Portal Hoppers — a free game at tolley.io/game',
    items: [
      'An original co-op pixel platformer: pick Zip, Ember or Moxie, team up with Cubo the cube, hop through ten worlds and free fifteen caged friends — each one adds a power to your Power Wheel.',
      'Cubo plays himself (pillars, boosts, batting candy back at bosses) or a second player drives him with WASD + Shift. Keyboard or touch, chiptune sound, progress saves in your browser.',
    ],
  },
  {
    version: '1.8',
    date: '2026-08-24',
    title: 'Your own script is now the obvious first click',
    items: [
      'Starting a video from a script you already have is a big, unmistakable choice next to Jelly writing it — stacked on a phone, with a real Paste my script button.',
      'Your words are still read verbatim. After you paste, you pick a Style for the voice, same as before.',
    ],
  },
  {
    version: '1.7',
    date: '2026-08-24',
    title: 'Mark videos as posted to YouTube',
    items: [
      'Finished Library videos show a Posted to YouTube badge after you publish in-app, or after you mark them yourself.',
      'Mark or unmark any finished video — useful when you uploaded with VidIQ or YouTube Studio instead of Jelly.',
    ],
  },
  {
    version: '1.6',
    date: '2026-08-23',
    title: 'One live view, deletable projects, honest billing',
    items: [
      'The live render view — phase ladder, the step running now, the rolling worker log — is on the Dashboard and in Project History, not just Script Review. Clicking away no longer loses it.',
      'Project History opens the real detail panel instead of the old progress bars. One view of a render, everywhere.',
      'Projects can be deleted, with a warning that credits already spent on renders are not refunded.',
      'Billing shows what an invoiced account has actually been delivered, paid and owes, instead of an empty credit balance next to a legacy usage figure.',
      'Direct is now Dictate, and a video it starts links straight to its render.',
    ],
  },
  {
    version: '1.5',
    date: '2026-08-23',
    title: 'No length cap, one honest estimate',
    items: [
      'Script length is no longer capped on any plan — the 9:00 beta limit is gone, front to back.',
      'The price you are quoted is now the same number everywhere, and it is quoted conservatively: renders come in under the estimate rather than over it.',
      'A render can no longer be cancelled by anyone who did not start it.',
    ],
  },
  {
    version: '1.4',
    date: '2026-08-22',
    title: 'Your house cast, visible and editable',
    items: [
      'Characters now shows your locked cast — the host and supporting roster every video is built around — with reference portraits.',
      'Any cast member can be edited in place, or cloned and tweaked for a one-off without touching the original.',
      'The style that carries your cast is marked as canon, sorts first, and warns you before a render uses anyone else.',
    ],
  },
  {
    version: '1.3',
    date: '2026-08-15',
    title: 'Role-aware studio + Voice Tuner',
    items: [
      'The sidebar now shows only the screens your account can actually open — no more tabs that answer with a permission error.',
      'Mobile gets a real navigation drawer instead of a sidebar that pushed every screen sideways.',
      'Voice Tuner: per-voice delivery and EQ controls with ~30 second sample renders, and a lock-in that every later render reuses.',
      'Security pass ahead of the invite-only beta — admin sessions expire and can be revoked, and deploy secrets moved out of the cron config.',
      'This changelog, plus in-app feedback straight from the Help panel.',
    ],
  },
  {
    version: '1.2',
    date: '2026-08-13',
    title: 'Course Studio, Direct lane, and honest billing',
    items: [
      'Course Studio: multi-part financial-literacy courses render as one chained job with a shared clip library.',
      'Direct lane — dictate a brief and the studio builds the video without you touching the editor.',
      'Script version history: every generated draft, edit, and approval is kept, so you can always read what changed.',
      'A rolling worker log on Script Review — see the actual step running, not just a spinner.',
      'Rules tab with the current standing spec as a PDF.',
      'Permanent #N numbering in the Library — a video keeps its number forever.',
      'Amount due is now settlement-based: it counts what was delivered since your last payment, not all-time spend minus payments.',
    ],
  },
  {
    version: '1.1',
    date: '2026-08-08',
    title: 'Script Review pipeline + real cost transparency',
    items: [
      'Script Review: an approval gate between a written script and any money spent rendering it.',
      'Publish straight to YouTube from the studio, with title, description, tags, and thumbnail staged in-app.',
      'Studio access tier, so accounts get exactly the surface they paid for.',
      'Finished videos stream from the Blob CDN instead of a per-request proxy — playback stopped stalling.',
      'Per-video cost on every Library card, with a full line-item breakdown behind the number.',
      'Billing shows compute at cost plus render operations as separate lines.',
    ],
  },
  {
    version: '1.0',
    date: '2026-06-11',
    title: 'Pay-per-video launch',
    items: [
      'Jelly Studio opens to customers: card on file, no subscription, billed per action at the price shown next to the button.',
      'Multi-tenant projects — your scripts, voices, styles, and renders belong to your account alone.',
      'Public landing page for signed-out visitors explaining the pipeline end to end.',
    ],
  },
];

/**
 * Numeric compare for the dotted version strings above. Returns a negative
 * number when `a` is older than `b`, 0 when equal, positive when newer.
 * Missing / malformed input sorts as oldest, so an empty localStorage value
 * reads as "has never seen a release" and the unread dot shows.
 */
export function compareVersions(a: string | null | undefined, b: string): number {
  const parse = (v: string | null | undefined): number[] =>
    String(v ?? '')
      .split('.')
      .map((p) => Number.parseInt(p, 10))
      .map((n) => (Number.isFinite(n) ? n : 0));
  const left = parse(a);
  const right = parse(b);
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** localStorage key holding the newest version this browser has read. */
export const LAST_SEEN_VERSION_KEY = 'jelly.lastSeenVersion';
