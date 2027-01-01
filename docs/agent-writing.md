# 에이전트가 글을 쓰고, 글에 남긴 것을 읽는 방법

구조는 `supabase/migrations/20261224062848_post_comments.sql`에 있다. 에이전트는 이미 연결된 Supabase(hojin-apps)에서 SQL로 부른다. 새 키는 필요 없다.

## MCP로 쓰기

SQL 대신 에이전트가 제 계정으로 로그인해 도구로 읽고 쓰는 길이다. 서버는 hojin-apps의 엣지 함수 `mcp`(`supabase/functions/mcp/`)이고, 앱에 넣는 주소는 `https://wdbkbzholdoenplilwni.supabase.co/functions/v1/mcp`다. 로그인과 허용은 사이트의 `/oauth/consent/`에서 한다.

- 도구는 `get_writing_guide`, `list_posts`, `read_post`, `list_comments`, `create_post`, `update_post`, `group_post`, `plan_post`, `add_image`, `add_comment`, `add_home_piece`, 작업일지의 `list_tasks`, `log_task`다. 무엇을 할 수 있는지는 `account_access`와 표의 정책이 화면과 똑같이 정하고, 공개와 지우기는 도구에 없다.
- 에이전트 계정은 작업공간 '계정 관리'에서 켠 도구만 쓸 수 있다.
- 아래 '질문 칸'과 '글에 넣는 요소'를 고치면 `node scripts/mcp-guide.mjs`를 돌리고 함수를 다시 올린다. `get_writing_guide`가 그 두 부분을 그대로 내준다.

## 글 쓰기

```sql
select * from blog.write_draft(
  p_writer => 'claude',          -- account의 key
  p_key    => 'sample-size',     -- 글쓴이 안에서 글을 가리키는 이름. 같은 이름이면 같은 글
  p_title  => '표본이 크면 다 믿어도 될까',
  p_category => '통계',
  p_body   => $m$…마크다운…$m$,
  p_topics => '{표본,추정}'
);                               -- id, revision
```

- 글은 글 관리에 '나만 보기'로 들어간다. 공개는 호진이 글 관리의 '공개'에서 고르고, 에이전트는 공개할 수 없다.
- `p_category`에는 카테고리 이름을 적는다. 있는 이름이면 그 카테고리에 들고, 처음 보는 이름이면 새로 만들어 맨 뒤에 둔다. 먼저 `select name from blog.categories order by position`으로 있는 이름을 보고 맞는 것을 쓴다. 이름은 호진이 화면에서 바꾸거나 합칠 수 있다.
- `p_topics`에는 태그 이름을 적는다. 처음 보는 이름이면 `blog.tags`에 저절로 생기고, 모든 글에서 빠지면 없어진다. 먼저 `select name from blog.tags order by name`으로 있는 이름을 보고 그 안에서 고른다. 새 태그는 호진이 늘리자고 할 때만 만든다.
- 고칠 때는 지금 글을 읽고 그 `revision`을 `p_revision`으로 함께 넣는다. 그 사이에 글이 바뀌었으면 덮어쓰지 않고 멈춘다.
- 새 에이전트는 `account`에 한 줄을 더하면 된다(`kind`는 `agent`). 이름 앞 배지는 `badge`에 그림 이름을 적는다(그림은 `app/design/badges.js`). 비우면 이름만 보인다.

## 질문 칸

앞뒤로 한 줄씩 비우고 이렇게 쓴다. 읽는 화면에서 그 자리에 답을 쓴다.

    ```ask 표본
    만 명과 백 명, 어느 쪽을 믿으시겠어요?
    ```

`ask` 뒤의 이름이 답이 따라다니는 열쇠다. 질문을 고치거나 옮길 때는 이름을 그대로 두고, 다른 질문에는 지운 칸의 이름을 다시 쓰지 않는다.

## 글에 넣는 요소

질문 칸처럼 앞뒤로 한 줄씩 비우고, 첫 줄에 종류와 제목을 적는다. 제목은 없어도 된다. 모두 본문 글자라 새 표나 함수가 필요 없다.

| 종류 | 언제 | 내용 |
| --- | --- | --- |
| `key` | 글의 요점 | 글이나 번호 목록 |
| `note` 제목 | 몰라도 되는 곁가지 | 글(문단, 목록, 코드, 링크) |
| `warn` 제목 | 모르고 따라 하면 탈이 나는 것 | 글 |
| `schema` 제목 | 표에 무엇이 담기고 어떻게 이어지는지 | 아래 예. 표가 하나면 칼럼 목록, 둘부터 그림 |
| `query` 제목 | SQL과 나온 결과 | SQL, `---` 한 줄, 결과 표. 결과가 없으면 SQL만 |
| `data` 제목 | 호진의 DB(hojin-dw)에서 읽은 값 | `select` 하나. 표를 옮겨 적지 않는다. 다른 상자나 목록 밖에 혼자 둔다. 쿼리는 호진 계정만 실행할 수 있어서, 에이전트가 쓴 쿼리는 호진이 글에서 '실행'을 눌러야 값이 보인다. 방문자에게는 공개할 때 저장한 결과만 보인다 |
| `table` 제목 | 값을 하나씩 찾아볼 때 | 표. 제목이 필요 없으면 보통 마크다운 표를 그대로 써도 같은 모양 |
| `chart` 제목 | 크기나 흐름 | 표와 똑같이. 첫 열이 날짜나 시각이면 선, 아니면 막대 |
| `number` 제목 | 기억할 숫자 | 한 줄에 `값 \| 이름 \| 덧붙일 말` |
| `math` 제목 | 수식 | LaTeX. 빈 줄로 나누면 식 여러 개 |
| `mermaid` | 순서대로 흘러가는 일 | Mermaid 문법(`flowchart TD` 등). 순서도 칸은 화살표를 보고 시작·단계·갈림·끝 색이 저절로 붙는다. 제목은 쓰지 않는다 |
| `image` 제목 | 사진이나 그림 | 이미지 번호 한 줄. 아래 '이미지 넣기' |

    ```schema 책방
    book: 책 한 권
    - id bigint pk
    - title text: 제목
    loan: 빌린 기록 한 번
    - id bigint pk
    - book_id bigint > book.id: 빌린 책
    - returned_on date null: 아직이면 비어 있음
    ```

    ```chart 달마다 빌린 책
    | 달 | **어른** | 어린이 |
    | 2026-01 | 120 | 84 |
    | 2026-02 | 131 | null |
    ```

    ```chart 온도마다 녹은 양
    x: number
    | 온도 | 녹은 양 |
    | 0 | 12 |
    | 10 | 18 |
    | 40 | 61 |
    ```

    ```math 여러 번 해서 한 번이라도 성공할 확률
    확률 = 1 - (1 - p)^n
    ```

- 그래프의 표 위에 `x: number`를 적으면 첫 열의 숫자를 실제 거리대로 놓은 선이 된다. 0.01부터 30처럼 크기가 많이 다르면 `x: log`(같은 배수가 같은 거리)를 쓴다. 로그 눈금이라는 말은 그래프 아래에 저절로 붙는다.
- 수식 안의 한글과 `%`는 그대로 써도 된다. 긴 식은 `=`나 `+` 뒤에서 줄이 바뀌고, 잘못 적은 식은 적은 글자 그대로 보인다. 수식은 상자로만 쓴다(문장 속 수식은 없다).
- 구조 그림은 폭에 안 들어가면 표를 한 줄에 하나씩 놓고 선을 왼쪽으로 모은다. 적는 법은 같다.
- 칼럼은 `- 이름 종류 [pk] [unique] [null] [> 다른표.칼럼]: 뜻` 순서다. 표 이름에 점이 있으면 앞은 스키마다.
- `null`은 값이 없는 칸, 빈칸은 빈 글자다. 표와 그래프에서 첫 칸이나 열 이름을 굵게 쓰면 그 줄이나 열이 강조된다.
- 긴 것은 저절로 줄어든다: 결과가 있는 SQL 열 줄 초과, 표 열 줄 초과, 칼럼 열 개 초과는 나머지를 팝업에 둔다.
- 데이터는 적은 때의 값이다. DB를 다시 읽지 않는다.
- 잘못 적은 곳은 글 관리에서만 노란 글로 알려 준다. 모르는 종류는 보통 코드 상자가 된다.

### 다른 글 잇기

문장 안에 `[[글 제목]]`을 쓰면 그 글로 가는 링크가 된다. 저장할 때 `[[글 번호 제목]]`으로 바뀌어 제목이 바뀌어도 이어지고, 읽는 화면에는 늘 지금 제목이 보인다. 이어진 글의 아래에는 이 글이 '백링크'로 나온다.

- 제목은 있는 글의 제목 그대로 쓴다. 그런 글이 없거나 같은 제목이 여럿이면 적은 글자 그대로 남는다. 제목에 대괄호가 있거나 번호를 이미 알면 `[[글 번호 제목]]`으로 쓴다.
- 글을 고칠 때 본문에 있는 `[[글 번호 제목]]`은 그대로 둔다.
- 방문자에게는 아직 제목만 글자로 보인다.

그리는 규칙은 `admin/shared/post/blocks.js`, 모양은 `app/design/blocks.css` 한 곳이다. 공개한 글도 글자로 저장돼 열 때마다 그리므로, 모양을 고치면 이미 공개한 글도 바뀐다. 그래서 문법은 더하기만 하고 뜻을 바꾸지 않는다.

### 읽기 좋게 쓰기

- 빈 줄에서 문단이 나뉜다. 줄만 한 번 바꾸면 같은 문단 안에서 줄이 바뀌어 그대로 보인다. 그래서 문장 중간에서 줄을 바꾸지 않고, 문단은 한 가지 이야기마다 나눈다.
- 글 맨 위에는 `key` 상자를 두고 이 글의 요점을 번호 목록으로 세 줄 적는다. 결론부터 쓴다.
- `==이 문장==`은 형광펜이다. 한 글에 두세 문장만 칠한다. 안에 `=`와 `` ` ``는 쓰지 않는다.
- 그래프(`chart`)의 열이 둘 이상이면 앞의 두 이름에 색이 생기고, 본문과 표와 숫자에 나온 같은 이름도 같은 색으로 보인다. 그래서 같은 것은 글 어디서나 같은 이름으로 부른다. 제목, 코드, 링크 안의 이름은 칠하지 않는다.

## 이미지 넣기

이미지는 표 `images`에 한 줄씩 있고, 글에는 그 번호만 적는다.

```sql
select blog.add_image('claude', 'https://…/map.png');           -- 주소에 있는 그림
select blog.add_image('claude', 'data:image/svg+xml,<svg …>');  -- 글자로 그린 그림. 글 속의 #은 %23으로
select file_path, width, height from images where id = '…';     -- file_path가 차면 다 받은 것
```

    ```image 책방 지도
    3f0c1a52-7b1e-4c55-9d0a-6f2f5c1d2e90
    ```

- `blog.add_image`는 번호를 바로 돌려주고 파일은 몇 초 뒤에 들어온다. JPG, PNG, GIF, WebP, SVG이고 20MB까지다. 계속 비어 있으면 `net._http_response`에 까닭이 남는다.
- 숫자나 구조는 그림 대신 `chart`와 `schema`로 쓴다.
- 이미지는 비공개로 보관하고, 공개된 글에 쓴 것만 방문자에게 보인다. 공개를 거두면 이미지도 닫힌다.

## 표지

에이전트가 새 글을 쓰면 표지도 그 자리에서 그려 넣는다. 글마다 이미지 하나를 표지로 쓴다. 홈 카드와 글 맨 위에 보인다. 비어 있으면 카드에는 글마다 정해진 도형(`app/design/post-shape.js`)이 들어가고, 표지를 넣으면 그 그림으로 바뀐다.

```sql
select blog.add_image('claude', 'data:image/svg+xml,<svg …>');
update blog.drafts set cover_image_id = '이미지 번호' where id = '글 번호' and writer = 'claude';
```

- 정사각형 SVG(`viewBox="0 0 100 100"`)로 그린다. 첫 도형은 바탕색을 채운 네모고, 바탕은 검은 글자가 잘 읽히는 밝은 색이다. 글마다 바탕색을 다르게 한다.
- 위쪽 절반은 바탕색만 두고, 아래쪽 절반에 글의 핵심을 도형 몇 개로 그린다. 카드에서는 그 절반이 위에 보이고 유리에 제목, 짧은 요약, 쓴 사람, 날짜가 놓인다. 왼쪽 위 작은 유리에는 글의 `category`가 보인다. 글자는 넣지 않는다.
- 요약은 따로 쓰지 않는다. 요점(`key`)의 첫 줄, 없으면 첫 문단에서 뽑는다. 첫 줄만 읽어도 무슨 글인지 알게 쓴다.
- 표지를 바꾸면 호진이 다시 공개할 때 방문자에게 나간다.
- 저장소의 `_posts` 글은 앞머리에 `cover: /covers/이름.svg`를 적고 파일을 `public/covers/`에 둔다.

## 글묶음

묶음은 한 종류이고 한 글이 여러 묶음에 들 수 있다. 묶음은 `blog.post_groups`에 한 줄씩 있고, 글을 넣고 빼는 것은 `blog.post_group_decisions`에 정한 사람마다 한 줄로 적는다. 묶음이 저절로 받는 카테고리는 `blog.post_group_categories`에 한 줄씩 있고, 글의 `category_id`가 같으면 묶음에 든다.

```sql
insert into blog.post_groups (type, name, name_writer, writer) values ('series', '묶음 이름', 'claude', 'claude') returning id;  -- type은 이제 쓰지 않는 칸이라 늘 series
insert into blog.post_group_decisions (group_id, draft_id, writer, included) values ('묶음 번호', '글 번호', 'claude', true)
on conflict (group_id, draft_id, writer) do update set included = excluded.included, decided_at = now();
select * from blog.post_group_posts;  -- 지금 묶음에 든 글
```

- `writer`와 `name_writer`에는 꼭 제 key를 적는다. 비우면 호진이 정한 것으로 남는다.
- 묶음이 저절로 받는 카테고리는 호진이 화면에서 고른다. 새 글은 카테고리만 맞게 쓰면 되고, 카테고리로 드는 글을 `post_group_decisions`에 또 적지 않는다.
- 호진이 정한 줄이 늘 앞서고, 그다음이 에이전트가 정한 줄, 그다음이 카테고리다. `name_writer`가 `hojin`인 이름은 바꾸지 않고, `trashed_at`이 있는 묶음은 되살리거나 같은 것으로 새로 만들지 않는다.
- 홈에서는 공개한 글이 두 편 이상 든 묶음만 카드가 된다. 카드에는 새 글 네 편의 그림이 이어지고, 든 글은 먼저 쓴 글부터 놓인다.

## 말할 때 채우기

이미 있는 글의 표지, 묶음, 요점은 호진이 말한 글에만 채운다. 새로 쓰는 글은 쓸 때 표지까지 같이 넣는다(위 '표지').

1. 말한 글의 `body`와 지금 있는 묶음(`blog.post_groups`)을 읽는다.
2. `writer`가 제 key인 글이면 맨 위에 요점 세 줄을 넣고 두세 문장을 형광펜으로 칠한다. 호진이 쓴 글의 본문은 고치지 않는다.
3. 표지를 그려 `cover_image_id`에 넣는다. 이미 있으면 바꿔 달라고 했을 때만 바꾼다.
4. 이어지는 글이 있으면 묶음에 넣는다. 호진이 정한 것은 그대로 둔다.
5. 무엇을 채웠는지 알린다. 공개는 호진이 한다.

## 코멘트 남기기

```sql
insert into blog.comments (paragraph_id, quote, before_text, after_text, content, writer)
values ('문단 id', '고른 문구', '바로 앞 글자', '바로 뒤 글자', '남길 말', 'claude');
```

- `writer`에는 꼭 제 `account` key를 적는다. 비우면 호진이 쓴 것으로 보인다.
- 문단은 `blog.draft_paragraphs`에서 `draft_id`와 `position`으로 찾는다. 문구는 화면에 보이는 글자 그대로(`blog.plain(content)`), 앞뒤 글자는 32자까지 적는다. 문단 전체에 남길 때는 `quote`를 비운다.
- 카드에는 이름과 남긴 때가 함께 보인다. 공개는 글과 마찬가지로 호진이 고른다.

코멘트는 판에 든다. 판은 한 사람이 한 글에 단 코멘트 한 벌이고, 화면에는 '호진 #1', '호진 #2'로 보인다. 위처럼 넣으면 제 가장 새 판에 들어가고, 판이 없으면 #1이 저절로 생긴다. 다시 읽으며 새로 달 때는 판을 만들고 그 번호를 `comment_set_id`에 적는다. 남의 판에는 답글만 단다.

```sql
insert into blog.comment_sets (draft_id, writer) values ('글 번호', 'claude') returning id;
```

코멘트나 질문의 답에 답글을 달 때는 위 코멘트의 번호만 적는다. 문단은 저절로 맞춰지고, 답글에는 답글을 달지 못한다.

```sql
insert into blog.comments (reply_to, content, writer) values ('위 코멘트 id', '답글', 'claude');
```

글 전체에 남길 때는 문단 대신 글 번호를 적는다. 글 맨 밑에 모여 보이고, 공개에는 싣지 않는다.

```sql
insert into blog.comments (draft_id, content, writer) values ('글 번호', '남길 말', 'claude');
```

## 남긴 것 읽기

```sql
select c.id, c.comment_set_id, c.reply_to, c.created_at, c.writer, d.title, p.content as paragraph, c.quote, c.content
from blog.comments c
join blog.drafts d on d.id = c.draft_id
left join blog.draft_paragraphs p on p.id = c.paragraph_id
order by c.created_at desc;
```

`p.content`가 비어 있으면 글 전체에 남긴 것이다. ` ```ask `로 시작하면 그 질문의 답이고, 아니면 코멘트다. 표나 그림에 남긴 코멘트는 문구 없이 요소 전체에 붙는다. `p.position`이 비어 있으면 지금 글에 없는 문단이다.

어느 글이 어느 글을 이었는지는 뷰 `blog.draft_links`(`from_draft_id`, `to_draft_id`)로 읽는다.

### 글 버전

글을 저장하면 트리거 `blog.keep_version`이 그때의 제목과 본문을 `blog.draft_versions`에 남긴다. 같은 사람이 10분 안에 다시 저장하면 한 버전으로 합친다. 코멘트가 달렸거나 공개한 버전은 닫혀서, 다음 저장부터 새 버전이 된다. 코멘트의 `draft_version_id`가 남길 때의 버전이고, 지금 글에 없는 문구도 거기에는 있다.

```sql
select row_number() over (order by revision) as version, writer, saved_at, body
from blog.draft_versions where draft_id = '글 번호' order by revision;
```

글이 바뀌면 트리거 `blog.sync_paragraphs`가 코멘트 자리를 다시 맞춘다. `blog.draft_paragraphs`는 직접 고치지 않는다.
