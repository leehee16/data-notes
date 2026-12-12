# 관리자 임시글

전용 프로젝트에서 migrations/202612120001_blog_drafts.sql을 적용한다. 공개 회원가입은 끄고, 관리자가 사전에 만든 계정에 서버의 Admin API로 app_metadata.blog_admin을 JSON boolean true로 설정한다. 권한 변경 뒤에는 새 액세스 토큰으로 로그인한다.

_config.yml의 blog_admin.url에 전용 HTTPS 프로젝트 주소, blog_admin.publishable_key에 sb_publishable_ 공개 키를 넣고 Pages를 빌드한다. 화면은 /data-notes/admin/이다. 서비스 역할 키는 서버 전용이다. 임시글은 blog_drafts에만 저장된다.

admin/vendor/editor-deps.js는 @supabase/supabase-js 2.120.0과 markdown-it 15.0.3을 esbuild 0.28.2로 번들한 파일이다. 진입 모듈의 내보내기는 다음과 같다.

~~~js
export { createClient } from '@supabase/supabase-js';
export { default as MarkdownIt } from 'markdown-it';
~~~

빌드 옵션은 --bundle --format=esm --platform=browser --minify --legal-comments=eof 이며 라이선스는 admin/vendor/LICENSES.txt에 있다.
