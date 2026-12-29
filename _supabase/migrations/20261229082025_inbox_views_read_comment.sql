-- 수신함에 '읽음'·'모두 읽음'이 생겨 inbox_views의 줄은 연 때뿐 아니라 읽음을 누른 때도 적는다. 설명만 고친다.
comment on table blog.inbox_views is '작업공간 주인이 수신함의 것을 처음 열었거나 읽음을 누른 때. 한 줄 = 글이나 주문 하나. 줄이 없으면 아직 수신함에 있는 것';
comment on column blog.inbox_views.viewed_at is '처음 열었거나 읽음을 누른 때. 나중에 바뀌어도 그대로 둔다';
