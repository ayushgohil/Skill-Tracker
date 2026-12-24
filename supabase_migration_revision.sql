-- Install after weekly_review, subtopic_progress and restore_function.
-- No progress trigger or backfill. Only clients opting in via revision_progress enroll topics.
begin;
create table if not exists public.topic_revisions (
    user_id uuid not null,
    topic_id uuid not null references public.topics(id) on delete cascade,
    completed_at timestamptz not null,
    zone text not null,
    started_on date not null,
    reviewed date[] not null default '{}',
    version uuid not null default gen_random_uuid(),
    due_on date generated always as (
        case cardinality(reviewed)
            when 0 then started_on + 1
            when 1 then reviewed[1] + 6
            when 2 then reviewed[2] + 23
        end
    ) stored,
    primary key (user_id, topic_id),
    foreign key (user_id, topic_id) references public.user_progress(user_id, topic_id) on delete cascade,
    check (cardinality(reviewed) <= 3 and array_position(reviewed, null) is null)
);
alter table public.topic_revisions enable row level security;
revoke all on public.topic_revisions from public, anon;
grant select, insert, update, delete on public.topic_revisions to authenticated;
drop policy if exists own_schedule on public.topic_revisions;
create policy own_schedule on public.topic_revisions for all to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Hide lost access and stale completions (e.g. an untick on a pre-release client).
create or replace view public.active_revisions with (security_invoker = true) as
select r.* from public.topic_revisions r
join public.user_progress p using (user_id, topic_id)
join public.topics t on t.id = r.topic_id
join public.subjects s on s.id = t.subject_id
where r.user_id = (select auth.uid()) and p.completed and p.completed_at = r.completed_at
and (s.user_id = r.user_id or exists (
    select 1 from public.subject_members m where m.subject_id = s.id and m.user_id = r.user_id
));
revoke all on public.active_revisions from public, anon;
grant select on public.active_revisions to authenticated;

create or replace function public.revision_progress(
    p_topic_id uuid, p_zone text, p_completed boolean default null,
    p_action text default null, p_child_id uuid default null, p_title text default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    actor uuid := auth.uid();
    was_done boolean;
    finished_at timestamptz;
    child jsonb;
begin
    if actor is null or not exists (
        select 1 from public.topics t join public.subjects s on s.id=t.subject_id
        where t.id=p_topic_id and (s.user_id=actor or exists (
            select 1 from public.subject_members m where m.subject_id=s.id and m.user_id=actor
        ))
    ) then raise exception 'Topic unavailable'; end if;

    -- Same lock as change_subtopic; a repeated true is not a fresh completion.
    perform pg_advisory_xact_lock(hashtextextended(p_topic_id::text, 0));
    select completed into was_done from public.user_progress
    where user_id=actor and topic_id=p_topic_id for update;
    if p_action is not null then
        child := public.change_subtopic(p_topic_id,p_action,p_child_id,p_completed,p_title);
    elsif p_completed is not null then
        insert into public.user_progress(user_id,topic_id,completed,updated_at)
        values(actor,p_topic_id,p_completed,now())
        on conflict(user_id,topic_id) do update set completed=excluded.completed, updated_at=now();
    else raise exception 'Missing progress change';
    end if;

    select completed_at into finished_at from public.user_progress
    where user_id=actor and topic_id=p_topic_id and completed;
    if finished_at is null then
        delete from public.topic_revisions where user_id=actor and topic_id=p_topic_id;
    elsif was_done is not true then
        insert into public.topic_revisions(user_id,topic_id,completed_at,zone,started_on)
        values(actor,p_topic_id,finished_at,p_zone,(finished_at at time zone p_zone)::date)
        on conflict(user_id,topic_id) do update set completed_at=excluded.completed_at,
            zone=excluded.zone, started_on=excluded.started_on, reviewed='{}', version=gen_random_uuid();
    end if;
    return child;
end;
$$;

create or replace function public.mark_revision(p_topic_id uuid, p_version uuid, p_undo boolean)
returns public.topic_revisions language plpgsql security invoker set search_path = '' as $$
declare
    item public.topic_revisions;
    today date;
begin
    perform pg_advisory_xact_lock(hashtextextended(p_topic_id::text, 0));
    select r.* into strict item from public.active_revisions r
    where r.topic_id=p_topic_id and r.version=p_version;
    today := (now() at time zone item.zone)::date;
    if p_undo then
        if cardinality(item.reviewed)=0 then raise exception 'Nothing to undo'; end if;
        item.reviewed := item.reviewed[1:cardinality(item.reviewed)-1];
    else
        if item.due_on is null or today < item.due_on then raise exception 'Not due'; end if;
        item.reviewed := array_append(item.reviewed,today);
    end if;
    update public.topic_revisions set reviewed=item.reviewed, version=gen_random_uuid()
    where user_id=auth.uid() and topic_id=p_topic_id and version=p_version
    returning * into strict item;
    return item;
end;
$$;

-- Separate entry point so older clients keep their original restore and rollback is additive.
-- Same transaction and ID mapping as supabase_migration_restore_function.sql.
CREATE OR REPLACE FUNCTION public.restore_revision_backup(p_backup JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_uid          UUID := auth.uid();
    v_key          TEXT;
    v_left         BOOLEAN;
    v_subjects     JSONB;
    v_topics       JSONB;
    v_subtopics    JSONB;
    v_progress     JSONB;
    v_goals        JSONB;
    v_reviews      JSONB;
    v_activity     JSONB;
    v_media        JSONB;
    v_subject_map  JSONB := '{}'::jsonb;
    v_topic_map    JSONB := '{}'::jsonb;
    v_n_subjects   INT := 0;
    v_n_topics     INT := 0;
    v_n_subtopics  INT := 0;
    v_n_progress   INT := 0;
    v_n_goals      INT := 0;
    v_n_reviews    INT := 0;
    v_n_activity   INT := 0;
    v_n_media      INT := 0;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    -- ── Validate the backup before touching anything ─────────────────────
    IF p_backup IS NULL OR jsonb_typeof(p_backup) <> 'object' THEN
        RAISE EXCEPTION 'Backup data is empty or invalid.';
    END IF;

    FOREACH v_key IN ARRAY ARRAY['subjects', 'topics', 'subtopics', 'user_progress',
                                 'weekly_goals', 'weekly_reviews', 'activity_logs', 'topic_media']
    LOOP
        IF p_backup ? v_key AND jsonb_typeof(p_backup -> v_key) NOT IN ('array', 'null') THEN
            RAISE EXCEPTION 'Backup field "%" must be a list.', v_key;
        END IF;
    END LOOP;

    IF jsonb_typeof(p_backup -> 'subjects') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_backup -> 'topics') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Backup file is missing required tables (subjects/topics).';
    END IF;

    v_subjects  := p_backup -> 'subjects';
    v_topics    := p_backup -> 'topics';
    v_subtopics := coalesce(nullif(p_backup -> 'subtopics', 'null'::jsonb), '[]'::jsonb);
    v_progress  := coalesce(nullif(p_backup -> 'user_progress', 'null'::jsonb), '[]'::jsonb);
    v_goals     := coalesce(nullif(p_backup -> 'weekly_goals', 'null'::jsonb), '[]'::jsonb);
    v_reviews   := coalesce(nullif(p_backup -> 'weekly_reviews', 'null'::jsonb), '[]'::jsonb);
    v_activity  := coalesce(nullif(p_backup -> 'activity_logs', 'null'::jsonb), '[]'::jsonb);
    v_media     := coalesce(nullif(p_backup -> 'topic_media', 'null'::jsonb), '[]'::jsonb);

    -- One restore per user at a time (released automatically at commit/rollback).
    PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

    -- ── 1. Wipe this user's data, children before parents ────────────────
    DELETE FROM public.activity_logs  WHERE user_id = v_uid;
    DELETE FROM public.weekly_reviews WHERE user_id = v_uid;
    DELETE FROM public.weekly_goals   WHERE user_id = v_uid;
    DELETE FROM public.topic_media    WHERE user_id = v_uid;
    DELETE FROM public.user_progress  WHERE user_id = v_uid;
    DELETE FROM public.subtopics      WHERE user_id = v_uid;
    DELETE FROM public.topics         WHERE user_id = v_uid;
    DELETE FROM public.subjects       WHERE user_id = v_uid;

    -- Row Level Security turns a delete you are not allowed to do into "0 rows deleted"
    -- instead of an error. Check that everything really went, so a missing delete policy
    -- stops the restore (and rolls it back) instead of leaving duplicates behind.
    FOREACH v_key IN ARRAY ARRAY['activity_logs', 'weekly_reviews', 'weekly_goals', 'topic_media',
                                 'user_progress', 'subtopics', 'topics', 'subjects']
    LOOP
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE user_id = $1)', v_key)
            INTO v_left USING v_uid;
        IF v_left THEN
            RAISE EXCEPTION 'Could not clear your existing % (a delete permission is missing). Nothing was changed.', v_key;
        END IF;
    END LOOP;

    -- ── 2. Subjects ──────────────────────────────────────────────────────
    WITH src AS (
        SELECT s.elem ->> 'id' AS old_id, gen_random_uuid() AS new_id, s.elem, s.ord
        FROM jsonb_array_elements(v_subjects) WITH ORDINALITY AS s(elem, ord)
    ), ins AS (
        INSERT INTO public.subjects (id, user_id, name, color, "order", created_at)
        SELECT new_id,
               v_uid,
               elem ->> 'name',
               coalesce(nullif(elem ->> 'color', ''), '#3b82f6'),
               coalesce(round((elem ->> 'order')::numeric)::int, (ord - 1)::int),
               coalesce((elem ->> 'created_at')::timestamptz, now())
        FROM src
        RETURNING id
    )
    SELECT coalesce(jsonb_object_agg(src.old_id, src.new_id) FILTER (WHERE src.old_id IS NOT NULL), '{}'::jsonb),
           (SELECT count(*) FROM ins)
    INTO v_subject_map, v_n_subjects
    FROM src;

    -- ── 3. Topics (subject must be restored above or still exist) ────────
    WITH src AS (
        SELECT t.elem ->> 'id' AS old_id,
               gen_random_uuid() AS new_id,
               public.restore_resolve_id(v_subject_map, t.elem ->> 'subject_id') AS subject_id,
               t.elem, t.ord
        FROM jsonb_array_elements(v_topics) WITH ORDINALITY AS t(elem, ord)
    ), ok AS (
        SELECT * FROM src
        WHERE EXISTS (SELECT 1 FROM public.subjects s WHERE s.id = src.subject_id)
    ), ins AS (
        INSERT INTO public.topics (id, user_id, subject_id, title, depth, starred, "order", created_at)
        SELECT new_id,
               v_uid,
               subject_id,
               elem ->> 'title',
               coalesce(nullif(elem ->> 'depth', ''), 'shallow'),
               coalesce((elem ->> 'starred')::boolean, false),
               coalesce(round((elem ->> 'order')::numeric)::int, (ord - 1)::int),
               coalesce((elem ->> 'created_at')::timestamptz, now())
        FROM ok
        RETURNING id
    )
    SELECT coalesce(jsonb_object_agg(ok.old_id, ok.new_id) FILTER (WHERE ok.old_id IS NOT NULL), '{}'::jsonb),
           (SELECT count(*) FROM ins)
    INTO v_topic_map, v_n_topics
    FROM ok;

    -- ── 4. Subtopics ─────────────────────────────────────────────────────
    WITH src AS (
        SELECT public.restore_resolve_id(v_topic_map, s.elem ->> 'topic_id') AS topic_id, s.elem
        FROM jsonb_array_elements(v_subtopics) AS s(elem)
    ), ins AS (
        INSERT INTO public.subtopics (id, user_id, topic_id, title, completed, notes, "order", created_at)
        SELECT gen_random_uuid(),
               v_uid,
               topic_id,
               elem ->> 'title',
               coalesce((elem ->> 'completed')::boolean, false),
               coalesce(elem ->> 'notes', ''),
               coalesce(round((elem ->> 'order')::numeric)::int, 0),
               coalesce((elem ->> 'created_at')::timestamptz, now())
        FROM src
        WHERE EXISTS (SELECT 1 FROM public.topics t WHERE t.id = src.topic_id)
        RETURNING id
    )
    SELECT count(*) INTO v_n_subtopics FROM ins;

    -- ── 5. Progress and notes ────────────────────────────────────────────
    WITH src AS (
        SELECT public.restore_resolve_id(v_topic_map, p.elem ->> 'topic_id') AS topic_id, p.elem
        FROM jsonb_array_elements(v_progress) AS p(elem)
    ), ins AS (
        INSERT INTO public.user_progress (id, user_id, topic_id, completed, notes, updated_at, completed_at)
        SELECT gen_random_uuid(),
               v_uid,
               topic_id,
               coalesce((elem ->> 'completed')::boolean, false),
               coalesce(elem ->> 'notes', ''),
               coalesce((elem ->> 'updated_at')::timestamptz, now()),
               coalesce((elem ->> 'completed_at')::timestamptz, (elem ->> 'updated_at')::timestamptz)
        FROM src
        WHERE EXISTS (SELECT 1 FROM public.topics t WHERE t.id = src.topic_id)
        RETURNING id
    )
    SELECT count(*) INTO v_n_progress FROM ins;

    -- Legacy backups carry no schedules. Never infer them from completed_at.
    INSERT INTO public.topic_revisions (user_id,topic_id,completed_at,zone,started_on,reviewed)
    SELECT v_uid, p.topic_id, p.completed_at, r.zone,
           (p.completed_at AT TIME ZONE r.zone)::date, r.reviewed
    FROM jsonb_to_recordset(coalesce(p_backup->'topic_revisions','[]'::jsonb))
         AS r(topic_id text, zone text, reviewed date[])
    JOIN public.user_progress p ON p.user_id=v_uid
        AND p.topic_id=public.restore_resolve_id(v_topic_map, r.topic_id)
    WHERE p.completed AND p.completed_at IS NOT NULL;

    -- ── 6. Weekly goals and reviews ──────────────────────────────────────
    WITH src AS (
        SELECT public.restore_resolve_id(v_topic_map, g.elem ->> 'topic_id') AS topic_id, g.elem
        FROM jsonb_array_elements(v_goals) AS g(elem)
    ), ins AS (
        INSERT INTO public.weekly_goals (id, user_id, topic_id, week_start, created_at)
        SELECT gen_random_uuid(),
               v_uid,
               topic_id,
               (elem ->> 'week_start')::date,
               coalesce((elem ->> 'created_at')::timestamptz, now())
        FROM src
        WHERE EXISTS (SELECT 1 FROM public.topics t WHERE t.id = src.topic_id)
        RETURNING id
    )
    SELECT count(*) INTO v_n_goals FROM ins;

    WITH ins AS (
        INSERT INTO public.weekly_reviews (id, user_id, week_start, completed_at)
        SELECT gen_random_uuid(),
               v_uid,
               (r.elem ->> 'week_start')::date,
               coalesce((r.elem ->> 'completed_at')::timestamptz, now())
        FROM jsonb_array_elements(v_reviews) AS r(elem)
        RETURNING id
    )
    SELECT count(*) INTO v_n_reviews FROM ins;

    -- ── 7. Activity logs (heatmap) ───────────────────────────────────────
    WITH ins AS (
        INSERT INTO public.activity_logs (id, user_id, date, tasks_completed, lifetime_total, created_at, updated_at)
        SELECT gen_random_uuid(),
               v_uid,
               (a.elem ->> 'date')::date,
               coalesce((a.elem ->> 'tasks_completed')::int, 0),
               (a.elem ->> 'lifetime_total')::int,
               coalesce((a.elem ->> 'created_at')::timestamptz, now()),
               coalesce((a.elem ->> 'updated_at')::timestamptz, now())
        FROM jsonb_array_elements(v_activity) AS a(elem)
        RETURNING id
    )
    SELECT count(*) INTO v_n_activity FROM ins;

    -- ── 8. Attachment records (the files themselves stay in Google Drive) ─
    WITH src AS (
        SELECT public.restore_resolve_id(v_topic_map,   m.elem ->> 'topic_id')   AS topic_id,
               public.restore_resolve_id(v_subject_map, m.elem ->> 'subject_id') AS subject_id,
               m.elem
        FROM jsonb_array_elements(v_media) AS m(elem)
    ), ins AS (
        INSERT INTO public.topic_media (id, user_id, topic_id, subject_id, drive_file_id, file_name, mime_type, created_at)
        SELECT gen_random_uuid(),
               v_uid,
               topic_id,
               subject_id,
               elem ->> 'drive_file_id',
               elem ->> 'file_name',
               elem ->> 'mime_type',
               coalesce((elem ->> 'created_at')::timestamptz, now())
        FROM src
        WHERE EXISTS (SELECT 1 FROM public.topics   t WHERE t.id = src.topic_id)
          AND EXISTS (SELECT 1 FROM public.subjects s WHERE s.id = src.subject_id)
        RETURNING id
    )
    SELECT count(*) INTO v_n_media FROM ins;

    -- ── Summary (skipped = rows whose parent no longer exists) ───────────
    RETURN jsonb_build_object(
        'subjects',       v_n_subjects,
        'topics',         v_n_topics,
        'subtopics',      v_n_subtopics,
        'user_progress',  v_n_progress,
        'weekly_goals',   v_n_goals,
        'weekly_reviews', v_n_reviews,
        'activity_logs',  v_n_activity,
        'topic_media',    v_n_media,
        'skipped',        jsonb_build_object(
            'subjects',      jsonb_array_length(v_subjects)  - v_n_subjects,
            'topics',        jsonb_array_length(v_topics)    - v_n_topics,
            'subtopics',     jsonb_array_length(v_subtopics) - v_n_subtopics,
            'user_progress', jsonb_array_length(v_progress)  - v_n_progress,
            'weekly_goals',  jsonb_array_length(v_goals)     - v_n_goals,
            'topic_media',   jsonb_array_length(v_media)     - v_n_media
        )
    );
END;
$$;

revoke all on function public.revision_progress(uuid,text,boolean,text,uuid,text), public.mark_revision(uuid,uuid,boolean), public.restore_revision_backup(jsonb) from public, anon;
grant execute on function public.revision_progress(uuid,text,boolean,text,uuid,text), public.mark_revision(uuid,uuid,boolean), public.restore_revision_backup(jsonb) to authenticated;
commit;
