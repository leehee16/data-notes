SET LOCAL lock_timeout = '3s';

CREATE SCHEMA IF NOT EXISTS clipboard_private;
REVOKE ALL ON SCHEMA clipboard_private FROM PUBLIC, anon, authenticated;

CREATE FUNCTION clipboard_private.notify_n8n_archive_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'n8n_clipboard_archive_insert',
    pg_catalog.json_build_object('archive_id', NEW.id)::text
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION clipboard_private.notify_n8n_archive_insert()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER clipboard_archive_notify_n8n
AFTER INSERT ON public.clipboard_archive
FOR EACH ROW
EXECUTE FUNCTION clipboard_private.notify_n8n_archive_insert();
