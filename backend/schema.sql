CREATE TABLE IF NOT EXISTS schema_migrations(version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS users(id uuid PRIMARY KEY, username text UNIQUE NOT NULL, password_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS worlds(id text PRIMARY KEY, seed text NOT NULL, generator_version text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS players(id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), world_id text NOT NULL REFERENCES worlds(id), state jsonb NOT NULL, revision integer NOT NULL DEFAULT 0, started boolean NOT NULL DEFAULT false, imported_at timestamptz, active_base_id uuid, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,world_id));
CREATE TABLE IF NOT EXISTS player_groups(id uuid PRIMARY KEY, world_id text NOT NULL REFERENCES worlds(id), name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS group_members(group_id uuid REFERENCES player_groups(id), player_id uuid REFERENCES players(id), role text NOT NULL CHECK(role IN ('owner','editor','viewer')), PRIMARY KEY(group_id,player_id));
CREATE TABLE IF NOT EXISTS bases(id uuid PRIMARY KEY, world_id text NOT NULL REFERENCES worlds(id), owner_player_id uuid NOT NULL REFERENCES players(id), group_id uuid REFERENCES player_groups(id), system_id text NOT NULL, planet_key text NOT NULL, data jsonb NOT NULL, revision integer NOT NULL DEFAULT 0, UNIQUE(world_id,system_id,planet_key));
CREATE TABLE IF NOT EXISTS systems(world_id text REFERENCES worlds(id), system_id text, generator_version text NOT NULL, data jsonb NOT NULL, first_seen_by uuid REFERENCES players(id), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(world_id,system_id));
CREATE TABLE IF NOT EXISTS world_salvage(world_id text REFERENCES worlds(id), system_id text, mined_at bigint NOT NULL, player_id uuid NOT NULL REFERENCES players(id), PRIMARY KEY(world_id,system_id));
CREATE TABLE IF NOT EXISTS world_market(world_id text REFERENCES worlds(id), offer_id text, ready_at bigint NOT NULL, PRIMARY KEY(world_id,offer_id));
CREATE TABLE IF NOT EXISTS commands(player_id uuid REFERENCES players(id), request_id uuid, command jsonb NOT NULL, response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(player_id,request_id));
CREATE TABLE IF NOT EXISTS economy_ledger(id bigserial PRIMARY KEY, world_id text REFERENCES worlds(id), player_id uuid REFERENCES players(id), action text NOT NULL, balances_before jsonb NOT NULL, balances_after jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS save_imports(id uuid PRIMARY KEY, player_id uuid REFERENCES players(id), original_state jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS engine_hash text;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='players_active_base_fk') THEN
  ALTER TABLE players ADD CONSTRAINT players_active_base_fk FOREIGN KEY(active_base_id) REFERENCES bases(id) DEFERRABLE INITIALLY DEFERRED;
 END IF;
END $$;
INSERT INTO schema_migrations(version) VALUES(1) ON CONFLICT DO NOTHING;
