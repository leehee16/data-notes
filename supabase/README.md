# 관리자 임시글

`migrations/`의 파일 이름은 hojin-apps에 기록된 마이그레이션 버전과 같다(2026-12-30 대조). 산 것이 그대로 담긴 데이터 수정 두 파일(`20261221090115`, `20261221090805`)은 설명만 두고, 원문은 비공개 레포 hojin-dw의 `hojin-apps/applied/`에 있다.

## GitHub으로 배포하기

Supabase의 GitHub 연동을 켜면 main에 머지할 때 `migrations/`의 새 파일이 적용되고 `config.toml`에 적은 함수가 배포된다.

- **DB 바꾸기:** `migrations/<UTC 시각 14자리>_<이름>.sql`을 새로 만들어 PR로 올린다. SQL 편집기나 MCP의 `apply_migration`으로 바로 적용하지 않는다. 기록에만 있고 파일이 없는 버전이 생기면 다음 배포가 마이그레이션 단계에서 멈춘다.
- **함수 바꾸기:** `functions/`를 고쳐 PR로 올린다. 새 함수는 `config.toml`에도 적는다. 손으로 배포한 것은 다음 머지 때 저장소 내용으로 덮인다.

전용 프로젝트에서 migrations/20261212065207_blog_drafts.sql을 적용한다. 공개 회원가입은 끄고, 관리자가 사전에 만든 계정에 서버의 Admin API로 app_metadata.blog_admin을 JSON boolean true로 설정한다. 권한 변경 뒤에는 새 액세스 토큰으로 로그인한다.

_config.yml의 blog_admin.url에 전용 HTTPS 프로젝트 주소, blog_admin.publishable_key에 sb_publishable_ 공개 키를 넣는다. 화면은 /data-notes/admin/이다. 서비스 역할 키는 서버 전용이다. 임시글은 blog.drafts에만 저장된다.

admin/vendor/editor-deps.js는 @supabase/supabase-js 2.120.0과 markdown-it 15.0.3을 esbuild 0.28.2로 번들한 파일이다. 진입 모듈의 내보내기는 다음과 같다.

~~~js
export { createClient } from '@supabase/supabase-js';
export { default as MarkdownIt } from 'markdown-it';
~~~

빌드 옵션은 --bundle --format=esm --platform=browser --minify --legal-comments=eof 이며 라이선스는 admin/vendor/LICENSES.txt에 있다. 다시 만들 때는 `npm run vendor:editor-deps`(scripts/build-editor-deps.mjs)를 쓴다. 같은 버전을 고정해 설치하지만 하위 의존성 버전이 달라질 수 있으므로 커밋 전에 로그인과 편집을 확인한다.

## 쿼리 실행

`functions/run-query`는 쿼리 편집기에서 hojin-apps를 고른 쿼리를 실행합니다. 주인 로그인만 받고, 읽기 전용으로 한 문장, 10초, 500줄까지입니다. hojin-dw의 같은 이름 함수(레포 hojin-infra)와 같은 코드입니다. 새 키는 쓰지 않습니다.

## 글 관리 목록

`20261215101945_blog_draft_management.sql`은 기존 임시글에 주제(복수), 갱신 시각과 휴지통 상태를 추가합니다. 기존 글의 수정 시각은 소급해 채우지 않습니다. 이전 행은 목록에서 작성 날짜를 사용합니다.

글 관리에서는 소유자의 목록 정보만 먼저 읽고, 본문은 제목으로 글을 열 때 읽습니다. 휴지통은 복원 가능한 상태 변경입니다. 이 목록은 기존 정적 블로그 글이 아니라 `blog.drafts`를 관리합니다.

**예약글**은 쓸 글의 제목과 메모를 먼저 적어 둔 글입니다. `blog.drafts.is_planned`가 `true`이고 메모는 `body`에 있습니다(`20261228224506_planned_posts.sql`). '글쓰기'를 누르면 `false`가 되어 글 목록으로 옮겨집니다.

'공개'에서 고른 순간의 글은 `blog.publications`에, 함께 공개한 코멘트와 답은 `blog.publication_comments`에 담깁니다(`20261224073532_post_publications.sql`). 그 뒤에 고친 글은 '공개'에서 다시 저장해야 나갑니다. 휴지통에 있는 동안에는 공개한 글도 보이지 않고, 되살리면 다시 보입니다.

코멘트 판(한 사람이 한 글에 단 코멘트 한 벌)은 기존 데이터 호환을 위해 `blog.comment_sets`에 남기고 화면에서는 숨기며, 글의 지난 버전은 `blog.draft_versions`에, 답글은 `blog.comments.reply_to`에 담깁니다(`20261228225410_comment_sets_replies_and_versions.sql`). 버전은 트리거 `keep_version`이 남기고, 같은 사람이 10분 안에 저장한 것은 한 버전입니다.

글의 이미지는 비공개 버킷 `images`와 표 `images`에 있습니다(`20261226084748_images.sql`). 공개된 글이 쓰는 것은 `blog.publication_images`이고, 방문자는 이것만 `/images/<번호>/`로 봅니다. `functions/images`는 에이전트가 주소로 넣은 이미지를 받아 둡니다. 물건·프로덕트·기록에 붙이는 파일은 비공개 버킷 `files`와 표 `life.file`에 있습니다(`20261229044320_files_and_free_attributes.sql`).

글마다 하나인 **카테고리**는 표 `blog.categories`에 있고 글·공개본·묶음은 `category_id`로 가리킵니다(`20261228100058_blog_categories.sql`). 옛 글자 칸 `category`는 옛 화면을 위해 남아 있고 트리거가 늘 맞춥니다. 복수 **태그**는 `topics` 열을 사용합니다. 태그 이름은 표 `public.tag` 하나를 글과 프로덕트가 같이 쓰고, `blog.tags`와 `purchase.tags`는 그 표를 보는 뷰입니다(`20261230002655_shared_tags.sql`). 작업일지의 테스크 번호, 에픽(`work.epic`), 태그(`work.task_tag`)는 `20261230002732_worklog_numbers_epics.sql`에 있습니다. MCP의 `log_task`, `list_tasks`가 받는 에픽과 태그는 `20261230002816_worklog_tools_epics_tags.sql`에 있습니다. 웹 화면의 작업일지 쓰기도 같은 `work.log_task`를 부르고, 상세 팝업에서 에픽과 태그를 고치는 `work.set_task_epic`, `work.set_task_tags`는 `20261230014037_worklog_web_edit.sql`에 있습니다. `20261215102846_blog_draft_insert_tags.sql` 적용 후 새 글을 처음 임시저장할 때도 태그를 함께 저장합니다. 두 필드 모두 선택 사항입니다.

계정과 권한은 표 `account`와 `account_access`에 있습니다(`20261228104625_accounts.sql`). 메뉴의 규칙은 `account_area`에 있습니다(`20261229123646_account_permissions.sql`). MCP 도구는 `mcp_tool`, 에이전트에 켜 둔 것은 `account_tool`에 있습니다(`20261229123841_account_tools.sql`, `20261229124218_agent_writing_tools.sql`). `functions/account-create`는 '계정 관리'의 '계정 추가'입니다. 새 키는 쓰지 않습니다. `blog_writers`는 옛 이름을 위한 뷰입니다. `functions/account-password`는 '계정 관리'에서 다른 계정의 비밀번호를 정합니다. 새 키는 쓰지 않습니다.
