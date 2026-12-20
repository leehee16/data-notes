# 타임라인

작업공간의 `/timeline/`. 여러 곳에 흩어진 내 기록을 한 줄의 세로 시간축으로 본다. 위가 과거, 아래로 갈수록 최근이다(최신 순으로 뒤집을 수 있다).
처음 열면 최근 30일을 읽고 맨 아래(가장 최근)를 보여 준다. 위쪽 버튼으로 30일씩 더 거슬러 읽고, 달 선택으로 그 달로 건너뛴다.

## 공통 이벤트 모양

모든 출처를 같은 모양으로 바꾼 뒤 합친다. 정의와 변환 함수는 `admin/timeline-events.js`에 있다.

| 필드 | 뜻 |
| --- | --- |
| `id` | `source:kind:key`. 두 번 읽혀도 하나로 합친다 |
| `at` / `day` / `precision` | 정확한 시각(없으면 null), KST 날짜, `minute`·`day`·`month`·`year` |
| `source` | 필터 묶음: 주문·결제, 배송, 생활 기록, 메일, 클립보드, 기록 잔디, 글 |
| `kind` / `origin` | 출처 안의 종류(주문, 배송 완료, 한 일 …)와 어디서 왔는지(쿠팡, 네이버페이 …) |
| `title` / `detail` / `amount` | 한 줄 제목, 보조 설명, 금액 |
| `href` / `ref` | 작업공간에서 열 곳, 원본 위치 `{table, key}` |

월이나 연도까지만 아는 기록은 `2025년 7월 중 (날짜 모름)` 같은 묶음으로 그 달의 맨 앞에 둔다. 시각 없는 기록은 그날의 맨 앞에 `시각 없음`으로 둔다.

## 출처

| 묶음 | 원본 | 읽는 길 |
| --- | --- | --- |
| 클립보드 | hojin-apps `clipboard_items`(휴지통 제외), `clipboard_archive` | 브라우저, 소유자 RLS |
| 배송(택배 추적) | hojin-apps `parcel_lookups`의 고른 택배사 기록. 첫 단계, 마지막 단계, 완료·반송·취소만 | 브라우저, 소유자 RLS |
| 기록 잔디 | hojin-apps `tracker_entries_v2` | 브라우저, 소유자 RLS |
| 글 | hojin-apps `blog_drafts`(휴지통 제외)의 만든 때 | 브라우저, 소유자 RLS |
| 주문·결제, 배송 | hojin-dw `timeline_silver.orders`(주문 한 건이 하나), `order_events`(`paid`는 주문과 겹쳐서 뺀다) | 엣지 함수 `timeline-events` |
| 생활 기록 | hojin-dw `timeline_silver.facts` | 엣지 함수 |
| 메일 | hojin-dw `timeline_silver.mail_triage`의 확인 필요·거래·계정 알림·채용 | 엣지 함수 |

## hojin-dw 연결

작업공간 로그인은 hojin-apps에만 있고 hojin-dw에는 사용자가 없다. 그래서 브라우저가 hojin-dw를 직접 읽지 않고, hojin-dw의 엣지 함수
`timeline-events`(`_supabase/hojin-dw/functions/timeline-events/`)가 hojin-apps 세션 토큰을 공개 JWKS로 확인한 뒤
`timeline_gold.list_events`(`_supabase/hojin-dw/migrations/`)만 부른다. 새 키나 비밀 값은 쓰지 않는다.
함수가 배포되기 전에는 주문·결제, 생활 기록, 메일 필터를 `연결 전`으로 보여 주고, 배송에는 택배 추적만 나온다.

## 새 출처 붙이기

- hojin-dw에 있는 출처(예: 네이버 메일 파싱 결과, '내 물건' 모델): `timeline_gold.list_events`에 `union all` 한 덩어리를 더하고, 새 묶음이면 엣지 함수의 `SOURCES`와 `admin/timeline-events.js`의 `SOURCES`·`WAREHOUSE_SOURCES`에 한 줄씩 더한다.
- hojin-apps에 있는 출처: `admin/timeline-events.js`에 `fromXxx(rows)` 하나를 만들고 `admin/timeline.js`의 `readApps`에서 읽는다.
- `ref`에 원본 테이블과 키를 넣어 두면 나중에 상세 화면이나 '내 물건'과 이을 수 있다.
