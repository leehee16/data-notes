# 클립보드 서비스
- 블로그와 클립보드는 현재 프로젝트 아래 서로 독립된 기능이다. hojin-records는 데이터·기록 중심의 별도 프로젝트이며 이 코드에 합치지 않는다. 기존 블로그 주소와 Google 콜백을 보존한다.
- /clipboard 또는 /data-notes/clipboard/를 즐겨찾기하거나 아이폰 홈 화면에 추가한다. 처음 로그인한 뒤 텍스트나 링크를 직접 붙여넣어 저장한다. Ctrl/⌘+Enter로도 저장할 수 있다.
- 본문과 저장 시각의 원본은 공개 스키마의 RLS 적용 clipboard_items 테이블이다. 로그인한 관리자도 자신의 항목만 볼 수 있다. DB에서 저장 성공을 응답한 뒤에만 성공을 표시한다.
- 행 추가(또는 삭제) 후 비공개 clipboard:<user UUID> 채널에 changed 신호를 보낸다. 본문은 WebSocket 메시지에 싣지 않는다. 열린 화면은 신호를 받으면 DB 목록을 다시 조회한다. 첫 실행·재연결·탭 복귀 때도 읽으므로 이벤트 자체를 보관하거나 재생할 필요가 없다.
- 다음 단계의 iPhone '공유 → Clipboard로 보내기'는 별도 HTTPS 쓰기 경로와 기기별 폐기 가능한 쓰기 전용 토큰이 필요하다. Google/Supabase 로그인 토큰, 관리자 키, URL 쿼리에 본문을 넣지 않는다. 읽음 확인, OS 클립보드 감시, 메시지 브로커는 이 범위에 포함되지 않는다.

## 화면: 왼쪽 분류 목록

클립보드 화면은 왼쪽에 분류 목록(전체, 분류 전, 만든 순서의 분류와 개수)을 두고, 고른 분류의 항목을 오른쪽에 최신순으로 보여 준다. 항목에는 타이틀, 원문, 시간, 적은 곳(브라우저 · OS)이 보이고 '전체'에서는 분류 이름도 적는다. 누르면 원문이 복사된다.

- **수정**(연필): 타이틀·분류·원문을 고친다. `save_clipboard_item` RPC가 마지막으로 읽은 갱신 시각을 비교해 저장한다. 사람이 저장한 항목은 `source='manual'`이라 규칙 정리 작업이 다시 덮지 않는다.
- **분류 관리**(분류 목록 맨 아래): `clipboard_categories`에 분류를 만들고 지운다. 항목의 분류 값은 `clipboard_item_insights.category`에 key로 둔다. 분류를 지워도 항목은 남고 '분류 전'으로 보인다.
- **보관함·휴지통**: 화면 위 글자 버튼. 휴지통 항목은 30일 뒤 `clipboard-housekeeping` 작업이 지운다.

내 메모와 AI 정리 패널은 화면에서 뺐다(2026-12). `clipboard_item_memos`와 AI 결과 테이블은 그대로 남아 있다. 배포 전 `_supabase/migrations/20261222235500_clipboard_categories.sql`을 대상 DB에 적용한다.

## 이미지·파일

파일은 비공개 버킷 `clipboard-files`(하나에 50MB)에 두고, `clipboard_items`에는 파일 이름(content)과 `file_path`·`file_type`·`file_size`만 적는다. 화면에서는 붙여넣거나 끌어 놓으면 저장되고, 이미지는 누르면 클립보드에 복사, 다른 파일은 내려받는다. 항목과 보관본이 모두 지워진 파일은 매시간 `clipboard-files-cleanup`이 edge function `clipboard`(`?cleanup=1`)를 불러 저장소에서 지운다. 파일 항목은 글 분류 작업 대상이 아니다.
