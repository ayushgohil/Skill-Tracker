-- Search existing Quill notes and attachment names. No persisted search index.
begin;
alter table public.user_progress enable row level security;
alter table public.topic_media enable row level security;

create or replace function public.search_topic_content(p_query text)
returns table(topic_id uuid, source text, excerpt text, match_start integer, match_length integer)
language sql stable security invoker
set search_path = ''
set row_security = on
as $sql$
with accessible as materialized (
    select t.id, t.subject_id
    from public.topics t join public.subjects s on s.id = t.subject_id
    where (select auth.uid()) is not null and btrim(p_query) <> ''
      and (s.user_id = (select auth.uid()) or exists (
          select 1 from public.subject_members m
          where m.subject_id = s.id and m.user_id = (select auth.uid())
      ))
), notes as (
    -- Preserve inline word boundaries and separate Quill paragraphs and lists.
    -- Remove markup before decoding entities, so literal angle brackets remain text.
    -- The lazy first quantifier keeps PostgreSQL from consuming text between two script blocks.
    select a.id, regexp_replace(regexp_replace(regexp_replace(
        regexp_replace(u.notes, '<!--.*?-->', '', 'g'),
        $re$<{1,1}?(script|style|template)\M[^>]*?>.*?</\1\s*>$re$, '', 'gi'),
        $re$</?(p|br|li|div|pre|h[1-6]|blockquote|td|tr)\M[^>]*>$re$, ' ', 'gi'),
        $re$<("[^"]*"|'[^']*'|[^'">])*>$re$, '', 'g') as body
    from accessible a join public.user_progress u on u.topic_id = a.id
    where u.user_id = (select auth.uid()) and u.notes <> ''
), documents as materialized (
    select id, 'note' as kind,
        btrim(regexp_replace(replace(replace(replace(replace(replace(replace(
            body, '&nbsp;', ' '), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'),
            '&#39;', ''''), '&amp;', '&'), '[[:space:] ]+', ' ', 'g')) as body
    from notes
    union all
    select a.id, 'file', f.file_name
    from accessible a join public.topic_media f on f.topic_id = a.id and f.subject_id = a.subject_id
), hits as (
    select *, strpos(lower(body), lower(btrim(p_query))) as pos,
        char_length(btrim(p_query)) as len from documents
)
select distinct id, kind,
    case when kind = 'file' then body else
        case when pos > 45 then '…' else '' end ||
        substr(body, greatest(1, pos - 44), least(44, pos - 1) + len + 60) ||
        case when char_length(body) >= pos + len + 60 then '…' else '' end
    end, case when kind = 'file' then pos - 1 else least(45, pos - 1) end, len
from hits where pos > 0
order by 1, 2, 3, 4, 5;
$sql$;
revoke all on function public.search_topic_content(text) from public, anon;
grant execute on function public.search_topic_content(text) to authenticated;
commit;
