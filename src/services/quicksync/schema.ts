/** QuickSync tables. Inlined (not a .sql file) so it survives the esbuild/Vercel bundle. */
export const QUICKSYNC_SCHEMA = `
CREATE TABLE IF NOT EXISTS qs_connections (
  id text PRIMARY KEY,
  platform text NOT NULL,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS qs_entity_mappings (
  connection_id text NOT NULL REFERENCES qs_connections(id) ON DELETE CASCADE,
  internal_id text NOT NULL,
  external_id text NOT NULL,
  last_quantity integer,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (connection_id, internal_id)
);
CREATE TABLE IF NOT EXISTS qs_sync_jobs (
  id text PRIMARY KEY,
  platform text NOT NULL,
  direction text NOT NULL,
  status text NOT NULL,
  processed_items integer NOT NULL DEFAULT 0,
  failed_items integer NOT NULL DEFAULT 0,
  error_summary text,
  requested_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS qs_sync_conflicts (
  id text PRIMARY KEY,
  connection_id text NOT NULL REFERENCES qs_connections(id) ON DELETE CASCADE,
  internal_id text NOT NULL,
  sku text NOT NULL,
  internal_value integer NOT NULL,
  external_value integer NOT NULL,
  status text NOT NULL DEFAULT 'open',
  resolution text,
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS qs_conflicts_open_idx
  ON qs_sync_conflicts(connection_id, internal_id) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS qs_seller_credentials (
  seller_id text NOT NULL,
  platform text NOT NULL,
  config_json text NOT NULL DEFAULT '{}',
  secrets_enc text NOT NULL,
  key_hints_json text NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (seller_id, platform)
);
ALTER TABLE qs_connections ADD COLUMN IF NOT EXISTS seller_id text;
ALTER TABLE qs_sync_jobs ADD COLUMN IF NOT EXISTS seller_id text;
`;
