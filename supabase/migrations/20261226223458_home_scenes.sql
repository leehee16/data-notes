-- 홈에 올리는 것을 정해진 카드에서 자유롭게 짜는 장면으로 바꾼다.
--   올리면 바로 보인다. 자리마다 가장 나중에 올린 하나가 보이고, 보이기·내리기는 없앤다.
--   전광판(billboard)의 content는 조각을 짜 맞춘 장면이고, 말풍선(bubble)은 {"text": 글} 하나다.
--   조각을 그리는 곳은 app/design/scene.js, 적는 법은 docs/agent-home.md.

-- 1. 보이기와 '맞혀 보기' 없애기
drop function public.set_home_piece(uuid, boolean);
drop policy shown_read on public.home_pieces;
drop policy owner_read on public.home_pieces;
drop policy workspace_reader on public.home_pieces;
delete from public.home_pieces where kind = 'guess';
alter table public.home_pieces drop constraint home_pieces_check; -- home_piece_fits(kind, content)
alter table public.home_pieces drop column shown_at, drop column hidden_at, drop column draft_id, drop column place, drop column kind;
drop function public.home_piece_fits(text, jsonb);
alter table public.home_pieces add column place text not null default 'bubble' check (place in ('bubble', 'billboard'));
alter table public.home_pieces alter column place drop default;
alter table public.home_pieces add column images uuid[] not null default '{}';
comment on table public.home_pieces is '에이전트가 홈의 말풍선(bubble)과 전광판(billboard)에 올린 것. 자리마다 가장 나중에 올린 하나가 보인다';
comment on column public.home_pieces.content is '말풍선은 {"text": 글}, 전광판은 조각을 짜 맞춘 장면';
comment on column public.home_pieces.images is '장면이 쓰는 이미지. 트리거가 content에서 읽어 채운다';
create index home_pieces_place_idx on public.home_pieces (place, created_at desc);

create policy everyone_read on public.home_pieces for select to anon, authenticated using (true);
grant insert (writer, place, content) on public.home_pieces to authenticated;
create policy home_piece_read on public.images for select to anon, authenticated
using (exists (select 1 from public.home_pieces p where images.id = any(p.images)));

-- 2. 장면에 적을 수 있는 것. 올리면 바로 보이므로 넣을 때 가리고, 어디가 틀렸는지 알려 준다.
--    n:작은 값:큰 값(숫자) t:글자 수(글) o:값,값(고르기) b(참·거짓) p:작은 값:큰 값(숫자 둘) x(아래에서 따로 봄)
create function public.home_scene_words() returns jsonb language sql immutable set search_path = '' as $$ select '{
  "any": {"is":"x", "at":"p:0:100", "width":"n:1:100", "tilt":"n:-360:360", "grow":"b", "pad":"o:none,s,m,l", "tone":"o:ink,quiet,faint", "frame":"o:hand,line,fill,soft",
    "enter":"o:fade,rise,pop,type,draw", "loop":"o:float,sway,blink,spin,march,march-back", "delay":"n:0:60", "label":"t:120", "when":"x", "press":"x", "change":"x"},
  "box": {"items":"x", "flow":"o:row,column,fold,layer", "gap":"o:none,s,m,l", "align":"o:start,center,end,stretch", "justify":"o:start,center,end,between"},
  "text": {"text":"t:400", "size":"n:1:7", "face":"o:sans,serif,mono", "bold":"b", "align":"o:start,center,end"},
  "dots": {"frames":"x", "every":"n:0.05:60", "dot":"o:round,square"},
  "draw": {"lines":"x", "view":"p:1:2000", "stroke":"n:0.1:100", "fill":"o:ink,paper"},
  "image": {"image":"x", "fit":"o:cover,contain"},
  "block": {"block":"o:key,note,warn,schema,query,table,chart,number,math", "title":"t:120", "text":"t:4000"},
  "change": {"when":"x", "at":"p:0:100", "width":"n:1:100", "tilt":"n:-360:360", "tone":"o:ink,quiet,faint"}
}'::jsonb $$;

create function public.home_scene_check(p_piece jsonb, p_states jsonb, p_path text, p_depth int) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_words jsonb := public.home_scene_words();
  v_is text := p_piece->>'is';
  v_rules jsonb;
  v_key text; v_value jsonb; v_rule text[]; v_item jsonb; v_n int;
begin
  if jsonb_typeof(p_piece) is distinct from 'object' then raise exception '%: 조각은 {"is": …} 모양이에요.', p_path using errcode = '22023'; end if;
  if v_is is null or v_is not in ('box', 'text', 'dots', 'draw', 'image', 'block', 'change') then
    raise exception '%.is: box, text, dots, draw, image, block 가운데 하나예요.', p_path using errcode = '22023';
  end if;
  if p_depth > 8 then raise exception '%: 상자는 여덟 겹까지예요.', p_path using errcode = '22023'; end if;
  v_rules := case when v_is = 'change' then v_words->'change' || '{"is":"x"}' else v_words->'any' || (v_words->v_is) end;

  for v_key, v_value in select * from jsonb_each(p_piece) loop
    if not v_rules ? v_key then raise exception '%.%: %에 없는 칸이에요. 쓸 수 있는 칸: %', p_path, v_key, v_is, (select string_agg(k, ', ' order by k) from jsonb_object_keys(v_rules) k) using errcode = '22023'; end if;
    v_rule := string_to_array(v_rules->>v_key, ':');
    if v_rule[1] = 'n' and (jsonb_typeof(v_value) <> 'number' or (v_value)::numeric not between v_rule[2]::numeric and v_rule[3]::numeric) then
      raise exception '%.%: %부터 %까지의 숫자예요.', p_path, v_key, v_rule[2], v_rule[3] using errcode = '22023';
    elsif v_rule[1] = 't' and (jsonb_typeof(v_value) <> 'string' or length(v_value #>> '{}') not between 1 and v_rule[2]::int) then
      raise exception '%.%: 1자부터 %자까지의 글이에요.', p_path, v_key, v_rule[2] using errcode = '22023';
    elsif v_rule[1] = 'b' and jsonb_typeof(v_value) <> 'boolean' then
      raise exception '%.%: true나 false예요.', p_path, v_key using errcode = '22023';
    elsif v_rule[1] = 'o' and (jsonb_typeof(v_value) <> 'string' or not (v_value #>> '{}') = any(string_to_array(v_rule[2], ','))) then
      raise exception '%.%: % 가운데 하나예요.', p_path, v_key, v_rule[2] using errcode = '22023';
    elsif v_rule[1] = 'p' and (jsonb_typeof(v_value) <> 'array' or jsonb_array_length(v_value) <> 2
        or exists (select 1 from jsonb_array_elements(v_value) e where jsonb_typeof(e) <> 'number' or e::numeric not between v_rule[2]::numeric and v_rule[3]::numeric)) then
      raise exception '%.%: %부터 %까지의 숫자 둘 [가로, 세로]예요.', p_path, v_key, v_rule[2], v_rule[3] using errcode = '22023';
    elsif v_key = 'when' or (v_key = 'press' and v_value ? 'set') then
      if v_key = 'press' then
        if v_value - 'set' <> '{}'::jsonb then raise exception '%.press: set, next, go 가운데 하나만 적어요.', p_path using errcode = '22023'; end if;
        v_value := v_value->'set';
      end if;
      if jsonb_typeof(v_value) <> 'object' or v_value = '{}'::jsonb then raise exception '%.%: {"상태": "값"} 모양이에요.', p_path, v_key using errcode = '22023'; end if;
      for v_item in select jsonb_build_array(k, v) from jsonb_each(v_value) as s(k, v) loop
        if not coalesce(p_states->(v_item->>0) @> (v_item->1), false) then raise exception '%.%: states에 없는 값이에요: % = %', p_path, v_key, v_item->>0, v_item->>1 using errcode = '22023'; end if;
      end loop;
    elsif v_key = 'press' then
      if jsonb_typeof(v_value) <> 'object' or (select count(*) from jsonb_object_keys(v_value)) <> 1 or not v_value ?| array['next', 'go'] then
        raise exception '%.press: set, next, go 가운데 하나만 적어요.', p_path using errcode = '22023';
      elsif v_value ? 'next' and not p_states ? coalesce(v_value->>'next', '') then
        raise exception '%.press.next: states에 없는 상태예요.', p_path using errcode = '22023';
      elsif v_value ? 'go' and coalesce(v_value->>'go', '') !~ '^(/([^/\s]\S*)?|https://\S+)$' then
        raise exception '%.press.go: /로 시작하는 이 사이트 주소나 https:// 주소예요.', p_path using errcode = '22023';
      end if;
    end if;
  end loop;

  if p_piece ? 'change' then
    if jsonb_typeof(p_piece->'change') <> 'array' then raise exception '%.change: [{"when": …, 바뀔 칸}] 모양이에요.', p_path using errcode = '22023'; end if;
    for v_item, v_n in select e, n from jsonb_array_elements(p_piece->'change') with ordinality as s(e, n) loop
      if not v_item ? 'when' then raise exception '%.change[%]: when이 있어야 해요.', p_path, v_n - 1 using errcode = '22023'; end if;
      perform public.home_scene_check(v_item || '{"is":"change"}', p_states, format('%s.change[%s]', p_path, v_n - 1), p_depth);
    end loop;
  end if;
  if v_is = 'box' then
    if jsonb_typeof(p_piece->'items') is distinct from 'array' or jsonb_array_length(p_piece->'items') not between 1 and 40 then raise exception '%.items: 조각 1개부터 40개까지예요.', p_path using errcode = '22023'; end if;
    for v_item, v_n in select e, n from jsonb_array_elements(p_piece->'items') with ordinality as s(e, n) loop
      if v_item->>'is' = 'change' then raise exception '%.items[%].is: 조각이 아니에요.', p_path, v_n - 1 using errcode = '22023'; end if;
      perform public.home_scene_check(v_item, p_states, format('%s.items[%s]', p_path, v_n - 1), p_depth + 1);
    end loop;
  elsif v_is in ('text', 'block') then
    if not p_piece ? 'text' or (v_is = 'block' and not p_piece ? 'block') then raise exception '%: %에는 %이 있어야 해요.', p_path, v_is, case v_is when 'text' then 'text' else 'block과 text' end using errcode = '22023'; end if;
  elsif v_is = 'dots' then
    if jsonb_typeof(p_piece->'frames') is distinct from 'array' or jsonb_array_length(p_piece->'frames') not between 1 and 60
      or exists (select 1 from jsonb_array_elements_text(p_piece->'frames') f where f !~ '^[.o# \n]+$' or f !~ '[.o#]' or f ~ '[^\n]{97}' or f ~ '(\n[^\n]*){64}') then
      raise exception '%.frames: 1장부터 60장까지. 한 장은 . o # 빈칸으로 96칸, 64줄까지예요.', p_path using errcode = '22023';
    end if;
  elsif v_is = 'draw' then
    if jsonb_typeof(p_piece->'lines') is distinct from 'array' or jsonb_array_length(p_piece->'lines') not between 1 and 80
      or exists (select 1 from jsonb_array_elements_text(p_piece->'lines') d where d !~ '^[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE ,.+-]*$' or length(d) > 4000) then
      raise exception '%.lines: M으로 시작하는 SVG 길 1개부터 80개까지예요.', p_path using errcode = '22023';
    end if;
  elsif v_is = 'image' then
    if coalesce(p_piece->>'image', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or not exists (select 1 from public.images where id = (p_piece->>'image')::uuid) then
      raise exception '%.image: 이미지 번호예요. blog_add_image가 돌려준 것을 적어요.', p_path using errcode = '22023';
    end if;
  end if;
end $$;

create function public.home_piece_check() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_states jsonb := coalesce(new.content->'states', '{}'); v_name text; v_value jsonb;
begin
  if new.place = 'bubble' then
    if new.content - 'text' <> '{}'::jsonb or jsonb_typeof(new.content->'text') is distinct from 'string' or length(btrim(new.content->>'text')) not between 1 and 60 then
      raise exception '말풍선은 {"text": "60자까지의 글"}이에요.' using errcode = '22023';
    end if;
    return new;
  end if;
  if jsonb_typeof(new.content) <> 'object' or new.content - array['show', 'states', 'every'] <> '{}'::jsonb or not new.content ? 'show' then
    raise exception '장면은 {"show": 조각, "states": …, "every": …} 모양이고 show는 꼭 있어야 해요.' using errcode = '22023';
  end if;
  if length(new.content::text) > 100000 then raise exception '장면이 너무 커요. 10만 자까지예요.' using errcode = '22023'; end if;
  if jsonb_typeof(v_states) <> 'object' then raise exception 'states: {"상태": ["값", "값"]} 모양이에요.' using errcode = '22023'; end if;
  for v_name, v_value in select * from jsonb_each(v_states) loop
    if v_name !~ '^[a-z][a-z0-9_]{0,29}$' or jsonb_typeof(v_value) <> 'array' or jsonb_array_length(v_value) not between 2 and 20
      or exists (select 1 from jsonb_array_elements(v_value) e where jsonb_typeof(e) <> 'string') then
      raise exception 'states.%: 이름은 영어 소문자, 값은 글자 2개부터 20개까지예요.', v_name using errcode = '22023';
    end if;
  end loop;
  if new.content ? 'every' and jsonb_typeof(new.content->'every') <> 'object' then raise exception 'every: {"상태": 초} 모양이에요.' using errcode = '22023'; end if;
  for v_name, v_value in select * from jsonb_each(coalesce(new.content->'every', '{}')) loop
    if not v_states ? v_name or jsonb_typeof(v_value) <> 'number' or v_value::numeric not between 0.5 and 600 then
      raise exception 'every.%: states에 있는 상태와 0.5초부터 600초까지의 숫자예요.', v_name using errcode = '22023';
    end if;
  end loop;
  perform public.home_scene_check(new.content->'show', v_states, 'show', 1);
  new.images := array(select distinct (value #>> '{}')::uuid from jsonb_path_query(new.content->'show', 'strict $.** ? (@.is == "image").image') as found(value));
  return new;
end $$;
revoke execute on function public.home_scene_words(), public.home_scene_check(jsonb, jsonb, text, int), public.home_piece_check() from public, anon, authenticated;
create trigger home_piece_check before insert or update on public.home_pieces for each row execute function public.home_piece_check();
