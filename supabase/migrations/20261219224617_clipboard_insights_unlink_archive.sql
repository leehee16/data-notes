create or replace function clipboard_private.save_clipboard_insights(p_rules_version text, p_results jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  r jsonb;
  saved int := 0;
  failed int := 0;
begin
  if jsonb_typeof(p_results) is distinct from 'array' then
    raise exception 'p_results must be a JSON array' using errcode = '22023';
  end if;

  for r in select * from jsonb_array_elements(p_results) loop
    if coalesce((r->>'ok')::boolean, false) is false then
      update public.clipboard_item_insights
        set status = 'failed', error = left(coalesce(r->>'error', 'unknown'), 500), updated_at = now()
        where clipboard_item_id = (r->>'id')::uuid and status = 'processing' and rules_version = p_rules_version;
      failed := failed + found::int;
      continue;
    end if;

    update public.clipboard_item_insights set
      status = 'done',
      source = r->>'source',
      category = r->>'category',
      title = left(nullif(btrim(r->>'title'), ''), 60),
      summary = nullif(btrim(r->>'summary'), ''),
      project = nullif(r->>'project', ''),
      commands = coalesce(array(select jsonb_array_elements_text(coalesce(r->'commands','[]'))), '{}'),
      hosts = coalesce(array(select jsonb_array_elements_text(coalesce(r->'hosts','[]'))), '{}'),
      urls = coalesce(array(select jsonb_array_elements_text(coalesce(r->'urls','[]'))), '{}'),
      people = coalesce(array(select jsonb_array_elements_text(coalesce(r->'people','[]'))), '{}'),
      tags = coalesce(array(select jsonb_array_elements_text(coalesce(r->'tags','[]')) limit 3), '{}'),
      action_text = nullif(btrim(r->>'action_text'), ''),
      depends_on = nullif(btrim(r->>'depends_on'), ''),
      sensitivity = coalesce(r->>'sensitivity', 'none'),
      dedupe_key = nullif(r->>'dedupe_key', ''),
      keep = r->>'keep',
      needs_context = coalesce((r->>'needs_context')::boolean, false),
      confidence = (r->>'confidence')::real,
      raw = r,
      error = null,
      updated_at = now()
    where clipboard_item_id = (r->>'id')::uuid and status = 'processing' and rules_version = p_rules_version;

    if not found then continue; end if;
    saved := saved + 1;
  end loop;

  return jsonb_build_object('saved', saved, 'failed', failed);
end;
$$;

drop trigger if exists clipboard_archive_notify_n8n on public.clipboard_archive;
