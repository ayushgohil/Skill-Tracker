-- Deploy before the client. Use existing SELECT and UPDATE policies for both tables.
BEGIN;
CREATE OR REPLACE FUNCTION public.reorder_items(p_kind text, p_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    matches integer;
BEGIN
    IF auth.uid() IS NULL OR p_ids IS NULL OR cardinality(p_ids) = 0
       OR cardinality(p_ids) <> (SELECT count(DISTINCT id) FROM unnest(p_ids) AS items(id)) THEN
        RAISE EXCEPTION 'Expected distinct item IDs';
    END IF;

    IF p_kind = 'topics' THEN
        IF (SELECT count(DISTINCT subject_id) FROM public.topics WHERE id = ANY(p_ids)) <> 1 THEN
            RAISE EXCEPTION 'Topics must belong to one subject';
        END IF;
        UPDATE public.topics AS t SET "order" = (items.pos - 1)::integer
        FROM unnest(p_ids) WITH ORDINALITY AS items(id, pos)
        WHERE t.id = items.id AND t."order" IS DISTINCT FROM items.pos - 1;

        SELECT count(*) INTO matches FROM public.topics t
        JOIN unnest(p_ids) WITH ORDINALITY AS items(id, pos) ON t.id = items.id
        WHERE t."order" = items.pos - 1;
    ELSIF p_kind = 'subjects' THEN
        UPDATE public.subjects AS s SET "order" = (items.pos - 1)::integer
        FROM unnest(p_ids) WITH ORDINALITY AS items(id, pos)
        WHERE s.id = items.id AND s."order" IS DISTINCT FROM items.pos - 1;

        SELECT count(*) INTO matches FROM public.subjects s
        JOIN unnest(p_ids) WITH ORDINALITY AS items(id, pos) ON s.id = items.id
        WHERE s."order" = items.pos - 1;
    ELSE
        RAISE EXCEPTION 'Unknown item type';
    END IF;

    -- RLS can silently skip rows. Never commit a partial reorder.
    IF matches <> cardinality(p_ids) THEN
        RAISE EXCEPTION 'Some items are unavailable or cannot be reordered';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.reorder_items(text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_items(text, uuid[]) TO authenticated;
COMMIT;
