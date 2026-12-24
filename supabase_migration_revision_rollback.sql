-- Emergency rollback only. Use the previous app version. Export a backup first
-- if you want to retain revision history. No changes to original progress or notes.
begin;
drop function if exists public.restore_revision_backup(jsonb);
drop function if exists public.mark_revision(uuid,uuid,boolean);
drop function if exists public.revision_progress(uuid,text,boolean,text,uuid,text);
drop view if exists public.active_revisions;
drop table if exists public.topic_revisions;
commit;
