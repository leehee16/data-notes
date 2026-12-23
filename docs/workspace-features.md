# 작업공간 기능 폴더

작업공간 화면은 `admin/features/<기능>/` 폴더에 하나씩 있다. 여러 작업이 동시에 화면을 고쳐도 서로 같은 파일을 건드리지 않게 하려고 나눴다.

## 폴더 하나에 들어가는 것

| 파일 | 하는 일 |
|---|---|
| `index.js` | 등록: `key`(폴더 이름과 같게), `label`(메뉴 이름), `group`(손보는 화면은 `관리`, 보는 화면은 `null`), `order`(메뉴 순서, 겹치지 않게), `href`(주소), `module`(화면 코드를 불러오는 함수), `mount(mod, ctx)` |
| 화면 코드 | `mount`가 돌려주는 `{element, dispose()}`를 만든다. 다시 보일 때 `show()`, 떠날 때 `leave()`를 둘 수 있다 |
| `<기능>.css` | 이 화면에만 쓰는 CSS. 빌드가 `admin/workspace.css` 뒤에 메뉴 순서대로 붙인다 |

`index.js`는 다른 파일을 바로 불러오지 않는다(`module`이 함수). 그래서 빌드와 테스트가 Node에서 등록 정보만 읽을 수 있다.

`ctx`에는 `client`, `owner`, `params`(지금 주소의 쿼리), `hrefOf(key)`(다른 화면 주소), `features`(등록된 기능 목록), `label`이 들어 있다.

## 메뉴

메뉴는 왼쪽 사이드바다(`admin/workspace.js`, `admin/workspace.css`). 대시보드는 아이콘과 선으로 따로 두고, `group`이 `null`인 화면이 `order` 순서로 그 아래에, `관리` 화면이 이름표 아래에 늘어선다. 좁은 화면(860px 이하)에서는 화면 이름이 적힌 버튼으로 서랍을 연다. 패스키 등록·로그아웃은 메뉴 맨 아래에 있다.

## 고르는 동작

- `widgets(mod, ctx)`: 대시보드에 카드를 올린다. `{widgets:[{key, order, name, element, tile?, wide?}], dispose()}`를 돌려준다.
- `persistent: true`: 작업공간을 떠나기 전까지 화면을 남긴다(글 관리).
- `keepBehindPersistent: true`: persistent 화면을 다녀오는 동안 화면을 남긴다(대시보드, 클립보드).
- `reloadOnQuery: true`: 같은 주소에서 쿼리만 바뀌어도 다시 연다(기록 잔디 ↔ 연동 설정).
- `match(url)`: 주소 판별을 직접 할 때(글 관리 `/admin/?view=editor`).
- `teardown(mod)`: 로그아웃할 때 정리(클립보드 실시간 채널).

## 새 화면 붙이기

1. `admin/features/<기능>/index.js`와 화면 코드, CSS를 만든다.
2. 주소가 새로 생기면 `app/<주소>/route.js`를 만든다(다른 화면 라우트처럼 `renderWorkspace('<이름>')`).
3. `npm test`가 key·주소·순서 겹침과 라우트를 확인한다.

`admin/workspace.js`, `admin/workspace.css`, `scripts/admin-assets.mjs`는 고치지 않는다. 이 세 파일을 고쳐야 한다면 틀을 바꾸는 일이라 따로 한 작업으로 한다.

## 공통 부품

토큰과 부품은 `app/design/parts.css`, 만드는 함수는 `app/design/ui.js`에 있다(`admin/workspace.css`가 parts.css를 불러온다). 값의 바탕은 `app/design/tokens.css`의 무채색 토큰이다.

| 토큰 | 값 |
|---|---|
| 상태색 | `--ok`(좋음), `--warn`(주의), `--bad`(나쁨) |
| 분류색 | `--series-green`·`blue`·`violet`·`orange`·`pink`·`teal`·`red`·`slate`(기록 잔디 팔레트) |
| 글자 4단계 | `--type-page`(화면 제목), `--type-body`(본문), `--type-small`(작게), `--type-label`(꼬리표) |
| 입력칸 폭 | `--width-field`(한 줄 입력·고르기 22rem), `--width-field-long`(제목·붙여넣기 36rem). `.ui-page` 안 `.control`에 저절로 걸린다 |
| 폭 | `--width-page`(`--shell-width` 72rem) 하나. `--width-narrow`·`--width-wide`는 같은 값을 가리키는 예전 이름 |
| 선·눌림 | `--line`, `--edge`, `--active-surface`, 카드 모서리 `--radius-card` |

| 부품 | 클래스 / 함수 |
|---|---|
| 화면 틀 | `.ui-page` / `page()` (모든 화면이 같은 폭, `width` 옵션은 남아 있지만 폭이 같다) |
| 동작 버튼(추가·새로고침) | `pageHead(title, {actions, onRefresh})`로 만들고 `head.actions`를 카드 첫 줄 오른쪽 끝에 붙인다(따로 한 줄을 쓰지 않는다). + 버튼은 `addButton(label)`. 화면 이름(h1)은 읽기 프로그램용으로만 남는다. 설명 문구(note)는 쓰지 않는다 |
| 카드 | `.ui-card` / `card(title)` |
| 고르기 칩 | `.ui-chips` `.ui-chip[aria-pressed]` / `chips(items, {selected, onChange})` |
| 상태 글자·점 | `.ui-status[data-tone]`, `.ui-dot` / `status()`, `dot(color)` |
| 안내 문구(저장·실패·되돌리기) | `design/notice.js` `createNotice(화면)` — 로고 옆 말풍선. 성공 초록·실패 빨강·되돌리기 하늘색. 불러오는 중은 `busy()`로 말풍선에 띄우고 끝나면 `clear()`, 빈 목록 같은 상태 글은 화면 안에 둔다 |
| 검색·필터·정렬 한 줄 | `.ui-controls`(`app/design/controls.css`) / `controls(searchBox('○○') 또는 summary(), filter().element, sorter([[값, 글]]).element)` |
| 보기 탭 | `.ui-tabs` `.ui-tab[aria-pressed]` / `chips(…, {tabs:true})` |
| 체크 토글 | `.ui-toggle[aria-pressed]` / `toggle()` |
| 이전·오늘·다음 | `.ui-pager` / `pager()` |

검색·필터·정렬은 모든 화면에서 **[검색] [필터] [정렬] 한 줄**이다. 검색이 없는 화면은 그 자리에 '○건 · 전체'를 둔다. 필터는 줄에 늘어놓지 않고 필터 판 안에 둔다. 검색칸 안내 글은 '○○ 검색'이고, 띄어 쓴 단어가 모두 있으면 찾는다(`admin/search.js`). 정렬은 고르기 하나이고 '최신순'·'오래된순'으로 쓴다. 목록을 바꾸는 보기(휴지통·보관함·분류 탭)는 그 위의 탭 줄에 둔다.

기능 CSS에는 색을 hex로 적지 않는다(`npm test`가 막는다. 그림자의 검정만 예외). 쓰는 토큰이 정의돼 있는지도 테스트가 본다.

### 화면별 부품 바꾸기 (화면마다 따로, 동시에 해도 된다)

자기 폴더 파일만 고친다.

1. 화면 틀을 `page()`로, 추가·새로고침 버튼은 `pageHead`로 만들어 카드 첫 줄 오른쪽 끝에 붙인다(첫 줄이 탭뿐이면 `.ui-card-tabs`).
2. 자체 칩(`items-tabs .chip`, `timeline-chip`, `clipboard-category-chip`, `parcel-views` 등)을 `chips()`로 바꾼다.
3. CSS의 글자 크기를 네 토큰 중 하나로, 카드를 `.ui-card`로 바꾼다.
4. '다시 읽기' 같은 글자 버튼은 `pageHead`의 새로고침 아이콘으로 바꾼다.

## 아직 남은 겹침

- 대시보드 기록 잔디 카드(`dashboard-layout.js`)가 `tracker/activity-tracker.js`의 `recentDays`를 불러온다.
- 택배 추적 화면이 클립보드 CSS(밀어서 보관·되돌리기 줄)를 같이 쓴다.
- `admin/home-tiles.js`는 공개 홈(`app/page.jsx`)도 읽어서 기능 폴더 밖에 둔다.

공통 부품(칩·카드·제목 줄·상태색·글자 단계)을 `app/design/`으로 옮길 때 위 두 겹침(recentDays, 클립보드 줄 CSS)도 공통 부품으로 뺀다.
