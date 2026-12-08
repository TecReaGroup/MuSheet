update score set last_opened_at = created_at where last_opened_at is null;
alter table score alter column last_opened_at set default now(), alter column last_opened_at set not null;
update setlist set last_opened_at = created_at where last_opened_at is null;
alter table setlist alter column last_opened_at set default now(), alter column last_opened_at set not null;
