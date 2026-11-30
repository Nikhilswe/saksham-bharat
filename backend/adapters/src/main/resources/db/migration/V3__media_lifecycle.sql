-- Media lifecycle (ADR 0022): link media added after a complaint was created, and record when
-- raw media was deleted (retention after closure, or a DPDP erasure request).

-- Voice details, update requests and proof-of-fix videos belong to a complaint but are not
-- part of what it was created from (complaints.media_ids).
alter table media add column complaint_id uuid references complaints (id);
alter table media add column deleted_at timestamptz;

create index media_by_complaint on media (complaint_id) where complaint_id is not null;
create index media_live_by_owner on media (owner_id) where deleted_at is null;
create index media_live_by_age on media (created_at) where deleted_at is null;
-- "Which complaint uses this media?" for the retention sweep.
create index complaints_media on complaints using gin (media_ids);
