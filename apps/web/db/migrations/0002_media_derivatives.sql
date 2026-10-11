-- Display derivatives (thumbnail + preview) generated from verified originals by a background job.
-- Originals are never modified; derivatives live under their own storage keys.

alter table media add column derivatives_status text
  check (derivatives_status in ('pending', 'ready', 'unsupported', 'failed'));

create table media_derivatives (
  media_id uuid not null references media (id),
  kind text not null check (kind in ('thumb', 'preview')),
  storage_key text not null unique,
  content_type text not null,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  bytes integer not null check (bytes > 0),
  created_at timestamptz not null default now(),
  primary key (media_id, kind)
);

-- Minimal persistent job queue. One row per (kind, subject): enqueueing is idempotent.
create table jobs (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('media.derivatives')),
  subject_id uuid not null,
  state text not null default 'queued' check (state in ('queued', 'running', 'done', 'failed')),
  attempts integer not null default 0,
  max_attempts integer not null default 4 check (max_attempts > 0),
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, subject_id)
);
create index jobs_ready_idx on jobs (run_after, id) where state = 'queued';
create index jobs_running_idx on jobs (locked_at) where state = 'running';

-- Backfill: every already-verified original (incl. imported Milestone 1 records) gets a job.
update media set derivatives_status = 'pending' where state = 'verified';
insert into jobs (kind, subject_id)
  select 'media.derivatives', id from media where state = 'verified'
  on conflict (kind, subject_id) do nothing;

alter table media add constraint media_derivatives_status_verified
  check ((state = 'verified') = (derivatives_status is not null));
