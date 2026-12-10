create table pdf_file (
  sha256        text primary key check (sha256 ~ '^[0-9a-f]{64}$'),
  byte_size     integer not null check (byte_size > 0),
  page_count    integer not null check (page_count > 0),
  has_thumbnail boolean not null default false,
  created_at    timestamptz not null default now()
);

-- Every score and setlist lives in one space: a user's id (personal library) or 'team' (shared).
-- Opened and edited times stay null until that action happens; lists fall back to created_at.
create table score (
  id             uuid primary key default gen_random_uuid(),
  space_key      text not null,
  title          text not null check (length(title) > 0),
  -- A blank artist is stored as 'Unknown' (see composerOrUnknown in contract/api.ts).
  composer       text not null default 'Unknown',
  bpm            integer not null default 120 check (bpm between 20 and 300),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz,
  last_opened_at timestamptz
);

create index score_space_idx on score (space_key);
-- Title plus composer, ignoring case, identifies a score within its space.
create unique index score_identity_unique on score (space_key, lower(title), lower(composer));

-- A score may hold several parts with the same name (e.g. two keyboard charts).
create table part (
  id          uuid primary key default gen_random_uuid(),
  score_id    uuid not null references score(id) on delete cascade,
  name        text not null,
  description text not null default '',
  pdf_sha256  text not null references pdf_file(sha256),
  position    integer not null,
  created_at  timestamptz not null default now()
);

create index part_pdf_sha256_idx on part (pdf_sha256);

-- The shared, editable list part names are picked from.
create table part_name (
  name     text primary key,
  position integer not null
);

create unique index part_name_lower_unique on part_name (lower(name));

insert into part_name (name, position) values
  ('Vocal', 0), ('Piano', 1), ('Synth', 2), ('Guitar', 3), ('Bass', 4), ('Drum', 5);

create table annotation_page (
  part_id     uuid not null references part(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  strokes     jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (part_id, page_number)
);

create table setlist (
  id             uuid primary key default gen_random_uuid(),
  space_key      text not null,
  name           text not null check (length(name) > 0),
  description    text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz,
  last_opened_at timestamptz
);

create index setlist_space_idx on setlist (space_key);

create table setlist_item (
  setlist_id uuid not null references setlist(id) on delete cascade,
  score_id   uuid not null references score(id) on delete cascade,
  position   integer not null,
  primary key (setlist_id, score_id)
);

create index setlist_item_score_idx on setlist_item (score_id);

-- Accounts created by root. Root itself has no row: its credentials live in .env.
create table app_user (
  id            uuid primary key default gen_random_uuid(),
  account       text not null check (length(account) between 1 and 40),
  password_hash text not null,
  -- Bumped on password change; session tokens carry it, so older sessions stop validating.
  session_epoch integer not null default 0,
  created_at    timestamptz not null default now()
);

create unique index app_user_account_unique on app_user (lower(account));

-- Keyed by text rather than a foreign key so root ('root') can have an avatar too.
-- No row means the default letter avatar.
create table user_avatar (
  user_id      text primary key,
  preset       text,
  image_sha256 text check (image_sha256 ~ '^[0-9a-f]{64}$'),
  check ((preset is null) <> (image_sha256 is null))
);

create index user_avatar_image_idx on user_avatar (image_sha256);
