# 택배넷 배송 추적 워커

`/parcels/`에서 송장만 등록합니다. 워커는 택배넷 자동 감지부터 호출합니다. 그냥 조회가
성공하면 바로 표시하고, 택배넷이 후보를 돌려준 경우에만 해당 후보를 확인합니다.
실제 결과가 여러 건이면 선택할 수 있습니다. 택배사를 이미 아는 경우 상세의
‘다른 택배사로 조회’에서 코드로 다시 확인합니다. 구매처 주문번호와 통관번호는 이 범위에 포함하지 않습니다.

- 공개 API가 반환한 택배사 원문, 주소, 이름, 연락처는 저장하지 않습니다.
- `as_of`를 마지막 택배사 확인 시각으로 저장합니다. 점검 때 오래된 결과로 덮어쓰지 않습니다.
- 검색 실패, 타임아웃·한도, 배송 이력 없음은 구분합니다. 일반 재시도는 15분부터 최대 6시간, 추적은 60분 간격입니다.
- 배송 완료·반송·취소는 자동 추적 대상에서 제외하고 각기 다른 상태로 보여줍니다.
- 기존 큐의 견고한 점유(5분 lease)를 재사용합니다. 1회 실행은 최대 10건입니다.

## 운영 활성화

1. `20261219233400_parcel_taekbae.sql`을 Supabase 프로젝트에 적용한 뒤 앱을 배포합니다.
2. [택배넷 콘솔](https://taekbae.net/console)에서 운영용 API 키를 발급합니다. 서버의 읽기 제한된 환경 파일에 `TAEKBAE_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`를 설정합니다. DB 서비스 키는 이 RPC 실행 전용 서버에만 보관하고, 키를 저장소나 브라우저에 넣지 않습니다.
3. Node 22+에서 처음 실행합니다. 기존 대기 행도 자동으로 처리합니다.

```sh
node --env-file=/private/parcel-worker.env /repo/scripts/run-parcel-worker.mjs
```

4. 서버에서 1분마다 진행 (Linux cron 예시, 작업 경로와 바이너리 경로는 실제 서버 값으로). 이미 n8n에서 서버 명령 실행을 관리할 경우 같은 명령을 실행해도 되고 둘 다 켜지는 않습니다.

```cron
* * * * * /usr/bin/flock -n /private/parcel-worker.lock /usr/bin/node --env-file=/private/parcel-worker.env /repo/scripts/run-parcel-worker.mjs
```

5. 기존 CJ 송장을 앱에서 번호만으로 조회해 택배사와 실제 이동 이력이 나오는지 확인합니다. 배포 전에는 코드/DB 경계 테스트와 별도로 [공개 샌드박스](https://taekbae.net/docs/api/start/try)의 가상 데이터만 사용합니다. 실제 송장은 저장소/로그에 넣지 않습니다.

[택배넷 조회 계약](https://taekbae.net/docs/api/tracking) · [자동 감지와 지원 택배사](https://taekbae.net/docs/api/tracking/carriers) · [오류](https://taekbae.net/docs/api/errors)
