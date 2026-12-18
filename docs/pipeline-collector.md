# n8n 파이프라인 관제 수집기

워크플로마다 태그·로그 노드·코드를 추가하지 않습니다. 수집기 하나가 n8n의 목록 API에 보이는 활성/비활성 워크플로와 최근 실행을 읽고 Supabase에 업서트합니다. 웹은 그 요약만 읽습니다.

## 연결 (서버에서 한 번)

Node.js 20 이상에서 사용합니다. 마이그레이션을 적용한 뒤 작업공간 소유자 UUID, n8n URL/API 키, Supabase URL과 서버 전용 쓰기 자격증명을 환경 변수로 설정합니다. 키를 저장소·브라우저·실행 출력에 넣지 마세요. n8n에서는 가능하면 `workflow:list`, `execution:list`만 허용하는 키를 사용합니다. 사용 중인 n8n 에디션에 키 범위 제한이 없다면 키를 로컬 수집기에만 두고 n8n API를 외부에 열지 않습니다. Supabase 비밀 키가 필요한 환경이라면 읽기·쓰기에 광범위한 권한이 있으므로 해당 서버의 보호된 환경에만 보관합니다.

    N8N_URL=http://127.0.0.1:5678
    N8N_API_KEY=...
    SUPABASE_URL=https://PROJECT.supabase.co
    SUPABASE_WRITER_KEY=...
    PIPELINE_OWNER_ID=...
    PIPELINE_SOURCE_ID=home-n8n

`PIPELINE_SOURCE_ID`는 n8n 서버 한 대의 고정 이름입니다. 여러 서버는 서로 다른 ID를 사용합니다. n8n HTTP는 루프백만 허용하고 그 외 주소는 HTTPS가 필요합니다.

### 서버 전용 쓰기 권한 (권장)

`psql`이 설치되어 있으면 `PIPELINE_WRITER=psql`을 지정하고 DB의 `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSFILE` 및 필요시 `PGSSLROOTCERT`를 환경 파일에 지정합니다. 연결 대상은 Supabase의 직접 연결 또는 세션 풀러를 사용하고, 서버 인증서 검증(`verify-full`)은 강제됩니다. 암호 파일 권한은 0600으로 설정합니다. 운영자가 전용 LOGIN 역할을 먼저 만들고 해당 역할에는 아래 두 권한만 부여합니다. 앱 사용자·브라우저 역할에는 부여하지 않습니다.

    GRANT USAGE ON SCHEMA public TO pipeline_ingest_worker;
    GRANT EXECUTE ON FUNCTION public.pipeline_ingest(uuid,text,jsonb,jsonb,boolean,timestamptz) TO pipeline_ingest_worker;

이 전용 역할에는 테이블 직접 권한을 주지 않습니다. RPC 실행 권한 자체는 신뢰하는 수집기 서버에만 부여합니다. 서비스 키 방식은 REST 대안입니다. 역할 생성과 암호 배포는 호스트 연결 작업이며 코드에 포함하지 않습니다.

한 번 실행:

    node --env-file=/path/to/pipeline-collector.env scripts/pipeline-collector.mjs

호스트에서는 예를 들어 systemd timer 또는 cron을 **5분마다** 실행하도록 구성하고 중복 프로세스를 막습니다. 아래는 환경 파일을 보호한 뒤 cron에 등록할 예이며 경로를 실제 절대 경로로 변경합니다.

    */5 * * * * /usr/bin/flock -n /path/to/pipeline-collector.lock /usr/bin/node --env-file=/path/to/pipeline-collector.env /path/to/data-notes/scripts/pipeline-collector.mjs

수집기는 목록 페이지를 순회하며, 한 번에 정해진 상한까지만 받습니다. 목록이 잘리거나 실패하면 보이지 않은 워크플로를 삭제된 것으로 처리하지 않습니다. 실행 목록은 최신 최대 300건까지만 비교하므로 한 실행 사이에 그보다 많이 발생하면 누락될 수 있습니다. n8n에 이미 저장되지 않았거나 정리된 실행은 복구하지 않습니다. 화면의 산출물 저장 여부는 실행 성공만으로 판정하지 않습니다.

테스트:

    node --test scripts/pipeline-collector.test.mjs

참고: [n8n REST API 문서](https://github.com/n8n-io/n8n-docs/blob/main/docs/connect/n8n-api/api-reference.md), [실행 목록 API](https://docs.n8n.io/connect/n8n-api/executions).
