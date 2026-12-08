# Heat ingest

Spark (the home server on the LAN) pushes furnace readings to tolley.io. The site never opens a connection back to the LAN.

`/heat` is a private phone dashboard. It is `noindex`, omitted from the sitemap, and not linked in the public nav. The PIN is `HEAT_PIN`, separate from the `/tv` shop PIN. The cookie is an httpOnly HMAC of that PIN (same shape as `/tv`, different secret and cookie name `heat_access`). `AUTH_SECRET` signs the cookie and must already be set.

## Environment

Set these in Vercel (Production, and Preview if you use it). Do not commit them.

| Variable | Purpose |
| --- | --- |
| `HEAT_PIN` | PIN that unlocks `/heat` |
| `HEAT_INGEST_TOKEN` | Bearer token for `POST /api/heat/ingest` |
| `AUTH_SECRET` | Already required. Signs the heat cookie |
| `DATABASE_URL` | Already required. Postgres stores the rows |

Optional: `HEAT_SAMPLE=1` shows built-in sample rows when the tables are empty or unreachable. Preview deployments do that automatically. Production does not.

Apply `prisma/migrations/20261118150000_heat_dashboard` before the first real push. It only creates `HeatSnapshot`, `HeatDay`, and `HeatReview`. Apply `prisma/migrations/20261121210000_heat_loft_fan` before the loft fan fields are stored. It adds nullable columns on `HeatSnapshot` and does not change existing rows. Apply `prisma/migrations/20261208013000_heat_furnace_ducts` before the duct and deck fields are stored. It adds four nullable columns on `HeatSnapshot` and does not change existing rows. No new environment variable is required. The app also adds those columns on the first read or ingest, the same way it does for the loft fan and humidifier.

```bash
npx prisma migrate deploy
```

## `POST /api/heat/ingest`

```
Authorization: Bearer $HEAT_INGEST_TOKEN
Content-Type: application/json
```

Missing or wrong token: `401`. Invalid JSON or fields: `400`. Body over 1.5 MB: `413`. Storage down: `503`.

A body may be one snapshot, one daily row, one review, or a batch. Unknown extra keys are ignored. Repeating a timestamp or date upserts that row. In one batch, the last copy of a timestamp or date wins.

Limits per request: 500 snapshots, 400 daily rows, 90 reviews. A 90-day backfill of 5-minute snapshots is about 52 requests.

Snapshots older than 90 days, or more than 15 minutes in the future, are rejected. Each successful ingest deletes snapshots older than 90 days. Daily rows and reviews are kept.

`hvac` is `heat`, `fan`, or `off` (the dashboard shows off as Idle). `timestamp` is ISO-8601, or unix seconds/milliseconds. `date` is `YYYY-MM-DD` for the Chicago calendar day. The dashboard's "today" is `America/Chicago`.

Success:

```text
{ "ok": true, "snapshots": 1, "days": 0, "reviews": 0, "pruned": 0 }
```

### Snapshot (about every 5 minutes)

```json
{
  "timestamp": "2026-11-18T19:55:00Z",
  "kitchen_f": 71.2,
  "loft_f": 68.4,
  "kitchen_rh": 38,
  "loft_rh": 36,
  "outdoor_f": 34.0,
  "upstairs": { "setpoint": 70, "mode": "heat", "hvac": "heat", "fan_mode": "auto" },
  "downstairs": { "setpoint": 68, "mode": "heat", "hvac": "off" },
  "loft_fan_on": true,
  "loft_fan_w": 36,
  "loft_fan_energy_wh_total": 18420.5,
  "loft_fan_decision": "on: loft-living 3.4F, heat on"
}
```

`kitchen_f`, `loft_f`, `kitchen_rh`, `loft_rh`, and `outdoor_f` may be null. Both zones are required. `fan_mode` is optional.

The four `loft_fan_*` fields are optional. Omit them, or send null, and the row is stored like a snapshot from before the Airius fan. A payload that includes them replaces that timestamp's previous fan values.

| Field | Type | Meaning |
| --- | --- | --- |
| `loft_fan_on` | boolean | Shelly plug on/off. JSON `true` / `false`, not `1` / `0`. |
| `loft_fan_w` | number | Instantaneous watts. `0` when the plug is on but the load is idle. `0`–`4000`. |
| `loft_fan_energy_wh_total` | number | Cumulative watt-hours from the plug, not kilowatt-hours. The counter may grow for the life of the plug. `0`–`1000000000`. |
| `loft_fan_decision` | string | Why the controller turned the fan on or off, up to 280 characters. Example: `on: loft-living 3.4F, heat on` or `off: quiet hours`. |

Kitchen (`kitchen_f`) is the living-room temperature. Loft is `loft_f`. The page does not need a separate living-room field.

`outdoor_deck_f` is the shaded probe on the back deck. That probe is the measured outdoor temperature, not a weather forecast. Send it whenever the probe has a reading. `outdoor_f` is the existing outdoor field: put the same probe reading there if you want, and do not send a forecast. The page shows `outdoor_deck_f` as Outside when it is present, and uses `outdoor_f` only when the deck probe is missing or null. The duct and deck fields below are optional. Omit them, or send null, and the row is stored like a snapshot from before those probes. A payload that includes them replaces that timestamp's previous values. Old payloads that only send `outdoor_f` keep working.

| Field | Type | Meaning |
| --- | --- | --- |
| `furnace_supply_f` | number or null | Upstairs furnace supply-duct temperature, °F. Finite, `-40` to `220`. |
| `furnace_return_f` | number or null | Upstairs furnace return-duct temperature, °F. Finite, `-40` to `220`. |
| `supply_minus_return_f` | number or null | Supply minus return, °F. Finite, `-150` to `220`. When this is omitted or null and both duct temperatures are present, the page uses supply minus return. When this number is present, the page uses it for the heating state even if it differs from the two temperatures. |
| `outdoor_deck_f` | number or null | Shaded back-deck probe, °F. This is the measured outdoor temperature. Finite, `-80` to `140`, the same bounds as `outdoor_f`. |

```json
{
  "timestamp": "2026-11-18T19:55:00Z",
  "kitchen_f": 71.2,
  "loft_f": 68.4,
  "outdoor_f": 31.4,
  "outdoor_deck_f": 31.4,
  "furnace_supply_f": 118.2,
  "furnace_return_f": 68.5,
  "supply_minus_return_f": 49.7,
  "upstairs": { "setpoint": 70, "mode": "heat", "hvac": "heat", "fan_mode": "auto" },
  "downstairs": { "setpoint": 68, "mode": "heat", "hvac": "off" }
}
```

### Daily row

```json
{
  "date": "2026-11-17",
  "upstairs_heat_h": 4.2,
  "downstairs_heat_h": 2.5,
  "upstairs_cycles": 6,
  "downstairs_cycles": 4,
  "outdoor_low": 28,
  "outdoor_high": 46,
  "outdoor_avg": 36,
  "hdd65": 29,
  "est_therms_low": 1.8,
  "est_therms_high": 2.3,
  "est_cost_low": 2.4,
  "est_cost_high": 3.1,
  "ccf_per_hdd": 0.104
}
```

Heat hours and cycle counts are required. The estimate fields may be omitted. Upsert the same date through the day if you want "today's gas" to show Spark's own number; otherwise the page estimates dollars from today's heating time and the recent cost per heat-hour.

### Nightly review

```json
{
  "date": "2026-11-17",
  "text": "Upstairs ran through the evening. Loft stayed about two degrees under the kitchen."
}
```

`text` is markdown, up to 20,000 characters. The page renders the latest date.

### Batch

```json
{
  "snapshots": [
    {
      "timestamp": "2026-11-18T19:55:00Z",
      "kitchen_f": 71.2,
      "loft_f": 68.4,
      "kitchen_rh": 38,
      "loft_rh": 36,
      "outdoor_f": 34.0,
      "upstairs": { "setpoint": 70, "mode": "heat", "hvac": "heat", "fan_mode": "auto" },
      "downstairs": { "setpoint": 68, "mode": "heat", "hvac": "off" },
      "loft_fan_on": false,
      "loft_fan_w": 0,
      "loft_fan_energy_wh_total": 18420.5,
      "loft_fan_decision": "off: quiet hours"
    }
  ],
  "days": [
    {
      "date": "2026-11-17",
      "upstairs_heat_h": 4.2,
      "downstairs_heat_h": 2.5,
      "upstairs_cycles": 6,
      "downstairs_cycles": 4,
      "outdoor_low": 28,
      "outdoor_high": 46,
      "outdoor_avg": 36,
      "hdd65": 29,
      "est_therms_low": 1.8,
      "est_therms_high": 2.3,
      "est_cost_low": 2.4,
      "est_cost_high": 3.1,
      "ccf_per_hdd": 0.104
    }
  ],
  "reviews": [
    {
      "date": "2026-11-17",
      "text": "Upstairs ran through the evening. Loft stayed about two degrees under the kitchen."
    }
  ]
}
```

`snapshot`, `daily`, `dailies`, and `review` are accepted aliases for the single-object and array forms.

### curl

```bash
curl -sS -X POST https://tolley.io/api/heat/ingest \
  -H "Authorization: Bearer $HEAT_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"timestamp":"2026-11-18T19:55:00Z","kitchen_f":71.2,"loft_f":68.4,"kitchen_rh":38,"loft_rh":36,"outdoor_f":34,"upstairs":{"setpoint":70,"mode":"heat","hvac":"heat","fan_mode":"auto"},"downstairs":{"setpoint":68,"mode":"heat","hvac":"off"}}'
```

Use the current time in production. The timestamp above is only an example and is rejected once it is more than 90 days old.

## What the page does with the rows

- Live cards use the newest snapshot: kitchen, loft, outside, each thermostat (`heat` / `fan` / `off`) and setpoint, plus how old the reading is. Outside is the deck probe when `outdoor_deck_f` is present, and `outdoor_f` otherwise. The Furnace card shows upstairs supply, return, and rise. Rise of about 20°F or more is heating; otherwise idle. A heating rise under about 30°F shows a gentle note. A usual gas-furnace rise is about 35–70°F. The card's 24-hour chart plots supply and return, and the deck probe when it was reported, with a band while the rise says the furnace was heating. A gap longer than 20 minutes is not drawn as one continuous cycle.
- Daily rows gain two figures when the snapshots for that Chicago day support them: heating minutes (rise of at least 20°F, same 20-minute gap rule) and the average deck temperature. Days with no duct or deck readings leave those blank. Spark does not send separate daily fields for them.
- Today's gas uses that date's `est_cost_low` / `est_cost_high` when Spark has posted them. Otherwise it multiplies today's heat hours (from snapshots, gaps over 20 minutes do not count) by the recent cost per heat-hour.
- The 24-hour chart plots kitchen, loft, and outside, with a band while each furnace was heating. The outside line uses the deck probe for that snapshot when it was sent.
- The daily chart stacks upstairs and downstairs heat hours, draws the gas estimate, and shows outdoor HDD.
- Week (Monday–today) and month totals sum the daily rows, plus today's in-progress estimate when that day has not been reported.
- CCF per degree-day is the recent average of `ccf_per_hdd` against a 0.11 baseline.
- The newest review is rendered as markdown.
- The loft fan (Airius, about 36 W on a Shelly plug) uses the optional snapshot fields above. On/off now, runtime today, on-cycles, and runtime for recent Chicago days are counted from `loft_fan_on`. A gap longer than 20 minutes is not counted as runtime. Electricity prefers `loft_fan_energy_wh_total` (cumulative Wh, split across midnight by time). If that counter is missing, the page integrates `loft_fan_w`, and if watts are missing too it uses 36 W while the fan is on. Dollars are kWh times `ELECTRIC_USD_PER_KWH` in `lib/heat/time.ts` ($0.12495/kWh, Evergy Missouri Metro winter first-block energy charge). That electric cost is added to today's energy total and to the week and month dollar totals. The fan-effect chart plots kitchen and loft plus loft-minus-kitchen, with fan-on periods shaded. Until Spark sends the fields, the section says there are no loft fan readings yet.

### Humidifiers (optional)

Two Honeywell HE360A1075 fan-powered whole-home humidifiers share one Shelly 1 Mini relay, so they always run together. Spark's `humid.service` decides when the relay is on (heat call, or house fan circulating while the kitchen RH is under target). All humidifier fields are optional; older payloads keep working.

Snapshot fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `humid_on` | boolean | Relay on/off right now. |
| `humid_target_rh` | number | Current RH target in percent (60%, lowered as it gets colder outside). |
| `humid_today_h` | number | Spark's running relay-on hours for this Chicago day. |
| `humid_decision` | string | Why the relay is on or off, up to 280 characters. |

Daily row fields: `humid_on_h` (relay-on hours), `humid_cycles`, `humid_kwh`, `humid_cost` (dollars), `humid_water_gal`.

The page prices humidifier runtime at 2 × 90 W (`HUMIDIFIER_UNITS`, `HUMIDIFIER_W_EACH` in `lib/heat/time.ts`: nameplate 120 VAC 0.7 A plus the 24 V solenoid) times `ELECTRIC_USD_PER_KWH`, and uses Spark's `humid_kwh` / `humid_cost` when sent. Today's runtime prefers the live `humid_today_h`, then today's daily row, then the 5-minute snapshots. The humidifier cost is shown on its own "Humidifier power" card and is added to today's energy and to the week and month dollar totals. Apply `prisma/migrations/20261122220000_heat_humidifier` (nullable columns only); the app also adds the columns on first use.


### Furnace power observations (November 26, 2026)

`events` batches also accept `kind: "blower_sample"`. Observations use
`mode: "shadow"` because the independent logger is read-only, even when the HVAC
planner is live. `inputs.blower` contains source `furnace_power`, `read_only: true`,
`watts` (nullable 0–4000), `running`, `valid`, `observed_at` (epoch seconds),
`on_w`, `off_w`, and `thresholds_provisional`. Invalid readings require
`running: false`; they are not proof that the physical blower stopped.
`daily` holds Chicago `date`, `blower_h`, `observed_h`, and `furnace_kwh`.

Spark samples every 10 seconds and records every sample locally. Events are
emitted each minute or state change and uploaded every two minutes. Separate
outbox persistence allows logging while thermostat control is paused. Gaps over
30 seconds and invalid intervals do not add runtime. Midnight intervals split
at the Chicago day boundary. Energy integrates total furnace watts, not just
blower motor power. Historical runtime before installation is not invented.

The existing private planner API returns `blower` plus up to 1800 observations
from the last 24 hours as `blowerHistory`. The dashboard treats readings over
three minutes old as unknown; the local humidity guard uses much tighter timing.
The existing JSON event store requires no schema migration. No furnace switch
control is exposed. Power thresholds remain provisional pending idle and heat
cycle observations (total furnace power can include non-blower loads).

### Private Spire bills and monthly guesses (November 29, 2026)

The rounded `/heat` overview keeps detailed controls, accounting and reviews in
expandable sections. The new `/api/heat/bills` routes use the same Heat PIN gate;
all bill writes also require same-origin requests. PDF/JPG/PNG/WebP uploads are
limited to 3 MB, checked by file signature and stored in Postgres bytea, never a
public blob URL. Downloads require the PIN and use attachment/no-store headers.
The optional reader uses the existing Anthropic AI Gateway client. It extracts
service dates, current charges and gas usage only. The owner confirms or corrects
these before the file and fields are saved. Reader failure leaves manual entry
available. Charges exclude prior balances, late fees and budget-payment amounts.

`HeatBillForecast` stores an immutable JSON snapshot keyed by Chicago calendar
month. A `daily_model` ingest attempts to save the month's first eligible guess;
an authenticated page visit can initialize it too. No extra cron or controller
writer is installed. Forecast errors do not fail telemetry ingestion. The
idempotent migration is also provisioned on first use, matching the existing Heat
rollout pattern. It changes no existing heat/control tables.

The initial model averages up to 14 prior days from the last 28 days, each with
at least 18 hours of coverage, normalizing to 24 hours. It needs three qualifying
days and a latest qualifying day within three days. Runtime gas costs retain the
existing input-rating/rate assumptions. The monthly guess adds a **provisional
$35 allowance** for fees, tax and non-heating gas; this is not a verified Spire
tariff. The rough range is heating-low × 0.75 + $20 to heating-high × 1.3 + $60.
Weather is not forecast by this model; confidence remains low.

Confirmed bills can update the current outlook and future guesses. Calibration
requires matching runtime on at least 80% of the bill's inclusive service dates,
uses up to three non-overlapping bills, subtracts the prorated $35 allowance,
and dampens/bounds the heating factor to 0.75–1.5. It does not isolate furnace
staging, weather, fees or other gas appliances. Usage is retained with its unit
for later review; CCF and therms are not silently interchanged. Editing a bill
recomputes calibration without changing the saved forecast.

Comparisons prorate immutable monthly forecasts over inclusive service dates,
including cross-month bills. All affected months must have a forecast saved
before the service end date and before the bill upload. Mid-period guesses are
labeled; missing advance forecasts never receive retrospective accuracy scores.
Bills without matched observations remain private history but do not calibrate.
Overlapping bills are rejected; use Edit to correct a saved record.

The UI flags misses above 15% for review. It does **not** enqueue thermostat,
humidifier, fan or schedule changes. Cost-estimate changes are not measured
savings. Equipment decisions still require comfort/weather evidence and the
existing controller policy.

Validation: `node --import tsx --test lib/heat/*.test.ts`; the isolated local
`tests/heat-bills-integration.mjs` exercises upload/readback, extraction, edits,
privacy, CSRF, duplicate/size rejection, frozen guesses and calibration. Its
fixed local database guard prevents running these fixture writes on production.
