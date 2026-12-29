# hojin-dw 쪽 파일

이 폴더는 hojin-dw(`fdlkifewgzkaadplfxmp`)에 적용하거나 배포할 파일이다. 상위 `migrations/`(hojin-apps 기록)와 섞지 않는다.

| 파일 | 상태 |
| --- | --- |
| `migrations/20261220115903_timeline_events.sql` | 2026-12-20 적용. `timeline_gold.list_events` 읽기 함수, service_role만 실행 |
| `migrations/20261220222306_timeline_mail_gold.sql` | 2026-12-21 적용. 메일을 결제 한 건·계정 일로 줄임 |
| `migrations/20261220234722_timeline_payments_gold.sql` | 2026-12-21 적용. 구매·환불을 결제 표(payment_events, purchase_members)에서 |
| `functions/timeline-events/index.ts` | 2026-12-20 배포한 타임라인의 읽기 창구. 2026-12-26에 비워서 지금은 410(gone)만 답한다 |
| `migrations/20261222031500_purchase_links_v1.sql` | 2026-12-22 적용. 사람 결정 표 `timeline_silver.link_decisions`, 구매 묶음이 그 결정을 따르게 바꿈, `timeline_gold.purchase_board`·`purchase_candidates`·`purchase_decide` |
| `functions/purchase-links/index.ts` | 2026-12-22 배포. 구매 연결 화면의 읽기·붙이기·떼기 창구. 2026-12-26에 비워서 지금은 410(gone)만 답한다 |
| `migrations/20261223053100_connector_dates.sql` | 2026-12-23 적용. 커넥터 탭이 읽는 출처별 마지막 데이터 날짜 함수 |
| `functions/connector-dates/index.ts` | 2026-12-23 배포. 커넥터 탭의 읽기 창구. 2026-12-26에 비워서 지금은 410(gone)만 답한다 |
| `functions/location-distance/index.ts` | 2026-12-24 배포. 대시보드의 옛 '집에서 떨어진 거리' 카드가 읽던 창구. hojin-apps 세션 토큰을 공개 JWKS로 확인한다. 읽는 뷰 `silver.location_home_distance`는 비공개 레포 hojin-dw에 있다 |
| `functions/location-path/index.ts` | 2026-12-28 배포. 대시보드 '발자취' 카드의 읽기 창구. location-distance와 같은 확인 방식. `bronze.homeassistant_location`을 바로 읽고, 표나 뷰는 새로 만들지 않았다 |
| `functions/run-query/index.ts`, `run.js` | 2026-12-28 배포. 글의 데이터 상자에 적은 쿼리를 주인 로그인으로만, 읽기 전용으로 실행하는 창구. 표나 뷰는 새로 만들지 않았다 |
| `functions/purchase-orders/index.ts` | 2026-12-28 배포. 구매 화면이 주문 하나하나를 통째로(번호, 금액, 모든 줄, 결제, 배송, 기록이 온 곳) 읽는 창구. data-fill과 같은 확인 방식이고, 표나 뷰는 새로 만들지 않았다 |
| `functions/recent-orders/index.ts`, `location-path`, `purchase-orders` | 2026-12-29 다시 배포. 주인 말고도 그 메뉴 보기를 받은 계정을 받는다(`workspace_owner`를 물어봄) |

적용하면 파일 이름의 버전이 hojin-dw `supabase_migrations.schema_migrations`에 남는다.
