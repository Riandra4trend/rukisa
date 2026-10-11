-- Hosts: today only the local demo principal (shared access key).
-- Real couple accounts (email login, co-hosts) extend this table in a later milestone.
create table hosts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('demo_shared_key')),
  created_at timestamptz not null default now()
);
create unique index hosts_single_demo_idx on hosts (kind) where kind = 'demo_shared_key';

create table events (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references hosts (id),
  -- Communal QR path segment: contribute-only capability, rotatable.
  capture_code text not null unique check (capture_code ~ '^[a-z0-9-]{6,64}$'),
  partner_one text not null check (char_length(partner_one) between 1 and 60),
  partner_two text not null check (char_length(partner_two) between 1 and 60),
  event_date date not null,
  time_zone text not null check (time_zone in ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura')),
  venue text check (venue is null or char_length(venue) between 1 and 120),
  uploads_enabled boolean not null default true,
  uploads_open_at timestamptz,
  uploads_close_at timestamptz,
  max_photos integer not null default 500 check (max_photos > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (uploads_open_at is null or uploads_close_at is null or uploads_open_at < uploads_close_at)
);
create index events_host_idx on events (host_id, event_date desc);

-- One row per guest upload. Only `verified` rows are stored photos.
create table media (
  id uuid primary key,
  event_id uuid not null references events (id),
  storage_key text not null unique,
  original_name text not null,
  declared_type text not null,
  declared_bytes integer not null check (declared_bytes > 0),
  state text not null check (state in ('pending', 'verified', 'rejected')),
  verified_type text,
  bytes integer,
  sha256 text,
  reject_reason text,
  created_at timestamptz not null,
  upload_expires_at timestamptz not null,
  verified_at timestamptz,
  check ((state = 'verified') = (verified_at is not null and verified_type is not null and bytes is not null))
);
create index media_event_verified_idx on media (event_id, verified_at desc, id) where state = 'verified';
create index media_event_pending_idx on media (event_id, upload_expires_at) where state = 'pending';
