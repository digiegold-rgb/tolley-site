CREATE EXTENSION IF NOT EXISTS postgis;
CREATE SCHEMA IF NOT EXISTS intelligence;
CREATE TABLE IF NOT EXISTS intelligence.source (
 id text PRIMARY KEY, label text NOT NULL, kind text NOT NULL, counties text[] NOT NULL,
 enabled boolean NOT NULL DEFAULT false, aggregate_allowed boolean NOT NULL DEFAULT false,
 details_allowed boolean NOT NULL DEFAULT false, approved_at timestamptz, license_note text NOT NULL DEFAULT '',
 expected_hours int NOT NULL DEFAULT 24 CHECK(expected_hours>0), last_success timestamptz,
 history_from date, history_through date, inventory_complete boolean NOT NULL DEFAULT false,
 reconciliation_note text, config jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS intelligence.import_run (
 id text PRIMARY KEY, source_id text NOT NULL REFERENCES intelligence.source, file_hash text NOT NULL,
 archive_path text NOT NULL, checkpoint bigint NOT NULL DEFAULT 0, accepted bigint NOT NULL DEFAULT 0,
 rejected bigint NOT NULL DEFAULT 0, state text NOT NULL DEFAULT 'running', error text,
 started_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz, UNIQUE(source_id,file_hash)
);
CREATE TABLE IF NOT EXISTS intelligence.observation (
 source_id text NOT NULL REFERENCES intelligence.source, record_id text NOT NULL, recorded_at timestamptz NOT NULL,
 property_id text NOT NULL, county text NOT NULL, parcel text NOT NULL, effective_at timestamptz NOT NULL,
 kind text NOT NULL, source_url text NOT NULL, match text NOT NULL, deleted boolean NOT NULL, payload jsonb NOT NULL,
 run_id text NOT NULL REFERENCES intelligence.import_run, PRIMARY KEY(source_id,record_id,recorded_at)
);
CREATE INDEX IF NOT EXISTS observation_property ON intelligence.observation(property_id,effective_at);
CREATE INDEX IF NOT EXISTS observation_listing ON intelligence.observation(effective_at) WHERE kind='listing';
CREATE TABLE IF NOT EXISTS intelligence.rejection (
 run_id text NOT NULL REFERENCES intelligence.import_run,line bigint NOT NULL, reason text NOT NULL,
 PRIMARY KEY(run_id,line)
);
CREATE TABLE IF NOT EXISTS intelligence.dirty (property_id text PRIMARY KEY, queued_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS intelligence.property (
 id text PRIMARY KEY, county text NOT NULL, parcel text NOT NULL, address text,
 location geometry(Point,4326), disposition text NOT NULL, tax_priority smallint NOT NULL DEFAULT 0,
 ownership_type text NOT NULL DEFAULT 'unknown', source_ids text[] NOT NULL, projection jsonb NOT NULL,
 aggregate_allowed boolean NOT NULL DEFAULT false, details_allowed boolean NOT NULL DEFAULT false,
 evaluated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(county,parcel)
);
CREATE INDEX IF NOT EXISTS property_map ON intelligence.property USING gist(location);
CREATE INDEX IF NOT EXISTS property_search ON intelligence.property(county,disposition,tax_priority DESC,id);
CREATE INDEX IF NOT EXISTS property_owner ON intelligence.property(ownership_type,county,id);
CREATE INDEX IF NOT EXISTS property_sources ON intelligence.property USING gin(source_ids);
CREATE TABLE IF NOT EXISTS intelligence.summary (
 id text PRIMARY KEY,payload jsonb NOT NULL,computed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS intelligence.request_ledger (
 source_id text NOT NULL REFERENCES intelligence.source, at timestamptz NOT NULL DEFAULT now(), bytes bigint NOT NULL DEFAULT 0,
 cost numeric NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS request_budget ON intelligence.request_ledger(source_id,at);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS property_rank ON intelligence.property(disposition,tax_priority DESC,id) WHERE details_allowed;
CREATE INDEX IF NOT EXISTS property_all_rank ON intelligence.property(tax_priority DESC,id) WHERE details_allowed;
CREATE INDEX IF NOT EXISTS property_address ON intelligence.property USING gin(address gin_trgm_ops);
CREATE TABLE IF NOT EXISTS intelligence.map_cell (
 lat double precision NOT NULL,lng double precision NOT NULL,count int NOT NULL,
 computed_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(lat,lng)
);
CREATE TABLE IF NOT EXISTS intelligence.download_checkpoint (
 source_id text PRIMARY KEY REFERENCES intelligence.source,next_url text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE intelligence.source ADD COLUMN IF NOT EXISTS data_as_of timestamptz;
CREATE TABLE IF NOT EXISTS intelligence.policy_revision(id int PRIMARY KEY CHECK(id=1),revision bigint NOT NULL DEFAULT 1);
INSERT INTO intelligence.policy_revision(id) VALUES(1) ON CONFLICT DO NOTHING;
ALTER TABLE intelligence.summary ADD COLUMN IF NOT EXISTS policy_revision bigint NOT NULL DEFAULT 0;
ALTER TABLE intelligence.map_cell ADD COLUMN IF NOT EXISTS policy_revision bigint NOT NULL DEFAULT 0;
-- Suppression-only local replica join. No MLS listing payloads or identity retained.
CREATE TABLE IF NOT EXISTS intelligence.listing_exclusion (
 property_id text PRIMARY KEY, checked_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS intelligence.local_sync (
 id text PRIMARY KEY, checked_at timestamptz NOT NULL, receipt jsonb NOT NULL
);

-- Internal research evidence. These tables are never queried by public DTOs.
CREATE TABLE IF NOT EXISTS intelligence.replica_listing (
 id text PRIMARY KEY, county text NOT NULL, address text NOT NULL, status text NOT NULL,
 closed_on date, listed_on date, property_id text, candidates text[] NOT NULL,
 fingerprint text NOT NULL, first_seen timestamptz NOT NULL, last_seen timestamptz NOT NULL,
 present boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS replica_property ON intelligence.replica_listing(property_id);
CREATE INDEX IF NOT EXISTS replica_review ON intelligence.replica_listing(id) WHERE present AND property_id IS NULL;
CREATE TABLE IF NOT EXISTS intelligence.listing_transition (
 listing_id text NOT NULL, observed_at timestamptz NOT NULL, from_status text,
 to_status text NOT NULL, kind text NOT NULL, gap_hours double precision,
 PRIMARY KEY(listing_id,observed_at)
);
CREATE INDEX IF NOT EXISTS transition_date ON intelligence.listing_transition(observed_at);
CREATE TABLE IF NOT EXISTS intelligence.recent_sale (
 property_id text PRIMARY KEY, closed_on date NOT NULL, checked_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS intelligence.county_enrichment (
 source_id text NOT NULL, record_id text NOT NULL, property_id text,
 fingerprint text NOT NULL, source_date timestamptz, observed_at timestamptz NOT NULL,
 retrieved_at timestamptz NOT NULL, missing_since timestamptz, payload jsonb NOT NULL,
 PRIMARY KEY(source_id,record_id)
);
CREATE INDEX IF NOT EXISTS enrichment_property ON intelligence.county_enrichment(property_id);
CREATE TABLE IF NOT EXISTS intelligence.reviewed_market_exclusion (
 property_id text PRIMARY KEY, checked_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS intelligence.county_feed (
 source_id text PRIMARY KEY,retrieved_at timestamptz NOT NULL,rows int NOT NULL,
 aggregate_allowed boolean NOT NULL DEFAULT false,details_allowed boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS intelligence.property_geography (
 property_id text PRIMARY KEY,city text,postal_code text,source_id text NOT NULL,
 observed_at timestamptz NOT NULL,source_url text NOT NULL
);
CREATE INDEX IF NOT EXISTS geography_postal ON intelligence.property_geography(postal_code,property_id);
CREATE INDEX IF NOT EXISTS geography_city ON intelligence.property_geography(lower(city),property_id);

CREATE INDEX IF NOT EXISTS property_priority_page ON intelligence.property(tax_priority DESC,id);

CREATE TABLE IF NOT EXISTS intelligence.market_checkpoint (
 checked_at timestamptz PRIMARY KEY,
 gap_hours double precision
);

ALTER TABLE intelligence.listing_transition ADD COLUMN IF NOT EXISTS listed_on date;
