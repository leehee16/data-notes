-- 본문의 엔티티 참조(#285). blog.entities(#238, 20261230063218)가 먼저 있어야 한다.
-- 원본은 비공개 레포 hojin-infra의 hojin-apps/sql/blog/entity_refs.sql.
-- 선택할 때만 ((ref:UUID))를 본문에 넣는다. 이름·별칭으로 재연결하지 않는다.
-- 기존 본문 저장, revision 충돌 검사와 버전 복구가 참조에도 그대로 적용된다.

create function blog.entity_token(p_id uuid) returns text
language sql stable strict security invoker set search_path = '' as $$
  select '((ref:' || n.id::text || '))' from blog.entities n
  where n.id = p_id and n.archived_at is null
    and n.owner_id = public.workspace_owner('editor','write')
$$;

-- 본문을 바꾸지 않고 참조 위치를 읽는다. 순번은 한 글 안에서만 유효하다.
create function blog.entity_mentions(p_body text)
returns table(occurrence integer, entity_id uuid)
language plpgsql immutable strict set search_path = '' as $fn$
declare
  line text;
  fence text;
  marker text;
  prose text := '';
  chunk text[];
begin
  if strpos(p_body, '((ref:') = 0 then return; end if;
  occurrence := 0;
  -- 빈 줄과 코드 블록 경계에서 인라인 코드 범위도 끝낸다.
  foreach line in array string_to_array(replace(p_body, E'\r\n', E'\n') || E'\n', E'\n') loop
    line := regexp_replace(line, '^( {0,3}> ?)+', '');
    if fence is not null then
      marker := substring(line from '^ {0,3}(`+|~+)[[:blank:]]*$');
      if starts_with(marker, fence) then fence := null; end if;
      continue;
    end if;
    fence := substring(line from '^ {0,3}(`{3,}|~{3,})');
    if fence is null and line !~ '^(    |\t|[[:blank:]]*$)' then
      prose := prose || line || E'\n';
      continue;
    end if;
    -- 백슬래시 이스케이프, 같은 길이의 백틱으로 둘러싼 코드, 엔티티 순으로 읽는다.
    for chunk in select regexp_matches(prose,
      $re$(?:\\.|(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)|\(\(ref:([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})\)\)){1,1}?$re$, 'g')
    loop
      if chunk[2] is not null then
        occurrence := occurrence + 1;
        entity_id := chunk[2]::uuid;
        return next;
      end if;
    end loop;
    prose := '';
  end loop;
end $fn$;

-- 접근할 수 없는 대상은 위치만 남긴다. 사라진 대상과 권한이 없는 대상을 구분하지 않는다.
create view blog.draft_entity_refs with (security_invoker = true) as
select d.id as draft_id, d.revision, m.occurrence, n.id as entity_id, n.name, n.kind
from blog.drafts d
cross join lateral blog.entity_mentions(d.body) m
left join blog.entities n on n.id = m.entity_id and n.owner_id = d.author_id and n.archived_at is null
where d.trashed_at is null and d.author_id = (select public.workspace_owner('editor','read'));

revoke all on blog.draft_entity_refs from public, anon, authenticated, service_role;
grant select on blog.draft_entity_refs to authenticated;
revoke all on function blog.entity_token(uuid), blog.entity_mentions(text) from public, anon;
grant execute on function blog.entity_token(uuid), blog.entity_mentions(text) to authenticated;

comment on function blog.entity_token(uuid) is '고른 엔티티를 본문에 넣을 글자 ((ref:번호)). 쓸 수 있는 엔티티가 아니면 비어 있다';
comment on function blog.entity_mentions(text) is '본문의 ((ref:번호))를 나온 순서대로. 코드 안의 것은 빼고 읽는다';
comment on view blog.draft_entity_refs is '한 줄 = 글 하나에서 엔티티를 가리킨 자리 하나. 본문에서 바로 읽는다. 휴지통 글은 빠진다';
comment on column blog.draft_entity_refs.draft_id is '글';
comment on column blog.draft_entity_refs.revision is '읽은 글의 판';
comment on column blog.draft_entity_refs.occurrence is '글 안에서 몇 번째 참조인지';
comment on column blog.draft_entity_refs.entity_id is '엔티티 번호. 열 수 없으면(보관, 삭제) 비어 있다';
comment on column blog.draft_entity_refs.name is '지금의 대표 이름';
comment on column blog.draft_entity_refs.kind is '지금의 유형';
