-- Run before deploying the weekly review changes, then reapply the restore function.
BEGIN;

ALTER TABLE public.user_progress ADD COLUMN IF NOT EXISTS completed_at timestamptz;
-- Legacy rows have no completion event. Their last edit is the best available estimate.
UPDATE public.user_progress SET completed_at = updated_at
WHERE completed IS TRUE AND completed_at IS NULL;

CREATE OR REPLACE FUNCTION public.track_topic_completion()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
    IF NEW.completed IS NOT TRUE THEN
        NEW.completed_at := NULL;
    ELSIF TG_OP = 'INSERT' THEN
        -- Restore can supply the original completion time.
        NEW.completed_at := coalesce(NEW.completed_at, now());
    ELSIF OLD.completed IS NOT TRUE THEN
        NEW.completed_at := now();
    ELSE
        NEW.completed_at := OLD.completed_at;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS track_topic_completion ON public.user_progress;
CREATE TRIGGER track_topic_completion BEFORE INSERT OR UPDATE ON public.user_progress
FOR EACH ROW EXECUTE FUNCTION public.track_topic_completion();

CREATE INDEX IF NOT EXISTS user_progress_weekly_completions
ON public.user_progress (user_id, completed_at) WHERE completed IS TRUE;

CREATE OR REPLACE FUNCTION public.save_weekly_review(p_week_start date, p_topic_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    uid_value uuid := auth.uid();
    affected integer;
BEGIN
    IF uid_value IS NULL OR p_week_start IS NULL OR extract(isodow FROM p_week_start) <> 1
       OR p_topic_ids IS NULL OR cardinality(p_topic_ids) NOT BETWEEN 1 AND 3
       OR cardinality(p_topic_ids) <> (SELECT count(DISTINCT id) FROM unnest(p_topic_ids) AS picked(id)) THEN
        RAISE EXCEPTION 'Invalid weekly review';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(uid_value::text, 0));

    DELETE FROM public.weekly_goals WHERE user_id = uid_value AND week_start = p_week_start;
    IF EXISTS (SELECT 1 FROM public.weekly_goals WHERE user_id = uid_value AND week_start = p_week_start) THEN
        RAISE EXCEPTION 'Could not replace weekly goals';
    END IF;

    UPDATE public.topics SET starred = false
    WHERE user_id = uid_value AND starred IS TRUE AND NOT (id = ANY(p_topic_ids));
    IF EXISTS (SELECT 1 FROM public.topics WHERE user_id = uid_value AND starred IS TRUE
               AND NOT (id = ANY(p_topic_ids))) THEN
        RAISE EXCEPTION 'Could not clear previous focus';
    END IF;

    UPDATE public.topics t SET starred = true
    WHERE t.user_id = uid_value AND t.id = ANY(p_topic_ids)
      AND NOT EXISTS (SELECT 1 FROM public.user_progress p
                      WHERE p.user_id = uid_value AND p.topic_id = t.id AND p.completed IS TRUE);
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected <> cardinality(p_topic_ids) THEN
        RAISE EXCEPTION 'Selected topics are no longer available';
    END IF;

    INSERT INTO public.weekly_goals (user_id, topic_id, week_start)
    SELECT uid_value, id, p_week_start FROM unnest(p_topic_ids) AS picked(id);

    INSERT INTO public.weekly_reviews (user_id, week_start, completed_at)
    VALUES (uid_value, p_week_start, now())
    ON CONFLICT (user_id, week_start) DO UPDATE SET completed_at = excluded.completed_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_weekly_review(date, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_weekly_review(date, uuid[]) TO authenticated;
COMMIT;
