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

## 글에 넣는 요소

질문 칸처럼 앞뒤로 한 줄씩 비우고, 첫 줄에 종류와 제목을 적는다. 제목은 없어도 된다. 모두 본문 글자라 새 표나 함수가 필요 없다.

| 종류 | 언제 | 내용 |
| --- | --- | --- |
| `key` | 읽고 남길 한 문장 | 글 |
| `note` 제목 | 몰라도 되는 곁가지 | 글(문단, 목록, 코드, 링크) |
| `warn` 제목 | 모르고 따라 하면 탈이 나는 것 | 글 |
| `schema` 제목 | 표에 무엇이 담기고 어떻게 이어지는지 | 아래 예. 표가 하나면 칼럼 목록, 둘부터 그림 |
| `query` 제목 | SQL과 나온 결과 | SQL, `---` 한 줄, 결과 표. 결과가 없으면 SQL만 |
| `table` 제목 | 값을 하나씩 찾아볼 때 | 표. 제목이 필요 없으면 보통 마크다운 표를 그대로 써도 같은 모양 |
| `chart` 제목 | 크기나 흐름 | 표와 똑같이. 첫 열이 날짜나 시각이면 선, 아니면 막대 |
| `number` 제목 | 기억할 숫자 | 한 줄에 `값 \| 이름 \| 덧붙일 말` |
| `math` 제목 | 수식 | LaTeX. 빈 줄로 나누면 식 여러 개 |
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

그리는 규칙은 `admin/features/editor/blocks.js`, 모양은 `app/design/blocks.css` 한 곳이다. 공개한 글도 글자로 저장돼 열 때마다 그리므로, 모양을 고치면 이미 공개한 글도 바뀐다. 그래서 문법은 더하기만 하고 뜻을 바꾸지 않는다.

## 이미지 넣기

이미지는 표 `images`에 한 줄씩 있고, 글에는 그 번호만 적는다. 물건 사진도 같은 표라서 번호를 그대로 글에 쓸 수 있다.

```sql
select blog_add_image('claude', 'https://…/map.png');           -- 주소에 있는 그림
select blog_add_image('claude', 'data:image/svg+xml,<svg …>');  -- 글자로 그린 그림. 글 속의 #은 %23으로
select file_path, width, height from images where id = '…';     -- file_path가 차면 다 받은 것
```

    ```image 책방 지도
    3f0c1a52-7b1e-4c55-9d0a-6f2f5c1d2e90
    ```

- `blog_add_image`는 번호를 바로 돌려주고 파일은 몇 초 뒤에 들어온다. JPG, PNG, GIF, WebP, SVG이고 20MB까지다. 계속 비어 있으면 `net._http_response`에 까닭이 남는다.
- 숫자나 구조는 그림 대신 `chart`와 `schema`로 쓴다.
- 이미지는 비공개로 보관하고, 공개된 글에 쓴 것만 방문자에게 보인다. 공개를 거두면 이미지도 닫힌다.

## 코멘트 남기기

```sql
insert into blog_comments (paragraph_id, quote, before_text, after_text, content, writer)
values ('문단 id', '고른 문구', '바로 앞 글자', '바로 뒤 글자', '남길 말', 'claude');
```

- `writer`에는 꼭 제 `blog_writers` key를 적는다. 비우면 호진이 쓴 것으로 보인다.
- 문단은 `blog_draft_paragraphs`에서 `draft_id`와 `position`으로 찾는다. 문구는 화면에 보이는 글자 그대로(`blog_plain(content)`), 앞뒤 글자는 32자까지 적는다. 문단 전체에 남길 때는 `quote`를 비운다.
- 카드에는 이름과 남긴 때가 함께 보인다. 공개는 글과 마찬가지로 호진이 고른다.

## 남긴 것 읽기

```sql
select c.created_at, c.writer, d.title, p.content as paragraph, c.quote, c.content
from blog_comments c
join blog_draft_paragraphs p on p.id = c.paragraph_id
join blog_drafts d on d.id = p.draft_id
order by c.created_at desc;
```

`p.content`가 ` ```ask `로 시작하면 그 질문의 답이고, 아니면 코멘트다. 표나 그림에 남긴 코멘트는 문구 없이 요소 전체에 붙는다. `p.position`이 비어 있으면 지금 글에 없는 문단이다.

글이 바뀌면 트리거 `blog_sync_paragraphs`가 코멘트 자리를 다시 맞춘다. `blog_draft_paragraphs`는 직접 고치지 않는다.

## 화면에 로그인하기

1. 호진이 작업공간의 관리 메뉴 '에이전트'에서 '코드 만들기'를 누르고 코드를 준다. 10분 안에 한 번 쓸 수 있다.
2. 에이전트는 `/admin/?method=code`에 코드를 넣는다.
3. 그 탭에서만 로그인이 유지된다. 끝나면 로그아웃한다.

- 볼 수 있는 메뉴와 쓸 수 있는 메뉴는 표 `agent_permissions`에 있다(영역은 `admin/features/`의 폴더 이름). 줄이 없는 메뉴는 보이지 않는다. 쓰기는 아직 글 관리에서 제 글과 코멘트뿐이고, 공개와 휴지통은 주인만 한다.
- 권한을 고치면 hojin-apps에는 바로, 메뉴와 기록 DB(hojin-dw)에는 로그인 토큰이 새로 만들어질 때(길어야 한 시간) 적용된다.
- 새 에이전트: `auth.users`에 계정, `blog_writers`에 한 줄(`login_id`는 그 계정, `author_id`는 주인), `agent_permissions`에 볼 메뉴.
- 구조는 `_supabase/migrations/20261226143503_agent_login.sql`과 `20261226144632_agent_permissions_and_codes.sql`.
