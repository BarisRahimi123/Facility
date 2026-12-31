-- Public feedback intake (Phase 4 of capital projects).
--
-- One function, callable by the service role only, that stores a public
-- comment or question for a project publication. The public API route calls it
-- after it has matched the page token against project_publications.token_hash.
--
-- The rate limit (5 submissions per IP hash per publication per hour, comments
-- and questions counted together) is enforced here, inside one transaction and
-- behind an advisory lock, so a burst of parallel requests cannot slip past a
-- count taken in application code.
--
-- Depends on 20261231210000_capital_projects_grants.sql. Adds no table, no
-- column, and no policy. anon and authenticated get no access to the function.

DO $$
BEGIN
  IF to_regclass('public.project_publications') IS NULL
     OR to_regclass('public.project_feedback') IS NULL
     OR to_regclass('public.project_questions') IS NULL THEN
    RAISE EXCEPTION
      'Public feedback intake migration stopped. Apply 20261231210000_capital_projects_grants.sql first.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.submit_project_public_input(
  p_publication_id UUID,
  p_ip_hash TEXT,
  p_kind TEXT,
  p_text TEXT DEFAULT NULL,
  p_support_level TEXT DEFAULT NULL,
  p_survey_answers JSONB DEFAULT '{}'::jsonb
)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  c_limit CONSTANT INT := 5;
  c_window CONSTANT INTERVAL := INTERVAL '1 hour';
  v_publication public.project_publications%ROWTYPE;
  v_recent INT;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('feedback', 'question') THEN
    RAISE EXCEPTION 'p_kind must be feedback or question' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_ip_hash IS NULL OR length(p_ip_hash) = 0 THEN
    RAISE EXCEPTION 'p_ip_hash is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_publication
  FROM public.project_publications
  WHERE id = p_publication_id;

  -- Intake is open only while the page is published and inside its window.
  IF NOT FOUND
     OR v_publication.status <> 'published'
     OR (v_publication.opens_at IS NOT NULL AND v_publication.opens_at > clock_timestamp())
     OR (v_publication.closes_at IS NOT NULL AND v_publication.closes_at <= clock_timestamp()) THEN
    RETURN 'closed';
  END IF;

  -- Serialises submissions from one network address to one page.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_publication_id::text || ':' || p_ip_hash, 0));

  SELECT
    (SELECT count(*) FROM public.project_feedback f
      WHERE f.publication_id = p_publication_id
        AND f.ip_hash = p_ip_hash
        AND f.created_at > clock_timestamp() - c_window)
    +
    (SELECT count(*) FROM public.project_questions q
      WHERE q.publication_id = p_publication_id
        AND q.ip_hash = p_ip_hash
        AND q.created_at > clock_timestamp() - c_window)
  INTO v_recent;

  IF v_recent >= c_limit THEN
    RETURN 'rate_limited';
  END IF;

  IF p_kind = 'feedback' THEN
    INSERT INTO public.project_feedback (
      district_id, project_id, publication_id,
      support_level, survey_answers, comment_original, ip_hash, created_at
    ) VALUES (
      v_publication.district_id, v_publication.project_id, v_publication.id,
      p_support_level, COALESCE(p_survey_answers, '{}'::jsonb), p_text, p_ip_hash, clock_timestamp()
    );
  ELSE
    INSERT INTO public.project_questions (
      district_id, project_id, publication_id, question_original, ip_hash, created_at
    ) VALUES (
      v_publication.district_id, v_publication.project_id, v_publication.id,
      p_text, p_ip_hash, clock_timestamp()
    );
  END IF;

  RETURN 'accepted';
END;
$$;

COMMENT ON FUNCTION public.submit_project_public_input(UUID, TEXT, TEXT, TEXT, TEXT, JSONB) IS
  'Service role only. Stores one public comment or question for a published project page. Returns accepted, rate_limited (5 per IP hash per publication per hour), or closed.';

-- Supabase grants EXECUTE on new public functions to every API role by default.
REVOKE ALL ON FUNCTION public.submit_project_public_input(UUID, TEXT, TEXT, TEXT, TEXT, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_project_public_input(UUID, TEXT, TEXT, TEXT, TEXT, JSONB)
  TO service_role;
