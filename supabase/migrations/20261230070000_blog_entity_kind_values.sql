-- 엔티티 유형을 영어 값으로 고정한다(#303). 화면에는 한국어로 쓴다.
-- 값 목록은 docs/entity-references.md의 서비스, 사람, 기술, 장소.
alter table blog.entities drop constraint entities_kind_check;
alter table blog.entities add constraint entities_kind_check
  check (kind in ('service', 'person', 'technology', 'place'));
comment on column blog.entities.kind is '유형. service = 서비스, person = 사람, technology = 기술, place = 장소';
