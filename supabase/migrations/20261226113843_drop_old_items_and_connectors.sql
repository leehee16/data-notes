-- 읽는 화면이 없는 옛 물건·커넥터·관제 표 10개, 뷰 1개, 함수 14개를 지운다.
-- 내용과 정의는 작업공간 채널 파일 purchase-flow/backup/ 에 빼 두었다. 빼 둔 뒤 바뀐 줄이 있으면 멈춘다.
do $$
declare r record; h text;
begin
  for r in select * from (values
    ('items','bbe7f355e96bab56b3bf857156f4cf1a'),('item_products','5063cf77887cefddbcd2dbcb0a52a517'),
    ('item_sources','dc9fce64e53e2eec4f2c18c83f3b4723'),('item_source_links','e2e43a8811d3435a55c9a7b792037a44'),
    ('item_events','ee0a8611882bf8aafa594a9782987001'),('item_research','27776dfaeaef4d4896a6e3aa9b712e6e'),
    ('purchase_activities','0946850a16cfcf917d7fd710c3638802'),('connectors','f07a1eaef794520bb50ee5df8c56efe0'),
    ('pipeline_flow_nodes','ebd8bb45c9c04cd47c77be4fbeece634'),('pipeline_flow_edges','7ea0c4de3710b67805597eae1f51d843')) v(t,want)
  loop
    execute format('select md5(string_agg(j, '''' order by j)) from (select to_jsonb(x)::text j from public.%I x) q', r.t) into h;
    if h is distinct from r.want then raise exception 'changed since export: %', r.t; end if;
  end loop;
end $$;

drop view public.item_purchase_summary;
drop table public.item_research, public.item_events, public.item_source_links, public.items, public.item_sources, public.item_products,
           public.purchase_activities, public.connectors, public.pipeline_flow_edges, public.pipeline_flow_nodes;
drop function public.item_set_review(uuid[],text), public.item_ignore(uuid), public.items_owned_mark(), public.items_touch(),
              public.item_import(jsonb), public.item_add(text,text), public.item_accept(uuid[],uuid,text,text,boolean,boolean),
              public.item_size_parse(text,text), public.item_size_guess(uuid,text), public.item_products_size_fill(),
              public.item_events_touch(), public.items_log_event(), public.item_split(uuid,integer), public.monitor_status();
