CREATE ROLE clipboard_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA public TO clipboard_worker;
GRANT SELECT (id, content, kind, archived_at) ON public.clipboard_archive TO clipboard_worker;
GRANT SELECT (id, archive_id, execution_key, job_kind, status, finished_at),
  INSERT (archive_id, execution_key, job_kind, status, rules_version, started_at),
  UPDATE (status, model, error_code, finished_at)
ON public.clipboard_ai_runs TO clipboard_worker;
GRANT SELECT (id, run_id), INSERT (run_id, output)
ON public.clipboard_ai_results TO clipboard_worker;

DO $$
DECLARE owner_id uuid;
BEGIN
  SELECT id INTO STRICT owner_id FROM auth.users WHERE raw_app_meta_data->'blog_admin'='true'::jsonb;
  EXECUTE pg_catalog.format(
    'CREATE POLICY clipboard_worker_archive_owner ON public.clipboard_archive FOR SELECT TO clipboard_worker USING (user_id = %L::uuid)',
    owner_id
  );
END;
$$;

CREATE POLICY clipboard_worker_runs_select ON public.clipboard_ai_runs
FOR SELECT TO clipboard_worker USING (job_kind='organize' AND EXISTS (
  SELECT 1 FROM public.clipboard_archive a WHERE a.id=archive_id
));
CREATE POLICY clipboard_worker_runs_insert ON public.clipboard_ai_runs
FOR INSERT TO clipboard_worker WITH CHECK (job_kind='organize' AND status='processing' AND EXISTS (
  SELECT 1 FROM public.clipboard_archive a WHERE a.id=archive_id
));
CREATE POLICY clipboard_worker_runs_update ON public.clipboard_ai_runs
FOR UPDATE TO clipboard_worker USING (job_kind='organize' AND EXISTS (
  SELECT 1 FROM public.clipboard_archive a WHERE a.id=archive_id
)) WITH CHECK (job_kind='organize' AND status IN ('processing','complete','failed') AND EXISTS (
  SELECT 1 FROM public.clipboard_archive a WHERE a.id=archive_id
));
CREATE POLICY clipboard_worker_results_select ON public.clipboard_ai_results
FOR SELECT TO clipboard_worker USING (EXISTS (
  SELECT 1 FROM public.clipboard_ai_runs r WHERE r.id=run_id
));
CREATE POLICY clipboard_worker_results_insert ON public.clipboard_ai_results
FOR INSERT TO clipboard_worker WITH CHECK (EXISTS (
  SELECT 1 FROM public.clipboard_ai_runs r WHERE r.id=run_id AND r.status='processing'
));

CREATE FUNCTION public.claim_clipboard_ai_run(p_archive_id uuid)
RETURNS TABLE(run_id uuid, archive_id uuid, execution_key text, clipboard_content text, clipboard_kind text, clipboard_archived_at timestamptz)
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
WITH candidate AS MATERIALIZED (
  SELECT a.id, a.content, a.kind, a.archived_at
  FROM public.clipboard_archive a
  WHERE (p_archive_id IS NULL OR a.id=p_archive_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.clipboard_ai_runs r
      WHERE r.archive_id=a.id AND r.job_kind='organize' AND r.execution_key=a.id::text || ':organize-v1'
    )
  ORDER BY a.archived_at,a.id LIMIT 1
), claimed AS (
  INSERT INTO public.clipboard_ai_runs (archive_id,execution_key,job_kind,status,rules_version,started_at)
  SELECT c.id,c.id::text || ':organize-v1','organize','processing','organize-v1',now()
  FROM candidate c
  ON CONFLICT DO NOTHING
  RETURNING id,clipboard_ai_runs.archive_id,clipboard_ai_runs.execution_key
)
SELECT i.id,i.archive_id,i.execution_key,c.content,c.kind,c.archived_at
FROM claimed i JOIN candidate c ON c.id=i.archive_id
$$;
REVOKE ALL ON FUNCTION public.claim_clipboard_ai_run(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_clipboard_ai_run(uuid), public.complete_clipboard_ai_run(uuid,jsonb) TO clipboard_worker;
