-- 예약글: 쓸 글의 제목과 메모(body)를 먼저 적어 둔 것. '글쓰기'를 누르면 false가 되어 보통 글이 된다.
alter table blog.drafts add column is_planned boolean not null default false;
comment on column blog.drafts.is_planned is '예약글이면 true. 쓸 글을 미리 적어 둔 것으로, 글 목록에는 나오지 않고 예약글 탭에만 보인다';
grant select (is_planned), insert (is_planned), update (is_planned) on blog.drafts to authenticated;
