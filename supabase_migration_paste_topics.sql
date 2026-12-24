-- Append a list atomically using the same row policies as ordinary topic inserts.
begin;
alter table public.topics enable row level security;

create or replace function public.paste_topics(
    p_subject_id uuid, p_titles text[], p_depth text
) returns jsonb
language plpgsql security invoker
set search_path = ''
set row_security = on
as $$
declare
    caller uuid := auth.uid();
    next_order integer;
    added jsonb;
begin
    if caller is null or not exists (
        select 1 from public.subjects s where s.id = p_subject_id and (
            s.user_id = caller or exists (
                select 1 from public.subject_members m
                where m.subject_id = s.id and m.user_id = caller
            )
        )
    ) then
        raise exception 'Subject unavailable';
    end if;
    if p_depth is null or p_depth not in ('shallow', 'medium', 'deep') then
        raise exception 'Invalid depth';
    end if;

    -- Serialize simultaneous list submissions for this subject. Re-read after waiting.
    perform pg_advisory_xact_lock(hashtextextended(p_subject_id::text, 0));
    select coalesce(max("order"), -1) + 1 into next_order
    from public.topics where subject_id = p_subject_id;

    with lines as (
        select btrim(regexp_replace(line, '[[:space:]]+', ' ', 'g')) as title, pos
        from unnest(p_titles) with ordinality as input(line, pos)
    ), unique_lines as (
        select distinct on (lower(title)) title, pos
        from lines where title <> ''
        order by lower(title), pos
    ), fresh as (
        select u.title, u.pos from unique_lines u
        where not exists (
            select 1 from public.topics t where t.subject_id = p_subject_id
            and lower(btrim(regexp_replace(t.title, '[[:space:]]+', ' ', 'g'))) = lower(u.title)
        )
    ), inserted as (
        insert into public.topics (subject_id, user_id, title, depth, "order")
        select p_subject_id, caller, title, p_depth,
               next_order + (row_number() over (order by pos) - 1)::integer
        from fresh order by pos
        returning id, subject_id, user_id, title, depth, starred, "order", created_at
    )
    select coalesce(jsonb_agg(i order by i."order"), '[]'::jsonb) into added from inserted i;
    return added;
end;
$$;
revoke all on function public.paste_topics(uuid, text[], text) from public, anon;
grant execute on function public.paste_topics(uuid, text[], text) to authenticated;
commit;
