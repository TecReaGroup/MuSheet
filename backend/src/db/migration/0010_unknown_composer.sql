-- A blank artist is now stored as 'Unknown' (see composerOrUnknown in contract/api.ts).
update score set composer = 'Unknown' where composer = '';
alter table score alter column composer set default 'Unknown';
