-- Apply after the weekly review migration. Existing policies still govern each write.
BEGIN;
CREATE OR REPLACE FUNCTION public.change_subtopic(
    p_topic_id uuid, p_action text, p_child_id uuid DEFAULT NULL,
    p_completed boolean DEFAULT NULL, p_title text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    actor uuid := auth.uid();
    child public.subtopics%ROWTYPE;
    all_done boolean;
BEGIN
    IF actor IS NULL OR p_topic_id IS NULL THEN
        RAISE EXCEPTION 'Missing user or topic';
    END IF;
    -- Serialize siblings across tabs as well as requests from this client.
    PERFORM pg_advisory_xact_lock(hashtextextended(p_topic_id::text, 0));
    IF NOT EXISTS (SELECT 1 FROM public.topics WHERE id = p_topic_id) THEN
        RAISE EXCEPTION 'Topic unavailable';
    END IF;

    IF p_action = 'add' AND nullif(btrim(p_title), '') IS NOT NULL THEN
        INSERT INTO public.subtopics (user_id, topic_id, title, completed, notes, "order")
        SELECT actor, p_topic_id, btrim(p_title), false, '', coalesce(max(s."order"), -1) + 1
        FROM public.subtopics s WHERE s.topic_id = p_topic_id
        RETURNING * INTO STRICT child;
    ELSIF p_action = 'toggle' AND p_completed IS NOT NULL THEN
        UPDATE public.subtopics SET completed = p_completed
        WHERE id = p_child_id AND topic_id = p_topic_id
        RETURNING * INTO STRICT child;
    ELSIF p_action = 'delete' THEN
        DELETE FROM public.subtopics WHERE id = p_child_id AND topic_id = p_topic_id
        RETURNING * INTO STRICT child;
    ELSE
        RAISE EXCEPTION 'Invalid subtopic change';
    END IF;

    -- Match the children visible in the subject view. With none left, keep the manual state.
    SELECT bool_and(s.completed IS TRUE) INTO all_done
    FROM public.subtopics s WHERE s.topic_id = p_topic_id;

    IF all_done IS NOT NULL THEN
        INSERT INTO public.user_progress AS progress (user_id, topic_id, completed, notes, updated_at)
        VALUES (actor, p_topic_id, all_done, '', now())
        ON CONFLICT (user_id, topic_id) DO UPDATE
        SET completed = excluded.completed, updated_at = excluded.updated_at
        WHERE progress.completed IS DISTINCT FROM excluded.completed;
    END IF;
    RETURN to_jsonb(child);
END;
$$;
REVOKE ALL ON FUNCTION public.change_subtopic(uuid, text, uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_subtopic(uuid, text, uuid, boolean, text) TO authenticated;
COMMIT;
