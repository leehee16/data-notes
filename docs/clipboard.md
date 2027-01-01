# 클립보드 서비스
- 블로그와 클립보드는 현재 프로젝트 아래 서로 독립된 기능이다. hojin-records는 데이터·기록 중심의 별도 프로젝트이며 이 코드에 합치지 않는다. 기존 블로그 주소와 Google 콜백을 보존한다.
- /clipboard 또는 /data-notes/clipboard/를 즐겨찾기하거나 아이폰 홈 화면에 추가한다. 처음 로그인한 뒤 텍스트나 링크를 직접 붙여넣어 저장한다. Ctrl/⌘+Enter로도 저장할 수 있다.
- 본문과 저장 시각의 원본은 공개 스키마의 RLS 적용 clipboard.items 테이블이다. 로그인한 관리자도 자신의 항목만 볼 수 있다. DB에서 저장 성공을 응답한 뒤에만 성공을 표시한다.
- 행 추가(또는 삭제) 후 비공개 clipboard:<user UUID> 채널에 changed 신호를 보낸다. 본문은 WebSocket 메시지에 싣지 않는다. 열린 화면은 신호를 받으면 DB 목록을 다시 조회한다. 첫 실행·재연결·탭 복귀 때도 읽으므로 이벤트 자체를 보관하거나 재생할 필요가 없다.
- 다음 단계의 iPhone '공유 → Clipboard로 보내기'는 별도 HTTPS 쓰기 경로와 기기별 폐기 가능한 쓰기 전용 토큰이 필요하다. Google/Supabase 로그인 토큰, 관리자 키, URL 쿼리에 본문을 넣지 않는다. 읽음 확인, OS 클립보드 감시, 메시지 브로커는 이 범위에 포함되지 않는다.

## 화면

클립보드 화면은 [검색] [필터] [분류] 한 줄 아래에 항목을 최신순으로 보여 준다. 필터에서 분류(전체, 분류 전, 정한 순서의 분류와 개수)를 고른다. 항목에는 타이틀, 원문, 시간, 적은 곳(브라우저 · OS)이 보이고 '전체'에서는 분류 이름도 적는다. 줄을 누르면 상세 창이 열리고, 복사는 줄의 복사 버튼(이미지 아닌 파일은 받기)으로 한다. 대시보드 칸도 같다.

- **상세 창**(줄 누르기): `제목 | 분류`와 내용을 고쳐 메모로 쓴다. 분류 이름은 분류 관리에서 고친다. `clipboard.save_item` RPC가 마지막으로 읽은 갱신 시각을 비교해 저장한다. 사람이 저장한 항목은 `source='manual'`이라 규칙 정리 작업이 다시 덮지 않는다.
- **분류**(필터 옆 버튼): 분류를 만들고, 이름을 바꾸고, 끌어서 순서를 정하고, 지운다. 목록은 `clipboard.categories`(key, name, position)이고, 지워도 항목은 남아 '분류 전'으로 보인다.
- **보관함·휴지통**: 화면 위 글자 버튼. 휴지통 항목은 30일 뒤 `clipboard-housekeeping` 작업이 지운다.

내 메모와 AI 정리 패널은 화면에서 뺐다(2026-12). `clipboard_item_memos`와 AI 결과 테이블은 그대로 남아 있다. 배포 전 `supabase/migrations/20261222234759_clipboard_categories.sql`과 `20261223132624_clipboard_category_manage.sql`을 대상 DB에 적용한다.

## 자동 분류를 붙일 때

- 항목에는 분류 이름이 아니라 바뀌지 않는 key가 `clipboard.item_insights.category`에 적힌다. 이름과 순서를 바꿔도 항목과 규칙의 연결은 끊기지 않는다.
- 규칙은 `clipboard.categories.id`를 가리키는 별도 표에 둔다(분류를 지우면 규칙도 함께 지워지게). 분류 표에는 규칙 칸을 섞지 않는다.
- 무엇이 분류했는지는 `clipboard.item_insights.source`(`manual`·`rules`·`llm`)에 남는다. `manual`은 자동 작업이 덮지 않는다.
- 규칙 작업은 분류 목록을 코드에 적지 말고 `clipboard.categories`에서 읽는다.

## 이미지·파일

파일은 비공개 버킷 `clipboard-files`(하나에 50MB)에 두고, `clipboard.items`에는 파일 이름(content)과 `file_path`·`file_type`·`file_size`만 적는다. 화면에서는 붙여넣거나 끌어 놓으면 저장되고, 줄의 버튼으로 이미지는 클립보드에 복사, 다른 파일은 내려받는다. 항목과 보관본이 모두 지워진 파일은 매시간 `clipboard-files-cleanup`이 edge function `clipboard`(`?cleanup=1`)를 불러 저장소에서 지운다. 파일 항목은 글 분류 작업 대상이 아니다.
