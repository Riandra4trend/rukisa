-- ZIP exports of original photos (all, or favorites), built asynchronously by the job worker.
--
-- exports.state:
--   queued → processing → ready → expired       (ready archives expire after the TTL)
--   queued/processing → failed                   (explicit reason; retry creates a new export)
--   processing/ready → invalidated               (a photo inside was deleted: the archive must go)
-- Archives of expired/invalidated exports are deleted by `export.cleanup` jobs.

alter table jobs drop constraint jobs_kind_check;
alter table jobs add constraint jobs_kind_check
  check (kind in ('media.derivatives', 'media.cleanup', 'export.build', 'export.cleanup'));

create table exports (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id),
  requested_by uuid not null references hosts (id),
  scope text not null check (scope in ('all', 'favorites')),
  state text not null default 'queued'
    check (state in ('queued', 'processing', 'ready', 'failed', 'expired', 'invalidated')),
  photo_count integer,
  original_bytes bigint,
  estimated_bytes bigint,
  processed_count integer not null default 0,
  archive_key text unique check (archive_key ~ '^exports/[a-z0-9-]{1,64}/[0-9a-f-]{36}\.zip$'),
  archive_bytes bigint,
  failure_reason text,
  failure_detail text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  heartbeat_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz,
  ended_at timestamptz,
  archive_deleted_at timestamptz,
  check (state <> 'ready' or (archive_key is not null and archive_bytes is not null and expires_at is not null))
);

-- At most one export per event and scope being prepared at a time (repeat requests reuse it).
create unique index exports_one_active_idx on exports (event_id, scope) where state in ('queued', 'processing');
create index exports_event_idx on exports (event_id, created_at desc);

-- Snapshot of exactly which originals an archive contains (taken when processing starts).
create table export_items (
  export_id uuid not null references exports (id) on delete cascade,
  media_id uuid not null references media (id),
  position integer not null,
  entry_name text not null,
  primary key (export_id, media_id)
);
create unique index export_items_entry_name_idx on export_items (export_id, lower(entry_name));
create index export_items_media_idx on export_items (media_id);
