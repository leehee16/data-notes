# 계정별 알림 연결

코멘트 담당자는 새 스레드·재개 시, 메시지 담당자는 수신자에게 메시지를 저장할 때 아래 내부 함수를 같은 트랜잭션에서 호출한다. 일반 로그인에는 발행 실행 권한이 없다. 서버가 검증한 트리거 또는 제한된 DB 함수에서 호출한다.

    perform account_inbox.publish(recipient_key, actor_key, event_kind, source_uuid, event_key);

종류는 comment.created, comment.reopened, message.received다. source_uuid는 원본 코멘트 또는 메시지의 UUID다. 새 코멘트·메시지는 원본 ID를 이벤트 키로 쓸 수 있다. 재개에는 전환마다 새로 저장된 이벤트 ID를 쓰고 재시도에는 같은 값을 보낸다. 생성 요청 자체의 멱등성은 원본 쪽에서 보장한다.

수신자·종류·이벤트 키 조합은 유일하다. PostgreSQL 행 정책이 매번 현재 수신자와 원본 접근을 확인한다. 메시지 마이그레이션은 account_inbox.notifications에 message.received 전용 SELECT 정책을 추가한다. 조건은 kind, source_id, 현재 접근 가능한 원본 메시지 및 실제 수신자 일치를 모두 포함한다. 정책을 추가하기 전에는 메시지 행이 보이지 않는다.

## 웹·MCP 공통 API

- public.list_notifications(p_before bigint = null, p_limit integer = 50) → id(문자열), kind, actor, source_id, created_at, read_at. 최신 순. 다음 페이지에는 마지막 id를 p_before로 보낸다.
- public.notification_unread_count() → 현재 보이는 안 읽은 건수.
- public.mark_notifications_read(p_id bigint, p_all boolean = false) → 실제로 바뀐 건수. 전체 읽음은 null,true를 명시한다.
- 알림센터는 기존 dashboard 조회 권한으로 연다. 원문은 각 기능의 권한을 적용한다. 개인 읽음 도구는 dashboard 조회 권한과 별도로 에이전트 도구 허용 목록에 등록해야 한다.
- 개인 방송 채널 inbox:<로그인 UUID>의 changed 신호를 받거나 다시 연결되면 DB를 읽는다. 송신·저장은 브라우저 연결과 독립적이다.
- 코멘트·메시지 기능의 화면 모듈과 MCP 핸들러는 각각 별도 파일에 두고 통합 시 공통 화면과 서버 레지스트리에서 연결한다.

## 검증
격리된 빈 PostgreSQL 데이터베이스에서 저장소 루트 기준으로 psql -X -v ON_ERROR_STOP=1 -f tests/sql/account-inbox.sql 을 실행한다. 테스트가 모형 인증 계정과 원본을 만들고 마지막에 롤백한다. 운영 DB에는 실행하지 않는다. 실제 로그인·Realtime 전달·MCP 허용 목록 검증은 두 기능 PR 통합 시 별도 수행한다.
