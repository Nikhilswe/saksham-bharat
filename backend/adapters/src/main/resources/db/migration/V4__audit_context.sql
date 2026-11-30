-- Where an app-reported action happened (platform, app version, screen), kept apart from the
-- before/after values. Included in the hash-chained export, which serialises whole rows.
alter table audit_log add column context jsonb not null default '{}';
