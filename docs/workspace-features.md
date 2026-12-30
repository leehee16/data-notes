# 작업공간 기능 폴더

작업공간 화면은 `admin/features/<기능>/` 폴더에 하나씩 있다. 여러 작업이 동시에 화면을 고쳐도 서로 같은 파일을 건드리지 않게 하려고 나눴다.

## 폴더 하나에 들어가는 것

| 파일 | 하는 일 |
|---|---|
| `index.js` | 등록: `key`(폴더 이름과 같게), `label`(메뉴 이름), `group`(`관리`, 메뉴 맨 아래 계정 자리는 `계정`, 이름표 없는 화면은 `null`), `top`과 `icon`(맨 위에 아이콘을 달고 따로 두는 화면만), `order`(메뉴 순서, 겹치지 않게), `href`(주소), `module`(화면 코드를 불러오는 함수), `mount(mod, ctx)` |
| 화면 코드 | `mount`가 돌려주는 `{element, dispose()}`를 만든다. 다시 보일 때 `show()`, 떠날 때 `leave()`를 둘 수 있다 |
| `<기능>.css` | 이 화면에만 쓰는 CSS. 빌드가 `admin/workspace.css` 뒤에 메뉴 순서대로 붙인다 |

`index.js`는 다른 파일을 바로 불러오지 않는다(`module`이 함수). 그래서 빌드와 테스트가 Node에서 등록 정보만 읽을 수 있다.

`ctx`에는 `client`, `owner`(보고 있는 작업공간의 주인. 에이전트로 들어와도 주인의 id), `access`(이 화면의 권한: `read` 보기, `write` 제가 만든 것을 더하고 고치기, `manage` 전부. 못 하는 버튼은 감춘다), `params`(지금 주소의 쿼리), `hrefOf(key)`(다른 화면 주소), `features`(이 계정이 볼 수 있는 기능 목록), `label`이 들어 있다.

## 메뉴

메뉴는 왼쪽 사이드바다(`admin/workspace.js`, `admin/workspace.css`). `top` 화면(대시보드, 타임라인)은 아이콘과 선으로 따로 두고, `group`이 `null`인 나머지(클립보드, 물건, 글, 작업일지)가 `order` 순서로 그 아래에, `관리` 화면(프로덕트, 트래커, 통계, 홈 관리, DB 구조)이 이름표 아래에 늘어선다. 좁은 화면(860px 이하)에서는 화면 이름이 적힌 버튼이 아래에 떠 있고, 누르면 메뉴가 아래에서 올라온다. 같은 자리를 다시 누르면 닫힌다. 화면 맨 아래 가운데는 이 버튼 자리라 다른 버튼을 띄우지 않는다. `계정` 화면(계정 관리)과 로그아웃은 메뉴 맨 아래에 있다. 패스키 등록은 계정 관리의 내 계정에 있다(`ctx.passkey`).

## 고르는 동작

- `widgets(mod, ctx)`: 대시보드에 카드를 올린다. `{widgets:[{key, order, name, element, tile?, wide?}], dispose()}`를 돌려준다. 새 카드의 key는 `dashboard-layout.js`의 `valid`에도 적는다. 따로 화면이 없는 카드(Claude 사용량, 발자취)는 대시보드 폴더에 둔다.
- 대시보드 카드 '통합 검색'(`dashboard/search-card.js`)과 '수신함'(`dashboard/inbox-card.js`)은 `view.js`가 올리고, 다른 카드처럼 배치에서 옮기고 숨긴다. 수신함은 저절로 들어왔고 아직 열지 않은 것(다른 이가 쓴 글, 최근 30일의 주문)을 새것부터 네모 칸 안에 쌓는다. 열거나 줄의 '읽음', 제목 옆 '모두 읽음'(안 보이는 것까지 전부)을 누르면 `blog.inbox_views`에 종류(`kind`)와 번호로 한 줄이 생기고, 제목 옆 '보관됨' 팝업(글은 전부)으로 옮겨 간다. 거기서 '수신함으로'를 누르면 그 줄이 지워지고 되돌아온다. 새 종류는 `kind`의 목록과 `inbox-logic.js`에 더한다. 주문은 hojin-dw의 함수 `recent-orders`가 읽어 준다. 주문을 열면 뜨는 팝업(`dashboard/inbox-order.js`)에서 인식·소유·받음을 정하고, 구매 화면과 같은 창구(`purchases/purchases-api.js`)로 적는다.
- 대시보드 카드 '아이폰 알림'(`dashboard/phone-card.js`)은 주인의 로그인에만 올린다. 최근 24시간의 알림을 새것부터 쌓고, 누르면 `blog.inbox_views`에 `kind` `iphone`으로 적는다(누른 지 하루가 지난 줄은 예약 작업 `inbox-iphone-cleanup`이 매시간 비운다). 알림은 hojin-dw의 함수 `iphone-notifications`가 읽어 준다(원본은 `leehee16/hojin-infra`의 `supabase/functions`).
- `menuHint(ctx)`: 메뉴에 알림 점(`data-unread`)을 붙일 때 쓸 말을 읽어 온다(예: 대시보드 수신함 미읽음). 그 화면을 열지 않고 다른 화면에서 들어와도 점을 보이게, 작업공간이 메뉴를 만든 뒤 한 번 부른다. 화면이 열려 있을 때는 `ctx.setMenuHint`로 바로 바꾼다.
- `persistent: true`: 작업공간을 떠나기 전까지 화면을 남긴다(글 관리).
- `keepBehindPersistent: true`: persistent 화면을 다녀오는 동안 화면을 남긴다(대시보드, 클립보드).
- `reloadOnQuery: true`: 같은 주소에서 쿼리만 바뀌어도 다시 연다
- `match(url)`: 기본 경로 비교 외에 다른 주소 판별이 필요할 때.
- `popup: true`: 화면을 바꾸지 않고 보던 화면 위의 공통 팝업으로 연다(메시지). `mount`는 주소의 쿼리를 `ctx.params`로 받고, 쓰던 것이 있으면 `changed()`로 알려 닫기 전에 묻게 한다.
- `teardown(mod)`: 로그아웃할 때 정리(클립보드 실시간 채널).

## 뒤로 가기

규칙은 하나다. 화면 안에서 무엇을 열면 방문 기록이 하나 생기고, 뒤로 가면(휴대폰에서 밀기 포함) 맨 위에 열린 것이 닫힌다. 화면의 '목록으로'·X·취소와 결과가 같다. `admin/back.js`가 맡는다.

| 여는 것 | 뒤로 가면 | 붙이는 법 |
|---|---|---|
| 팝업, 필터 창, 휴대폰 메뉴 | 닫힌다. 쓰던 것이 있으면 X처럼 묻는다 | `design/popup.js`를 쓰면 저절로. 직접 만든 창은 열고 닫을 때 `announcePopup({isOpen, requestClose})` |
| 글 관리의 고르기 | 고르기가 끝난다 | `announcePopup`을 팝업처럼 부른다(`editor/draft-manager.js`) |
| 글 읽기·편집(`?read=`, `?edit=`) | 목록의 보던 탭·쪽·자리 | `editor/post-steps.js` |
| 읽던 글의 글 링크와 백링크 | 앞의 글. '목록으로'는 한 번에 목록까지 간다 | `openNext(주소)`(`editor/post-steps.js`) |
| 화면 안에서 주소가 바뀌는 보기(DB 구조) | 앞의 보기 | `goTo(주소)`와 `popstate` |
| 다른 화면 | 앞의 화면 | 메뉴와 링크는 저절로 |

`history.pushState`는 `admin/back.js` 밖에서 부르지 않는다(`npm test`가 확인한다). 사파리는 손가락으로 누르지 않고 만든 기록을 뒤로 가기에서 건너뛰므로, 기록은 누른 뒤에 만든다.

글 관리에서 글을 보거나 고치는 중에 사이드바의 `글`(`/editor/`)을 누르면 화면의 '목록으로'와 같이 묻고 글 목록으로 돌아간다. 다른 화면에서 `글`을 누를 때도 쓰던 것이 없으면 보던 글이 아니라 목록에서 시작한다(`editor/post-steps.js`).

## 새 화면 붙이기

1. `admin/features/<기능>/index.js`와 화면 코드, CSS를 만든다.
2. 주소가 새로 생기면 `app/<주소>/route.js`를 만든다(다른 화면 라우트처럼 `renderWorkspace('<이름>')`).
3. `npm test`가 key·주소·순서 겹침과 라우트를 확인한다.
4. `account_area`에 key를 더하고 주인의 줄(`manage`)을 넣는다. 다른 계정도 볼 화면이면 그 계정의 줄을 더하고, 읽는 표마다 `workspace_owner('<key>')`가 주인 칸과 같은지 보는 정책을 둔다(고치기는 `workspace_owner('<key>', 'manage')`).

`admin/workspace.js`, `admin/workspace.css`, `scripts/admin-assets.mjs`는 고치지 않는다. 이 세 파일을 고쳐야 한다면 틀을 바꾸는 일이라 따로 한 작업으로 한다.

## 계정과 권한

계정은 표 `account`(한 줄 = 이름이 있는 계정 하나), 권한은 `account_access`(한 줄 = 한 계정이 한 메뉴에서 누구의 자료를 어디까지 다루는지)에 있다. 줄이 없는 메뉴는 보이지 않는다. 권한이 바뀌면 그 계정의 토큰(`app_metadata.access`)도 저절로 바뀐다. 정책과 함수는 `workspace_owner(메뉴, 권한)`으로 묻는다: 이 로그인이 그 메뉴에서 다루는 자료의 주인을 돌려주고, 권한이 모자라면 null이다.

옛 방식(`blog_admin`, `readable_workspace`, 이름 `blog_writers`)도 아직 통한다. 새로 쓰지는 않는다.

'계정 관리'는 계정마다의 권한을 보이고, 에이전트의 메뉴 권한을 꺼짐·보기·쓰기로 바꾸고(`set_account_access`), 비밀번호를 정한다. '모든 화면 보기'는 그 에이전트에게 없는 메뉴를 보기로 넣는다(`add_read_access`). 프로덕트나 물건 보기가 있으면 구매 표를, 물건 보기가 있으면 물건 기록을, 통계 보기가 있으면 방문 기록을 읽는다(`20261229124923_read_all_screens.sql`). 기록 DB 창구 가운데 `recent-orders`, `location-path`, `purchase-orders`는 그 메뉴 보기가 있는 계정도 받는다. 메뉴마다 누가 가질 수 있고 남의 자료를 어디까지 줄 수 있는지는 표 `account_area`에 있고, 클립보드는 사람 계정만 갖는다. 에이전트는 여기서 '계정 추가'(엣지 함수 `account-create`)로 만들고, MCP 도구를 하나씩 켜고 끈다(`set_account_tool`, 도구 목록은 `mcp_tool`). 새 계정은 권한과 도구가 모두 꺼진 채 시작한다. 비밀번호는 엣지 함수 `account-password`가 정하고, 어디에도 남기지 않는다. 이메일과 비밀번호로는 `/admin/?method=email`에서 들어온다.

## 물건, 속성, 기록

'물건'은 가진 물건 하나에서 출발하는 화면이다. 산 기록과 소유는 구매 화면의 창구(`purchases/purchases-api.js`)로 읽고 적는다. 구매 화면은 `/purchases/?order=<주문>`으로 열면 그 주문을 바로 보여 준다.

- 목록은 구분(내구재, 소모품)마다 탭이고, 그 아래에 카테고리마다 물건 수가 많은 셋과 '그 외'로 뜬다. 소유는 줄에서 바로 켜고 끈다. 끈 줄은 탭을 바꿀 때까지 남는다.
- 물건 팝업은 물건(별칭, 소유, 그 물건의 속성) · 기록 · 프로덕트 · 주문 탭이다. 프로덕트명을 누르면 구매 화면의 프로덕트 팝업이 그 위에 열린다(`mountPurchases({only})`).

속성은 정해지지 않은 항목과 내용이다. 내용은 글이거나 파일이고, 항목에 정해 둔 종류나 단위는 없다. hojin-apps의 `purchase`와 `life` 스키마에 있다.

| 표 | 한 줄 |
|---|---|
| `purchase.attributes` | 항목 하나. 이름과 같은 뜻의 다른 이름 |
| `purchase.category_attributes` | 카테고리 하나에서 먼저 뜨는 항목 하나. 아래 갈래에도 이어지고, 카테고리가 빈 글이면 모든 카테고리에서 뜬다 |
| `purchase.product_attribute_values` · `thing_attribute_values` | 프로덕트(물건) 하나의 항목 하나에 한 사람이 적은 내용 |
| `purchase.product_files` · `thing_files` | 프로덕트(물건) 하나의 항목 하나에 붙인 파일 하나 |
| `life.fact` + `fact_link` + `fact_file` | 기록 하나와, 그 기록의 물건, 붙인 파일 |
| `life.file` | 올린 파일 하나. 파일은 비공개 버킷 `files`에 있다(하나에 50MB, 확장자는 가리지 않는다) |

- 카테고리와 프로덕트의 속성은 프로덕트의 것이다. 프로덕트 팝업의 '프로덕트' 탭에서 적고, 물건 팝업에서는 보기만 한다. 물건 팝업의 '물건' 탭에는 그 물건만의 것(시리얼 번호, 보증서)을 적는다. 적는 줄은 `things/attribute-rows.js`가 두 팝업에 같이 준다.
- 카테고리는 어디서나 맨 위 갈래부터 한 줄로 보인다(전자기기 › 입력 장치 › **키보드**). 그리는 곳은 `purchases/category-line.js`, 글자만 쓸 때는 `category-tree.js`의 `lineText`.
- 프로덕트는 마지막 층(아래에 다른 카테고리가 없는 것)에만 담는다. 창구가 주는 `leaf`가 false인 카테고리는 고르는 창에 안 뜬다.
- 카테고리는 표준 분류에서 고르거나 '새 카테고리'로 만든다. 만든 것의 값은 `my-번호`이고 상위는 표준 분류의 한 갈래다(창구 `data-fill`의 `add_category`).
- 마지막 층과 직접 만든 것 아래에는 5층(맨 위 = 1)까지 만든다(category-tree.js의 DEPTH). 담긴 것이 있는 마지막 층 아래에 만들면 창구가 담긴 것을 새 카테고리로 옮긴다.
- 프로덕트 화면의 '카테고리'는 나무 보기(`purchases/category-manage.js`)다. 형제는 가나다순이고 이름 오른쪽 위에 층 번호를 적는다(마지막 층은 번호를 칠한다). 아래가 하나뿐인 갈래는 이어서 펼친다. 마디를 누르면 만들기(마지막 층이면 같은 층에. 5층 전이면 아래에도)와 프로덕트 옮기기. 창과 검색 결과의 갈래 줄은 층마다 눌러 그 층으로 간다. 직접 만든 것은 이름도 고친다(원본 `purchase.custom_category.name`을 화면에서 고치고, 기록 DB의 복사본은 다음에 `data-fill`로 적을 때 맞춰진다). 표준 분류의 원본 이름은 바꾸지 않는다(관리 창에도 올리지 않는다). 지우기, 자리 옮기기, 합치기, 맨 위층 마지막 층의 옆에 만들기는 창구에 아직 동작이 없다.
- 프로덕트 창의 '카테고리' 탭은 지금 카테고리의 갈래를 보이고 층마다 누를 수 있다. 누른 층 아래에(마지막 층이면 같은 층에도) 만들면 그 프로덕트를 새 카테고리에 넣고, 창구의 답을 기다리지 않고 새 것이 골라진 화면을 바로 보인다(안 되면 적던 화면으로 돌아간다). 카테고리가 없는 프로덕트에는 옆자리 추천을 내지 않는다. 카테고리 검색은 화면 안의 목록(category-search.js, 표준 분류는 category-index.json)에서 해서 치는 대로 뜨고, 치는 중인 글자(커ㅍ)도 맞는다. 표준 분류가 바뀌면 category-index.json을 다시 만든다. 직접 만든 것은 거기서 이름도 고친다. 층을 누르면 아래 목록이 그 층 아래에서 프로덕트가 담긴 것과 직접 만든 것으로 바뀌고, 누르면 거기에 넣는다(아무것도 안 담긴 표준 분류는 검색으로 찾는다). 목록과 검색 결과의 줄도 위 층을 누를 수 있고(그 층의 갈래와 만들 칸이 위에 뜬다), 맨 아래 이름이나 빈 곳을 누르면 그 카테고리에 넣는다. 바탕 카테고리가 없는데 직접 고른 것은 '처음 카테고리로'로 뺀다.
- 화면은 `attribute_rows()`로 읽고 `set_attribute_value`, `rename_attribute`, `set_attribute_files`로 적는다. 칸을 벗어나면 저장한다. 같은 곳에 이미 있는 항목으로 이름을 바꾸면 DB가 `PT409`로 거절한다.
- 빈 줄에는 프로덕트의 카테고리, 위 갈래, 모든 카테고리의 항목이 차례로 먼저 뜬다(이미 적은 것은 뺀다). 치는 동안에는 다른 항목도 찾는다. 창 '항목 관리'(`things/category-keys.js`)에서 더하고 고치고 순서를 바꾼다. 여기에서 지워도 적은 내용은 남는다.
- 주인의 내용이 먼저 보이고, 지우면 에이전트의 내용이 다시 보인다. 에이전트의 내용에는 `source_url`이 꼭 있어야 한다.
- 기록은 `life.add_thing_record`로 적고 `life.thing_records`로 읽는다. 타임라인과 같은 표라서 타임라인에도 보인다. 주문·발송·도착(구매의 창구)과 소유를 켜고 끈 것(`change_log`)은 새로 적지 않고 비춰 보인다(`things-model.js` `recordRows`).
- 떼거나 지운 파일은 되돌릴 수 있게 버킷과 `life.file`에 남는다.
- 바꾼 기록은 `change_log`에 `attribute_id`와 함께 남는다. 구매의 '기록' 창에는 `data-fill`이 이 칸을 읽을 수 있을 때까지 나오지 않는다(정책 `change_log_attributes_later`).

## 작업일지

에이전트들이 한 일. 표는 `work.task`(일), `work.log_entry`(날짜별 줄: 그날의 결과, 배울 것, 다음에는 이렇게), `work.request`(요구사항), `work.fact`(팩트)이고 화면은 읽기만 한다. 적는 길은 MCP 도구 `log_task`(함수 `work.log_task`) 하나, 찾는 길은 `list_tasks`다. 같은 계정의 같은 `key`는 같은 일이며 여러 날에 이어지면 날짜별 줄이 는다. 같은 날 다시 적으면 그날 줄을 바꾼다. 팩트는 지우거나 덮지 않고 바로잡은 줄(`corrects_id`)을 더한다. 메뉴 `worklog`의 보기는 모두 읽기, 쓰기는 제 계정으로 적기다.

## 공통 부품

토큰과 부품은 `app/design/parts.css`, 만드는 함수는 `app/design/ui.js`에 있다(`admin/workspace.css`가 parts.css를 불러온다). 값의 바탕은 `app/design/tokens.css`의 무채색 토큰이다.

| 토큰 | 값 |
|---|---|
| 상태색 | `--ok`(좋음), `--warn`(주의), `--bad`(실패), `--info`(되돌리기). 값은 tokens.css |
| 분류색 | `--series-green`·`blue`·`violet`·`orange`·`pink`·`teal`·`red`·`slate`(기록 잔디 팔레트) |
| 글자 4단계 | `--type-page`(화면 제목), `--type-body`(본문), `--type-small`(작게), `--type-label`(꼬리표) |
| 모서리 | `--radius-control`(버튼·입력칸·안쪽 상자), `--radius-card`(카드·팝업), `--radius-pill`(칩) |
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
| 체크 칸 | `.ui-toggle[aria-pressed]` (기록 잔디 `trackChip`) |
| 이전·오늘·다음 | `.ui-pager` / `pager()` |
| 버튼 | `.button`(44px), `.button-small`(36px, 손가락 화면은 44px) / `button(글, {primary, small, submit, onClick})`, `iconButton(이름, 그림)` |
| 팝업 | `design/popup.js` `popup({title, wide, changed, onSubmit, onClose})`, 모양은 `popup.css`(공개 글도 같이 쓴다). 제목과 X / `body` / `foot`(지우기는 `ui-popup-start`로 왼쪽 끝, 취소, 저장은 오른쪽 끝). 폭은 고치기 30rem, 자세히 보기(`wide`) 44rem. 휴대폰에서는 아래에서 올라온다. X·Esc·바깥 누르기로 닫히고, 쓰던 내용이 있으면 버튼 줄에서 한 번 묻는다 |
| 되묻기 | 팝업 안에서는 `box.ask(물음, 버튼)`(같은 창의 버튼 줄), 열린 창이 없으면 `ask(물음, 버튼)`. 브라우저 `confirm()`은 쓰지 않는다 |
| 이름 붙은 입력칸·고르기 | `field(이름, 칸)`, `pick([[값, 글]])`. 칸 여럿과 버튼 한 줄은 `.ui-form-row` |
| 이름표 | `design/tip.js` `tip(버튼, 글)`. `iconButton`·`addButton`·새로고침에는 저절로 붙는다 |
| 꼬리표·빈 목록·묶음 접기 | `.ui-tag`, `empty(글)`, `fold(제목)`. 접기는 묶음에만 쓰고 자세히 보기는 팝업으로 연다 |
| 이미지 | `admin/images.js` `createImages(client, owner)`: `add(파일)`(줄여서 올리기), `list()`, `show(그린 곳, {small})`(`<img data-image="번호">`에 주소 넣기). 고르는 칸은 `filePick(글, onFiles)`. 글에만 쓴다 |
| 파일 | `admin/files.js` `createFiles(client)`: `add(파일)`, `chips(파일들)`(이미지는 작은 그림, 나머지는 확장자와 이름), `show(그린 곳)`(잠깐 쓰는 주소 넣기). 고르는 클립은 `clip(onFiles, onBig)`, 저장 전에 고른 것은 `heldChips(파일들)` |
| 이름 목록 관리 창 | `design/name-list.js` `nameList({title, notice, lists:[{value, label, word, unit, items, read, reload, add, rename, order, remove, merge, …}]})`. 목록이 둘 이상이면 탭으로 나뉜다. 만들기, 이름을 눌러 고치기, 끌어서 순서, 지우기. `merge`를 주면 있는 이름으로 고칠 때 합칠지 묻는다. 클립보드의 분류와, 글·프로덕트의 카테고리와 글의 태그(한 창, 세 탭)가 쓴다 |
| 밀어서 옮기는 줄 | `design/swipe-row.js` `swipeRow(줄, 내용, {left, right, onSwipe})`, 줄 끝 아이콘 버튼 `.ui-row-action` |
| 대시보드 위젯 껍데기 | `design/widget.js` `createWidget({id, title, count, actions, moreHref, state})`, 모양은 `design/widget.css`. 제목·건수 배지·오른쪽 동작 자리와 `loading`·`empty`·`ready`·`error`(재시도) 네 상태. `WIDGET_META`가 카드 4장의 분류(`sub-widget`·`mini-widget`), `ownerDomain`, `moreHref`를 정한다 | 대시보드 카드 `수신함`·`통합 검색`·`Claude 사용량`·`발자취` |

검색·필터·정렬은 모든 화면에서 **[검색] [필터] [정렬] 한 줄**이다. 검색이 없는 화면은 그 자리에 '○건 · 전체'를 둔다. 필터는 줄에 늘어놓지 않고 필터 판 안에 둔다. 검색칸 안내 글은 '○○ 검색'이고, 띄어 쓴 단어가 모두 있으면 찾는다(`admin/search.js`). 정렬은 고르기 하나이고 '최신순'·'오래된순'으로 쓴다. 목록을 바꾸는 보기(휴지통·보관함·분류 탭)는 그 위의 탭 줄에 둔다.

안내(저장·실패·기다림·되돌리기)는 모두 말풍선이다. 팝업이 열려 있으면 말풍선이 창 위에 뜬다. 말투는 '저장했어요' 하나이고, 기다리는 말은 '불러오는 중…'과 '저장 중…'만 쓴다. 실패는 무엇이 안 됐고 무엇을 하면 되는지 적는다.

지울 때: 되살릴 수 있으면(휴지통·보관) 묻지 않고 하고 5초 동안 되돌리기를 띄운다. 되살릴 수 없으면 먼저 묻는다. 지우는 말은 '휴지통으로'·'지우기'·'되살리기' 셋만 쓴다.

타임라인은 다시 설계하는 중이라 아직 이 부품으로 옮기지 않았다(`tests/design-parts.test.mjs`의 `waiting`). 필터 창(`filter()`)은 이 화면도 같이 써서 예전 모양(`.ui-sheet`)이다.

기능 CSS에는 색을 hex로 적지 않는다(`npm test`가 막는다. 그림자의 검정만 예외). 쓰는 토큰이 정의돼 있는지도 테스트가 본다.

## 아직 남은 겹침

- 대시보드 기록 잔디 카드(`dashboard-layout.js`)가 `tracker/today-checks.js`의 `todayChecks`를 불러온다.
- `admin/home-tiles.js`는 공개 홈(`app/page.jsx`)도 읽어서 기능 폴더 밖에 둔다.
