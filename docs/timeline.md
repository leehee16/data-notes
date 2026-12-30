# 타임라인

작업공간의 `/timeline/`. 여러 곳에 흩어진 내 기록을 한 줄의 세로 시간축으로 본다. 맨 위가 가장 최근이고 아래로 갈수록 과거다(오래된 순으로 뒤집을 수 있다).
처음 열면 최근 30일을 읽는다. 맨 아래 버튼으로 30일씩 더 거슬러 읽고, 달 선택으로 그 달로 건너뛴다.

## 공통 이벤트 모양

모든 출처를 같은 모양으로 바꾼 뒤 합친다. 정의와 변환 함수는 `admin/features/timeline/timeline-events.js`에 있다.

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
| 클립보드 | hojin-apps `clipboard.items`(휴지통 제외), `clipboard.archive` | 브라우저, 소유자 RLS |
| 기록 잔디 | hojin-apps `tracker.entries` | 브라우저, 소유자 RLS |
| 글 | hojin-apps `blog.drafts`(휴지통 제외)의 만든 때 | 브라우저, 소유자 RLS |
| 주문·결제 | hojin-dw 결제 표: `purchase_members`의 대표 주문 하나가 구매 한 건, 금액과 결제수단은 `payment_events`, 환불은 돌아온 날의 따로 사건. 결제 표에 아직 없는 Gmail 거래 메일(`mail_triage`)은 같은 결제의 메일을 하나로 묶어 '거래'로 | 엣지 함수 `timeline-events`(2026-12-26에 비움, 아래 참고) |
| 배송 | hojin-dw `order_events`. 같은 구매의 같은 날 같은 사건은 하나 | 엣지 함수 |
| 생활 기록 | hojin-dw `timeline_silver.facts` | 엣지 함수 |
| 메일 | hojin-dw `mail_triage`의 계정 일(가입·탈퇴·해지·비밀번호·등록)만. 로그인 경고·인증 코드·채용 추천·확인 필요 알림은 뺀다 | 엣지 함수 |

## hojin-dw 연결

작업공간 로그인은 hojin-apps에만 있고 hojin-dw에는 사용자가 없다. 그래서 브라우저가 hojin-dw를 직접 읽지 않고, hojin-dw의 엣지 함수
`timeline-events`(hojin-dw 레포의 `functions/timeline-events/`)를 거친다. 새 키나 비밀 값은 쓰지 않는다.
**이 함수는 2026-12-26에 비워서 지금은 410(gone)만 답한다.** 410 응답을 받으면 주문·결제, 배송, 생활 기록, 메일은 필터에 연결 종료로 표시한다. 기간을 바꿔도 작업공간 기록만 읽고, 타임라인을 다시 열 때 연결을 확인한다.
비우기 전에는 hojin-apps 세션 토큰을 공개 JWKS로 확인한 뒤 `timeline_gold.list_events`(hojin-dw 레포의 `backup/data-notes-2026-12-29/_supabase/hojin-dw/migrations/`)만 불렀다. 그 코드는 git 기록에 있다.

## 새 출처 붙이기

- hojin-dw에 있는 출처(예: 네이버 메일 파싱 결과, '내 물건' 모델): `timeline_gold.list_events`에 `union all` 한 덩어리를 더하고, 새 묶음이면 엣지 함수의 `SOURCES`와 `admin/features/timeline/timeline-events.js`의 `SOURCES`·`WAREHOUSE_SOURCES`에 한 줄씩 더한다.
- hojin-apps에 있는 출처: `admin/features/timeline/timeline-events.js`에 `fromXxx(rows)` 하나를 만들고 `admin/features/timeline/timeline.js`의 `readApps`에서 읽는다.
- `ref`에 원본 테이블과 키를 넣어 두면 나중에 상세 화면이나 '내 물건'과 이을 수 있다.

## 새로 들어오는 기록

골드 함수는 뷰와 표를 그때그때 읽는다. 쿠팡·네이버페이 API, 네이버 메일 수집, Gmail 분류 루틴이 새 줄을 넣으면 따로 손대지 않아도 다음 조회부터 보인다.
Gmail 거래 메일은 아직 주문 표로 들어가지 않아서, 결제 표에 같은 날 같은 금액이 생기기 전까지는 메일 쪽 '거래'로 보인다.
