# hojin-dw 쪽 파일

이 폴더는 hojin-dw(`fdlkifewgzkaadplfxmp`)에 적용하거나 배포할 파일이다. 상위 `migrations/`(hojin-apps 기록)와 섞지 않는다.

| 파일 | 상태 |
| --- | --- |
| `migrations/20261220115903_timeline_events.sql` | 2026-12-20 적용. `timeline_gold.list_events` 읽기 함수, service_role만 실행 |
| `functions/timeline-events/index.ts` | 2026-12-20 배포. verify_jwt off, hojin-apps 세션 토큰을 공개 JWKS로 확인 |

적용하면 파일 이름의 버전이 hojin-dw `supabase_migrations.schema_migrations`에 남는다.
