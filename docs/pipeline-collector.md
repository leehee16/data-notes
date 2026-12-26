# n8n 파이프라인 관제 수집

n8n 안의 워크플로 하나(`파이프라인 관제 수집`)가 5분마다 n8n의 워크플로 목록과 최근 실행을 읽어 hojin-apps에 저장합니다. 별도 서버 스크립트, cron, Supabase 비밀 키는 쓰지 않습니다. 웹은 저장된 요약만 읽습니다. (데이터 수집 관제 화면은 2026-12-26에 작업공간에서 내렸고 수집은 계속합니다. 내리기 전에는 AI 사용량과 이 표의 작업(n8n, 홈서버 등 출처 무관)을 한 목록에서 같은 기준으로 보여줬습니다.)

## 흐름

    5분마다 → List workflows → List executions → Build payload → Save to hojin-apps

| 노드 | 하는 일 |
| --- | --- |
| 5분마다 | Schedule Trigger |
| List workflows | `GET http://127.0.0.1:5678/api/v1/workflows?limit=250&excludePinnedData=true`, `nextCursor`로 최대 10페이지 |
| List executions | `GET …/api/v1/executions?limit=250&includeData=false`, 한 번만 실행, 실패해도 다음 노드로 진행 |
| Build payload | 워크플로 구조와 실행 상태만 추려 하나의 JSON으로 만듦(코드는 워크플로 JSON 안에 있음) |
| Save to hojin-apps | `select public.pipeline_ingest_n8n($1::jsonb)`, 기존 "Postgres account" 자격증명(quota_ingest) |

이 워크플로는 성공한 실행을 저장하지 않도록(`saveDataSuccessExecution: none`) 설정되어 있어 자기 실행으로 기록이 쌓이지 않습니다. 실패한 실행은 n8n에 남습니다.

## 저장되는 내용

워크플로마다 `pipeline_inventory`에 한 줄이 저장됩니다.

- `name`, `active`, `present`(목록에서 사라지면 false)
- `nodes`: 노드마다 `{id, name, type, x, y, disabled}`. `name`은 n8n 화면에 붙인 이름("사용량 저장" 등), `x`·`y`는 n8n 편집기의 위치라 웹에서 같은 배치로 흐름도를 그릴 수 있습니다. 최대 150개. 스티키 노트는 단계가 아니라서 뺍니다.
- `edges`: `{from, to, kind}`. `kind`는 연결 종류(`main`, AI 에이전트의 `ai_languageModel`·`ai_tool` 등). 최대 400개.

노드의 파라미터, 자격증명, 핀 데이터, 실행 데이터는 저장하지 않습니다. 이름은 제어 문자를 지우고 120자로 자릅니다.

실행은 `pipeline_run_history`에 `{execution_id, workflow_id, status, started_at, stopped_at, mode}`로 저장되고, 30일이 지난 기록은 저장할 때마다 지웁니다. `pipeline_sync_sources.last_seen_at`이 마지막 수집 시각이라 웹은 30분 넘게 갱신이 없으면 수집 지연으로 표시합니다.

## 안전장치

- 워크플로 목록을 읽지 못하면 워크플로가 실패로 끝나고 아무것도 저장하지 않습니다. 기존 목록은 그대로입니다.
- 목록이 10페이지(2,500개)에서 잘리면 `complete: false`로 저장해 보이지 않은 워크플로를 삭제로 처리하지 않습니다.
- 보관된 워크플로(`isArchived`)는 목록에서 뺍니다. 전체 목록을 읽은 다음 회차에 `present=false`가 됩니다.
- 실행 목록은 최신 250건만 봅니다. 5분 사이에 250건 넘게 실행되면 일부가 빠질 수 있습니다.

## 쓰기 함수

`public.pipeline_ingest_n8n(p_payload jsonb)`(마이그레이션 `20261219032135_pipeline_ingest_n8n.sql`)는 SECURITY DEFINER 함수입니다. 소유자 UUID, 소스 ID `home-n8n`, 관측 시각(`now()`)을 함수 안에서 고정하고, 행 모양·개수·크기를 확인한 뒤 기존 `pipeline_ingest`를 호출합니다. quota_ingest는 이 함수의 실행 권한만 받고 pipeline 테이블에는 직접 접근하지 못합니다.

## 연결 (한 번)

1. hojin-apps에 마이그레이션을 적용합니다. 실행 권한(`grant execute ... to quota_ingest`)도 같은 파일에 들어 있습니다. hojin-apps에는 2026-12-19에 적용됐습니다.

2. n8n 설정 > n8n API에서 이 수집 전용 API 키를 만들고, 자격증명 "n8n account"(유형 n8n API, Base URL `http://127.0.0.1:5678/api/v1`)에 넣습니다. 범위를 고를 수 있으면 `workflow:list`, `workflow:read`, `execution:list`만 줍니다. 키는 n8n 자격증명 안에만 둡니다.
3. `n8n/pipeline-collector.workflow.json`을 가져오고, 두 HTTP 노드에 "n8n account", 마지막 노드에 "Postgres account"를 고른 뒤 한 번 수동 실행해 결과를 확인하고 활성화합니다.

n8n API가 꺼져 있으면(`N8N_PUBLIC_API_DISABLED=true`) 목록을 읽을 수 없습니다.

## 테스트

    npm test

워크플로 JSON 안의 Build payload 코드를 그대로 꺼내 실행합니다.
