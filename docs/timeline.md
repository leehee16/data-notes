# 타임라인

작업공간의 `/timeline/`. 여러 곳에 흩어진 내 기록을 한 줄의 세로 시간축으로 본다. 맨 위가 가장 최근이고 아래로 갈수록 과거다(오래된 순으로 뒤집을 수 있다).
처음 열면 최근 30일을 읽는다. 맨 아래 버튼으로 30일씩 더 거슬러 읽고, 달 선택으로 그 달로 건너뛴다.

## 하루의 활동과 입력 방식 (#184)

‘직접 입력’을 열면 쓰기 권한이 있는 원본으로 간다. 기록별 고유한 검증·저장·삭제는 원본에 둔다.
필터의 ‘누구의 활동’과 ‘기록 방식’은 종류와 달에 함께 적용한다. 주체는 작업공간 주인(호진) 기준이다.
주체나 방식의 근거가 없는 줄은 미상으로 남기고 전체에 포함한다.

- 클로드가 쓴 글의 초안 작성·공개는 글쓴이 쪽에, 호진이 그 글을 수신함에서 읽음 처리한 일은 내 활동에 놓는다. 공개 줄은 글쓴이의 글이 공개된 시점이며 공개 버튼을 누른 계정을 뜻하지 않는다. 공개 취소나 수신함 복귀로 사라지는 현재 상태를 보여 준다. 완독이나 반복 열람을 추론하지 않는다.
- 트래커의 직접 체크와 결제로 자동 기록된 내 활동은 같은 주제다. 제목을 누르면 원래 기록일의 주제 창이 열린다. ‘+ 트래커’에서 결제 이름과 시작일을 고른다. 같은 주제에서 연결을 끄거나 다시 켜고 수동 기록도 계속할 수 있다. 묶음만 있는 옛 기록은 묶음으로 간다.
- 연결 키는 tracker.categories.id → tracker.sources.category_id다. entries.category_id는 그대로 두고 자동 기록에만 source_id가 있다. 연결을 꺼도 과거 입력 방식은 바뀌지 않는다. 취소한 자동 기록은 tracker.removed_events가 재생성을 막는다. 결제 후보를 주는 timeline 함수와 종료된 timeline-events는 별개다.

## 직접 입력 경로 조사

작업공간의 메뉴와 대시보드 카드, 글 읽기 화면, MCP 쓰기, hojin-dw의 docs/input.md와 functions/data-fill을 대조했다. 아래 ‘표시’는 현재 이 화면에서 읽는 사건이다. 관리 값과 원본 편집 이력은 각각의 화면에서 확인한다.

| 입력 지점 | 원본과 의미 | 표시 |
| --- | --- | --- |
| 트래커·오늘 체크 | tracker.entries 추가·빼기, 과거 날짜 기록. 묶음·주제·단위·보관·연결 설정은 trackers, categories, sources | 기록 한 건씩. 조회는 record_date, 시각은 occurred_at의 한국 시각. 추정 표시 |
| 클립보드·대시보드 | clipboard.items 텍스트·링크·파일, archive 보관, 제목·분류·수정·휴지통 | 만든 시각. 브라우저 저장은 직접, 기기 출처 미상은 방식 미상. AI 요약은 추가 사건이 아님 |
| 편집기·MCP | blog.drafts와 publications, 본문·사진·버전·예약·묶음·태그·공개 설정 | 휴지통·계획 제외. 생성과 현재 공개 시각을 따로 표시. writer로 구분, author_id는 소유자 |
| 수신함·글 열기 | blog.inbox_views의 글·주문 열기, 읽음·모두 읽음, 되돌리기 | inbox_archived_posts의 글 읽음 처리만 viewed_at으로 표시. 주문 확인은 수신함에서 조회 |
| 글 읽기 | 질문·문단 코멘트·답글·인용·정정, 링크와 공개 여부 | 원문에서 조회. 방문 통계와 읽음 표시는 별개 |
| 구매·수신함 주문·프로덕트 | purchase.manual_order, order_item 인식·수량·수령·메모, shipment 수령, product 이름·종류·상위, same_product, product_category_pick, custom_category | 직접 주문은 entered_at에 표시하고 ordered_on 병기. 변경과 되돌리기는 원본에서 조회 |
| 물건 | purchase.thing 소유·남은 수량·직접 등록, life.add_thing_record로 내용·사진·파일·날짜 | life.fact 중 fact_link로 물건에 연결된 기록. date_lo 기준, 날짜 정밀도 유지. 파일·물건 수로 복제하지 않음 |
| 물건·프로덕트 관리 | 별칭·태그·속성 정의와 값·첨부 파일, 카테고리별 항목 | 원본에서 조회. 파일 본문이나 경로를 노출하지 않음 |
| 작업일지 | MCP work.log_task의 일·날짜별 결과·요구·팩트, 웹의 상위 일과 태그 편집 | 작업일지에서 조회. 에이전트 작업을 내 활동으로 합산하지 않음 |
| 대시보드 배치·홈 고정·계정 | 카드 배치, 고정 글·기능, 계정·권한·인증·도구 설정 | 관리 상태로 유지. 통계·DB 구조 탐색·검색·필터도 활동으로 만들지 않음 |

### input과 data-fill

구매 원본은 hojin-apps의 purchase다. 옛 public.input_*는 호환 경로, hojin-dw의 bronze.apps_input_*는 복사본이다.
data-fill은 구매 답·등록·분리·합치기·되돌리기 등을 처리한다. 원본과 복사본을 맞추고 계산을 갱신한 뒤 purchase.write에서 동시 변경을 검사한다.
태그·별칭·속성·파일과 생활 기록은 원본 함수로 쓴다. change_log에는 일부 변경만 남고 직접 주문의 등록·삭제는 남지 않는다.
따라서 모든 입력을 change_log에서 복구하거나 data-fill로 다시 쓰지 않는다. 자동으로 계산한 소유 여부나 분류도 직접 적은 답과 구분한다.

## 공통 이벤트 모양

모든 출처를 같은 모양으로 바꾼 뒤 합친다. 정의와 변환 함수는 `admin/features/timeline/timeline-events.js`에 있다.

| 필드 | 뜻 |
| --- | --- |
| `id` | `source:kind:key`. 두 번 읽혀도 하나로 합친다 |
| `at` / `day` / `precision` | 정확한 시각(없으면 null), KST 날짜, `minute`·`day`·`month`·`year` |
| `source` | 필터 묶음: 주문·결제, 배송, 생활 기록, 메일, 클립보드, 기록 잔디, 글 |
| `actor` / `mode` | mine·other·unknown / manual·auto·unknown |
| `topicId` / `sourceId` | 트래커 주제와 자동 연결 |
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
- hojin-apps에 있는 출처: `admin/features/timeline/timeline-events.js`에 `fromXxx(rows)` 하나를 만들고 `admin/features/timeline/timeline-inputs.js`의 `inputReader`에서 읽는다.
- `ref`에 원본 테이블과 키를 넣어 두면 나중에 상세 화면이나 '내 물건'과 이을 수 있다.

## 연결 종료 전 동작

골드 함수는 뷰와 표를 그때그때 읽는다. 쿠팡·네이버페이 API, 네이버 메일 수집, Gmail 분류 루틴이 새 줄을 넣으면 따로 손대지 않아도 다음 조회부터 보인다.
Gmail 거래 메일은 아직 주문 표로 들어가지 않아서, 결제 표에 같은 날 같은 금액이 생기기 전까지는 메일 쪽 '거래'로 보인다.
