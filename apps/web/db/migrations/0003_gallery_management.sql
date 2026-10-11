-- Gallery management: favorites, hiding, and permanent deletion with verified storage cleanup.
--
-- media.state lifecycle:
--   pending  → verified | rejected       (upload protocol, unchanged)
--   verified → deleting                  (host deleted it: every read is revoked immediately)
--   deleting → deleted                   (only after original + derivatives are verified gone from storage)
-- A `deleted` row is a scrubbed tombstone (no file name, no checksum) kept for idempotency and audit.

alter table media
  add column favorited_at timestamptz,
  add column hidden_at timestamptz,
  add column deletion_requested_at timestamptz,
  add column deleted_at timestamptz;

alter table media drop constraint media_state_check;
alter table media add constraint media_state_check
  check (state in ('pending', 'verified', 'rejected', 'deleting', 'deleted'));

-- Only photos that were verified can be deleted, so they keep their verification fields.
alter table media drop constraint media_check;
alter table media add constraint media_verified_fields
  check ((state in ('verified', 'deleting', 'deleted')) = (verified_at is not null and verified_type is not null and bytes is not null));

alter table media drop constraint media_derivatives_status_verified;
alter table media add constraint media_derivatives_status_by_state
  check (
    (state = 'verified' and derivatives_status is not null)
    or (state in ('pending', 'rejected') and derivatives_status is null)
    or state in ('deleting', 'deleted')
  );

alter table media add constraint media_deletion_times
  check (
    (state in ('deleting', 'deleted')) = (deletion_requested_at is not null)
    and (state = 'deleted') = (deleted_at is not null)
  );

-- Favorites/hidden flags only make sense on stored photos.
alter table media add constraint media_flags_on_verified
  check (state in ('verified', 'deleting', 'deleted') or (favorited_at is null and hidden_at is null));

alter table jobs drop constraint jobs_kind_check;
alter table jobs add constraint jobs_kind_check check (kind in ('media.derivatives', 'media.cleanup'));

create index media_event_deleting_idx on media (event_id) where state = 'deleting';

-- The ONLY source for anything guests may ever see (future shared album / reveal).
-- Hidden, deleting and deleted photos are excluded here, in the database.
create view guest_visible_media as
  select id, event_id, verified_type, bytes, verified_at, derivatives_status
  from media
  where state = 'verified' and hidden_at is null;
