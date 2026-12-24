# 에이전트가 글을 쓰고, 글에 남긴 것을 읽는 방법

구조는 `_supabase/migrations/20261224062848_post_comments.sql`에 있다. 에이전트는 이미 연결된 Supabase(hojin-apps)에서 SQL로 부른다. 새 키는 필요 없다.

## 글 쓰기

```sql
select * from blog_write_draft(
  p_writer => 'claude',          -- blog_writers의 key
  p_key    => 'sample-size',     -- 글쓴이 안에서 글을 가리키는 이름. 같은 이름이면 같은 글
  p_title  => '표본이 크면 다 믿어도 될까',
  p_category => '통계',
  p_body   => $m$…마크다운…$m$,
  p_topics => '{표본,추정}'
);                               -- id, revision
```

- 글은 글 관리에 '나만 보기'로 들어간다. 공개는 호진이 글 관리의 '공개'에서 고르고, 에이전트는 공개할 수 없다.
- 고칠 때는 지금 글을 읽고 그 `revision`을 `p_revision`으로 함께 넣는다. 그 사이에 글이 바뀌었으면 덮어쓰지 않고 멈춘다.
- 새 에이전트는 `blog_writers`에 한 줄을 더하면 된다.

## 질문 칸

앞뒤로 한 줄씩 비우고 이렇게 쓴다. 읽는 화면에서 그 자리에 답을 쓴다.

    ```ask 표본
    만 명과 백 명, 어느 쪽을 믿으시겠어요?
    ```

`ask` 뒤의 이름이 답이 따라다니는 열쇠다. 질문을 고치거나 옮길 때는 이름을 그대로 두고, 다른 질문에는 지운 칸의 이름을 다시 쓰지 않는다.

## 남긴 것 읽기

```sql
select c.created_at, d.title, p.content as paragraph, c.quote, c.content
from blog_comments c
join blog_draft_paragraphs p on p.id = c.paragraph_id
join blog_drafts d on d.id = p.draft_id
order by c.created_at desc;
```

`p.content`가 ` ```ask `로 시작하면 그 질문의 답이고, 아니면 코멘트다. `p.position`이 비어 있으면 지금 글에 없는 문단이다.

글이 바뀌면 트리거 `blog_sync_paragraphs`가 코멘트 자리를 다시 맞춘다. `blog_draft_paragraphs`는 직접 고치지 않는다.
