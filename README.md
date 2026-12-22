# 데이터 작업 노트

공개 블로그와 로그인한 소유자 전용 작업공간을 함께 담은 Next.js 앱이다. 주소는
`https://hojinlee.com/data-notes/`이고(`/`는 이 주소로 넘어간다) 모든 경로는 `/data-notes` 아래에 있다.
`www.hojinlee.com`은 `hojinlee.com`으로, `data-notes-peach.vercel.app`도 계속 같은 앱을 연다.

## 브랜치와 배포

- `production`이 실제 사이트의 원본이다. 작업 브랜치는 `production`에서 만들고 PR도 `production`으로 보낸다.
- Vercel 프로젝트 `data-notes`가 `production`을 프로덕션으로 배포한다. Root Directory는 저장소 루트, Framework는 Next.js다.
  Vercel 프로젝트가 이 저장소에 Git 연결되어 있어야 머지할 때 자동 배포된다. 연결이 없으면 Vercel 대시보드나 API로 `production`을 직접 배포한다.
- `main`은 2026-12-12의 예전 Jekyll 사이트다. GitHub Pages(`leehee16.github.io/data-notes`)가 아직 이 브랜치를 게시한다. 비밀번호 복구 메일이 Supabase Site URL로 돌아갈 때를 대비해 남겨 둔다.

## 구조

| 경로 | 내용 |
| --- | --- |
| `app/` | 공개 홈·글 페이지(React), 작업공간·관리자·클립보드·수집 현황·트래커·택배·타임라인 화면(라우트 핸들러) |
| `_posts/` | 공개 글 원본 Markdown. `YYYY-MM-DD-슬러그.md`로 추가한다 |
| `admin/` | 관리자·작업공간 화면의 브라우저 모듈과 `index.html` 템플릿(Liquid). 작업공간 화면은 `admin/features/<기능>/`에 하나씩 있다([작업공간 기능 폴더](docs/workspace-features.md)). 빌드 전에 `public/admin-assets/`로 복사된다 |
| `admin/vendor/` | Supabase 클라이언트와 markdown-it 번들(`editor-deps.js`)과 라이선스 |
| `lib/` | 서버 쪽 설정, 글 읽기, 공개 URL, Google 로그인, 작업공간 틀 |
| `_config.yml` | 관리자 화면이 쓰는 Supabase 공개 설정(URL과 publishable 키) |
| `_supabase/migrations/` | hojin-apps에 적용된 마이그레이션. 파일 이름은 DB에 기록된 버전과 같다 |
| `_supabase/hojin-dw/` | hojin-dw에 적용·배포할 SQL과 엣지 함수 |
| `n8n/` | n8n 파이프라인 관제 수집 워크플로와 테스트 |
| `scripts/` | 빌드 보조 스크립트와 택배 워커 테스트 |
| `docs/` | 기능별 설명: [작업공간](docs/personal-workspace.md), [클립보드](docs/clipboard.md), [택배 워커](docs/parcel-worker.md), [파이프라인 수집](docs/pipeline-collector.md), [타임라인](docs/timeline.md) |

화면 토큰과 부품은 [디자인 시스템](DESIGN_SYSTEM.md)에 있다.

## 실행과 테스트

Node.js 22 이상.

    npm ci
    npm run dev        # http://localhost:3000/data-notes/
    npm test           # tests, scripts, n8n 아래 *.test.mjs 전부
    npm run build && npm start

`dev`와 `build`는 먼저 `scripts/admin-assets.mjs`로 `admin/` 파일을 `public/admin-assets/`에 복사하고, 기능 폴더를 모아 작업공간 메뉴(`features/registry.js`)와 `workspace.css`를 만든 뒤 Markdown 편집기를 번들한다.

`admin/vendor/editor-deps.js`는 커밋된 번들이다. 버전을 바꿀 때만 `npm run vendor:editor-deps`로 다시 만들고(`scripts/build-editor-deps.mjs`에 버전 고정), 로그인과 글 편집을 확인한 뒤 커밋한다.

## 환경 변수

값은 Vercel에만 둔다. 저장소에는 이름만 적는다.

| 이름 | 용도 |
| --- | --- |
| `BLOG_GOOGLE_CALLBACK_URL` | 관리자 Google 로그인 콜백 전체 URL. 없으면 Google 버튼을 숨긴다 |
| `BLOG_SUPABASE_URL`, `BLOG_SUPABASE_PUBLISHABLE_KEY` | `_config.yml` 대신 쓸 Supabase 프로젝트. 둘 다 지정해야 한다 |
| `BLOG_PREVIEW_PUBLISH` | `1`이면 별도 Supabase 프로젝트에서 발행 미리보기를 켠다(프로덕션에서는 꺼짐) |
| `DATA_NOTES_SITE_ORIGIN` | 공개 주소의 origin. 기본값은 `https://hojinlee.com` |

서비스 역할 키, Google Client Secret 같은 비밀 값은 프런트엔드와 저장소에 넣지 않는다.

## 관리자 로그인

기존 관리자의 Supabase 사용자 UUID를 기준으로 초안 소유권과 RLS가 적용된다. 공개 회원가입은 끈 상태로 둔다.

- 이메일·비밀번호 로그인과 비밀번호 복구는 `/data-notes/admin/`에서 한다. 복구 메일은 같은 페이지로 돌아오므로
  Supabase Auth의 Redirect URLs에 `https://hojinlee.com/data-notes/admin/`이 있어야 한다.
  없으면 Supabase가 Site URL로 보낸다.
- Google 로그인: Supabase에서 Google 공급자를 켜고 OAuth 클라이언트 정보는 Supabase Dashboard에만 넣는다.
  Google Cloud의 승인된 리디렉션 URI는 `https://wdbkbzholdoenplilwni.supabase.co/auth/v1/callback`,
  Supabase Redirect URLs에는 `https://hojinlee.com/data-notes/admin/google/callback/`을 등록하고
  같은 URL을 `BLOG_GOOGLE_CALLBACK_URL`에 넣는다. Google 버튼은 이 URL과 같은 도메인에서만 보인다. Google에서 검증된 이메일은 기존 관리자 이메일과 같아야 한다.

## 마이그레이션

`_supabase/migrations/`의 파일은 hojin-apps의 `supabase_migrations.schema_migrations`에 기록된 SQL과 바이트 단위로 같다.
`202612120002_preview_publication.sql`만 예외로, 발행 미리보기용 별도 프로젝트에 적용하는 파일이다. 자세한 내용은 [`_supabase/README.md`](_supabase/README.md).
