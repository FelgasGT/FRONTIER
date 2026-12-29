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
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS catalog_preserved text[] NOT NULL DEFAULT ARRAY[]::text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS human_signal_preserved text[] NOT NULL DEFAULT ARRAY[]::text[];
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='players_active_base_fk') THEN
  ALTER TABLE players ADD CONSTRAINT players_active_base_fk FOREIGN KEY(active_base_id) REFERENCES bases(id) DEFERRABLE INITIALLY DEFERRED;
 END IF;
END $$;
INSERT INTO schema_migrations(version) VALUES(1) ON CONFLICT DO NOTHING;
ALTER TABLE systems ADD COLUMN IF NOT EXISTS first_discovered_by uuid REFERENCES players(id);
ALTER TABLE systems ADD COLUMN IF NOT EXISTS custom_name text;
ALTER TABLE systems ADD COLUMN IF NOT EXISTS named_by_base uuid REFERENCES bases(id);
CREATE INDEX IF NOT EXISTS systems_named_idx ON systems(world_id,system_id) WHERE custom_name IS NOT NULL;
WITH migration AS (
  INSERT INTO schema_migrations(version) VALUES(2) ON CONFLICT DO NOTHING RETURNING version
), arrivals AS (
  SELECT DISTINCT ON (p.world_id, c.response->'state'->>'location')
    p.world_id, c.response->'state'->>'location' AS system_id, c.player_id
  FROM migration, commands c JOIN players p ON p.id=c.player_id
  WHERE c.command->>'type' IN ('jump','route','debug-teleport')
    AND c.response->'state'->>'location' IS NOT NULL
  ORDER BY p.world_id, c.response->'state'->>'location', c.created_at, c.player_id, c.request_id
)
UPDATE systems s SET first_discovered_by=a.player_id
FROM arrivals a
WHERE s.world_id=a.world_id AND s.system_id=a.system_id AND s.first_discovered_by IS NULL;

ALTER TABLE worlds ADD COLUMN IF NOT EXISTS body_catalog_preserved text[] NOT NULL DEFAULT ARRAY[]::text[];

ALTER TABLE worlds ADD COLUMN IF NOT EXISTS ammonia_catalog_preserved text[] NOT NULL DEFAULT ARRAY[]::text[];

ALTER TABLE worlds ADD COLUMN IF NOT EXISTS earthlike_catalog_preserved text[] NOT NULL DEFAULT ARRAY[]::text[];

-- NULL until filled once with the systems a world knew before rogue systems joined generation.
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS rogue_catalog_preserved text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS rogue_worlds_preserved text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS variety_catalog_preserved text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS nebula_catalog_preserved text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS nebula_finds_preserved text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_stages_preserved text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_families_preserved text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_variables_preserved text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_environments_preserved text[];
ALTER TABLE worlds ADD COLUMN IF NOT EXISTS stellar_binaries_preserved text[];

CREATE TABLE IF NOT EXISTS port_markets (
  world_id text NOT NULL REFERENCES worlds(id),
  system_id text NOT NULL,
  inventory jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY(world_id,system_id)
);
CREATE TABLE IF NOT EXISTS economy_prices (
  world_id text NOT NULL REFERENCES worlds(id),
  item_id text NOT NULL,
  base_price integer NOT NULL CHECK (base_price BETWEEN 1 AND 10000),
  PRIMARY KEY(world_id,item_id)
);
CREATE INDEX IF NOT EXISTS bases_system_owners_idx ON bases(world_id,system_id);
CREATE TABLE IF NOT EXISTS social_friendships (
  world_id text NOT NULL REFERENCES worlds(id),
  first_user uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  second_user uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted boolean NOT NULL DEFAULT false,
  PRIMARY KEY(world_id,first_user,second_user),
  CHECK(first_user < second_user),
  CHECK(requested_by IN (first_user,second_user))
);
CREATE INDEX IF NOT EXISTS social_friends_incoming_idx ON social_friendships(world_id,second_user);
CREATE TABLE IF NOT EXISTS social_clans (
  id uuid PRIMARY KEY,
  world_id text NOT NULL REFERENCES worlds(id),
  name text NOT NULL,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(world_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS social_clan_names_idx ON social_clans(world_id,lower(name));
CREATE TABLE IF NOT EXISTS social_clan_members (
  world_id text NOT NULL,
  clan_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(world_id,user_id),
  FOREIGN KEY(world_id,clan_id) REFERENCES social_clans(world_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS social_clan_roster_idx ON social_clan_members(world_id,clan_id);
CREATE TABLE IF NOT EXISTS social_clan_invites (
  world_id text NOT NULL,
  clan_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(world_id,clan_id,user_id),
  FOREIGN KEY(world_id,clan_id) REFERENCES social_clans(world_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS social_clan_invitee_idx ON social_clan_invites(world_id,user_id);

-- Clan bases: roles and permission overrides on members, clan-owned bases, a contribution ledger, and system ownership.
ALTER TABLE social_clan_members ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'member';
ALTER TABLE social_clan_members ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE bases ADD COLUMN IF NOT EXISTS clan_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS bases_one_per_clan_idx ON bases(world_id,clan_id) WHERE clan_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS clan_ledger (
  id bigserial PRIMARY KEY,
  world_id text NOT NULL REFERENCES worlds(id),
  clan_id uuid NOT NULL,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  delta jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS clan_ledger_clan_idx ON clan_ledger(world_id,clan_id,id DESC);
ALTER TABLE systems ADD COLUMN IF NOT EXISTS owner_player_id uuid REFERENCES players(id);
ALTER TABLE systems ADD COLUMN IF NOT EXISTS owner_clan_id uuid;
ALTER TABLE systems ADD COLUMN IF NOT EXISTS claimed_at timestamptz;
-- One founder per system: systems that already hold bases go to the pilot who founded the earliest one.
WITH migration AS (
  INSERT INTO schema_migrations(version) VALUES(3) ON CONFLICT DO NOTHING RETURNING version
), founders AS (
  SELECT DISTINCT ON (b.world_id,b.system_id) b.world_id,b.system_id,b.owner_player_id,f.at
  FROM migration, bases b
  LEFT JOIN LATERAL (
    SELECT min(c.created_at) AS at FROM commands c
    WHERE c.player_id=b.owner_player_id AND c.command->>'type'='base-found' AND c.response->'state'->'home'->>'system'=b.system_id
  ) f ON true
  WHERE b.clan_id IS NULL
  ORDER BY b.world_id,b.system_id,f.at NULLS LAST,b.owner_player_id
)
UPDATE systems s SET owner_player_id=f.owner_player_id,claimed_at=COALESCE(f.at,now())
FROM founders f
WHERE s.world_id=f.world_id AND s.system_id=f.system_id AND s.owner_player_id IS NULL AND s.owner_clan_id IS NULL;

-- Crews and squadrons: friends flying together on the leader's ship (backend/party.cjs).
CREATE TABLE IF NOT EXISTS social_parties (
  id uuid PRIMARY KEY,
  world_id text NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('crew','squad')),
  leader_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  helm_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS social_party_members (
  world_id text NOT NULL,
  party_id uuid NOT NULL REFERENCES social_parties(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(world_id,user_id)
);
CREATE INDEX IF NOT EXISTS social_party_members_party_idx ON social_party_members(party_id);
CREATE TABLE IF NOT EXISTS social_party_invites (
  world_id text NOT NULL,
  from_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('crew','squad')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(world_id,from_id,user_id)
);
CREATE INDEX IF NOT EXISTS social_party_invitee_idx ON social_party_invites(world_id,user_id);
