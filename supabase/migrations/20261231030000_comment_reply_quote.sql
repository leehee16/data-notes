-- 답글이 받은 문구(#429). 코멘트나 답글의 글자를 골라 답글을 쓰면 그 글자를 남긴다.
-- 본문 문구를 담는 quote는 문단에서 자리를 찾는 데 쓰므로 섞지 않고 칸을 따로 둔다.
set local lock_timeout = '5s';

alter table blog.comments
  add column reply_quote text,
  add constraint comments_reply_quote_check check (reply_quote is null or (reply_to is not null and reply_quote <> ''));
comment on column blog.comments.reply_quote is '답글이 받은 문구. 위 코멘트나 그 답글에서 고른 글자. 답글이 아니면 비어 있다';
grant insert (reply_quote) on blog.comments to authenticated;
