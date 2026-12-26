# 택배넷 배송 추적 워커

택배 추적 화면(`/parcels/`)은 2026-12-26에 작업공간에서 내렸습니다. 워커와 표는 그대로이고, 아래 화면 설명은 내리기 전 기준입니다.

`/parcels/`에서 송장만 등록합니다. 워커는 택배넷 자동 감지부터 호출합니다. 그냥 조회가
성공하면 바로 표시하고, 택배넷이 후보를 돌려준 경우에만 해당 후보를 확인합니다.
실제 결과가 여러 건이면 선택할 수 있습니다. 택배사를 이미 아는 경우 상세의
‘다른 택배사로 조회’에서 코드로 다시 확인합니다. 구매처 주문번호와 통관번호는 이 범위에 포함하지 않습니다.

- 공개 API가 반환한 택배사 원문, 주소, 이름, 연락처는 저장하지 않습니다.
- `as_of`를 마지막 택배사 확인 시각으로 저장합니다. 점검 때 오래된 결과로 덮어쓰지 않습니다.
- 검색 실패, 타임아웃·한도, 배송 이력 없음은 구분합니다. 일반 재시도는 15분부터 최대 6시간, 추적은 60분 간격입니다.
- 배송 완료·반송·취소는 자동 추적 대상에서 제외하고 각기 다른 상태로 보여줍니다.
- 기존 큐의 견고한 점유(5분 lease)를 재사용합니다. 1회 실행은 최대 10건입니다.

## 목록과 휴지통

- 목록은 진행 중 / 배송 완료로 나누고, 한 줄에 택배사·송장번호·상태·마지막 배송 기록·시각만 보여 줍니다. 누르면 배송 기록과 ‘다른 택배사로 조회’가 펼쳐집니다.
- 지우기는 클립보드와 같습니다. 휴대폰은 행을 오른쪽으로 밀고, 컴퓨터는 마우스를 올리면 나오는 휴지통 아이콘을 누릅니다. 5초 안에 되돌릴 수 있고, 그 뒤 `parcel_trash` RPC로 `deleted_at`을 기록합니다.
- 휴지통 송장은 `parcel_claim`과 pg_cron 조건에서 빠져 더 조회하지 않습니다. 되살리면(휴지통 탭의 되살리기, 또는 같은 번호를 다시 등록) 진행 중 송장은 다시 조회합니다.
- 휴지통에 넣은 지 30일이 지난 송장은 pg_cron `parcel-trash-purge`(매시 23분, `parcel_purge_trash(30)`)가 실제로 지웁니다. 배송 완료 송장을 자동으로 휴지통에 보내지는 않습니다 (2026-12-20 호진 선택). 마이그레이션 `20261220083000_parcel_trash.sql`, `20261220083500_parcel_trash_retention.sql`. 첫 번째가 적용되기 전에는 화면이 지우기 없이 목록만 보여 줍니다.

## 운영 (hojin-apps 안에서 실행)

워커는 홈서버가 아니라 Supabase hojin-apps의 Edge Function `parcel-worker`로 돕니다.
서비스 키는 Supabase 기본 환경 변수로만 쓰고 밖으로 복사하지 않습니다.

1. 마이그레이션 `20261219233400_parcel_taekbae.sql`, `20261220003000_parcel_worker_schedule.sql` 적용 (pg_cron·pg_net 사용).
2. Edge Function 비밀값 `TAEKBAE_API_KEY` 하나만 설정합니다 (대시보드 → Edge Functions → Secrets). 없으면 함수는 503 `missing_taekbae_key`만 돌려주고 큐는 건드리지 않습니다.
3. `_supabase/functions/parcel-worker/index.ts`를 배포합니다 (`lib/parcel-taekbae.mjs`, `lib/parcel-worker.mjs`를 함께 올림, verify_jwt 켬).
4. pg_cron `parcel-worker`가 1분마다, 처리할 행이 있을 때만 함수를 부릅니다. 한 번에 최대 10건, 90초 안에서 끝냅니다.

`scripts/run-parcel-worker.mjs`는 같은 큐를 로컬에서 돌려 볼 때만 씁니다.

[택배넷 조회 계약](https://taekbae.net/docs/api/tracking) · [자동 감지와 지원 택배사](https://taekbae.net/docs/api/tracking/carriers) · [오류](https://taekbae.net/docs/api/errors)
