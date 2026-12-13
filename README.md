# 데이터 작업 노트

GitHub Pages용 초안. 예시에는 가상 데이터만 사용합니다.

글을 추가할 때는 `_posts` 안에 날짜와 슬러그로 이름을 만든 Markdown 파일을 추가합니다.

로컬: Ruby/Bundler 환경에서 bundle install, bundle exec jekyll serve.

공개 여부를 승인한 후 GitHub 저장소의 Settings → Pages에서 main 브랜치의 루트를 게시 소스로 지정합니다. 공개 전에는 개인 자료를 커밋하지 마세요.

## Next.js 검토 브랜치

Node.js 22 이상에서 `npm ci && npm run build && npm start`를 실행하고
`/data-notes/`를 연다. Next.js 앱은 기존 `_posts` 원본을 읽고 관리자 페이지는
기존 이메일 로그인·복구·임시저장 모듈을 그대로 로드한다. Vercel 프로젝트에 연결할 경우
Root Directory는 저장소 루트, Framework는 Next.js이다. 새 도메인의 sessionStorage는
기존 Pages 도메인과 별개이므로 새 도메인에서 다시 로그인한다.

기본 설정에서는 기존 공개 URL과 publishable 키를 사용한다. 격리 프로젝트를 사용하려면
서버 환경 변수 `BLOG_SUPABASE_URL`과 `BLOG_SUPABASE_PUBLISHABLE_KEY`를 함께 지정한다.
별도 프로젝트에 두 SQL 마이그레이션을 순서대로 적용하고 `BLOG_PREVIEW_PUBLISH=1`을
지정한 경우에만 발행 버튼과 공개 스냅샷 조회가 활성화된다. 저장한 리비전을 명시적으로
발행하면 다음 페이지 요청이 스냅샷을 읽는다. 도메인 및 인증 복구 허용 주소는 별도 전환 작업이다.

## 관리자 Google 로그인

기존 관리자의 Supabase 사용자 UUID를 기준으로 초안 소유권과 RLS가 적용된다. Google에서
검증된 이메일은 기존 관리자의 확인된 이메일과 일치해야 한다. 같은 이메일의 기존 계정에
Google identity가 연결되었는지와 UUID가 기존 값과 일치하는지 최초 로그인 후 확인한다.
다른 UUID에 관리자 권한을 복사하거나 초안 작성자를 변경하지 않는다.

1. Supabase Auth에서 신규 사용자 가입을 끈 상태로 유지한다. Google 공급자를 활성화하고
   OAuth 클라이언트 정보를 Supabase Dashboard에만 입력한다.
2. Google Cloud 웹 클라이언트의 승인된 리디렉션 URI에는 Supabase의
   `https://wdbkbzholdoenplilwni.supabase.co/auth/v1/callback`을 등록한다.
3. Supabase Auth의 추가 Redirect URLs에는
   `https://data-notes-peach.vercel.app/data-notes/admin/google/callback/`을 정확히 등록한다.
   기존 비밀번호 복구용 Site URL과 허용 주소는 유지한다.
4. Vercel의 `BLOG_GOOGLE_CALLBACK_URL`에 3번의 전체 URL을 지정한다. 공급자 비활성,
   신규 가입 허용, 설정 조회 실패, 다른 배포 도메인에서는 버튼이 표시되지 않는다.

OAuth는 같은 탭의 sessionStorage에 저장된 PKCE verifier로 코드를 교환한다. 이메일·비밀번호와
암시적 비밀번호 복구는 기존 경로를 사용한다. Google Client Secret이나 서비스 역할 키를
프런트엔드 또는 저장소에 넣지 않는다.

공개·관리자 화면의 토큰, 부품과 사용 예시는 [디자인 시스템](DESIGN_SYSTEM.md)에 정리한다.
