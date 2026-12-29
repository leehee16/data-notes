# hojinlee.com

일상에서 발생하는 데이터를 수집하고, 관리하고, 활용하기 위한 개인 데이터 플랫폼입니다.

내가 가진 것, 내가 한 일, 내가 쓴 글을 서로 연결하며 세컨드 브레인과 개인 데이터 웨어하우스, 블로그를 한곳에 통합하는 실험을 하고 있습니다.

[홈](https://hojinlee.com/) · [전체 글](https://hojinlee.com/notes/) · [작업공간](https://hojinlee.com/workspace/)

## 지금 집중하는 일

**지금 내가 가진 물건은 무엇이고, 그 물건에는 어떤 일이 있었을까?**

같은 모델의 키보드를 두 번 샀다면 프로덕트는 하나, 물건은 두 개입니다. 하나를 다른 사람에게 줘도 두 번의 구매 기록은 그대로 남습니다.

| 구분 | 기록하는 내용 | 키보드 예시 |
| --- | --- | --- |
| [물건](admin/features/things/) | 개별 물건의 별칭, 소유 여부, 시리얼 번호, 보증서 | 집에서 쓰는 키보드, 친구에게 준 키보드 |
| [프로덕트](admin/features/purchases/) | 같은 제품이 공유하는 이름, 분류, 태그, 속성 | 모델명, 키 배열, 스위치 종류 |
| [구매](admin/features/purchases/purchases-model.js) | 언제, 어디서, 얼마에 샀고 어떻게 받았는지 | 첫 주문과 두 번째 주문의 결제·배송 내역 |

물건을 열면 주문·발송·도착과 소유 상태 변경 이력이 자동으로 표시됩니다. 수리한 날처럼 직접 남긴 기록과 사진도 시간순으로 함께 볼 수 있습니다.

## 기능 트리

- **물건과 구매**
  - 물건 — 보유 목록, 내구재·소모품 구분, 수량, 개별 속성, 기록과 파일
  - 프로덕트 — 같은 상품 연결·분리, 카테고리 트리, 태그, 공통 속성
  - 구매 — 주문 검토, 결제·배송 내역, 수령 확인, 변경 이력과 되돌리기
- **일상과 기록**
  - 타임라인 — 주문·결제, 배송, 생활 기록, 메일, 클립보드, 활동, 글을 날짜별로 탐색
  - 트래커 — 일별 기록, 잔디와 달력, 마지막 기록 이후 경과일, 결제 내역 연동
  - 클립보드 — 텍스트·파일 저장, 분류, 검색, 보관과 복원
  - 대시보드 — 새 글과 주문 수신함, 오늘의 활동, 이동 경로 지도, Claude 사용량
- **글쓰기와 블로그**
  - 편집기 — Markdown, 이미지, 표, 차트, 수식, ERD, SQL 조회 결과
  - 글 관리 — 자동 저장, 버전, 문단별 코멘트와 답글, 글 묶음, 링크와 역링크
  - 공개 블로그 — 글·코멘트 공개 범위, 검색, 카테고리 탐색, 홈에 글과 기능 고정
- **데이터와 운영**
  - DB 구조 — 테이블·컬럼 검색, 관계도, 데이터 흐름, 컬럼 값 조회
  - 통계 — 방문자·봇·계정별 이용 현황, 유입 경로, 페이지별 조회
  - 계정과 AI — 기능별 접근 권한, MCP를 통한 글 읽기·작성·수정과 코멘트 조회

## 코드와 문서

| 영역 | 코드 | 문서 |
| --- | --- | --- |
| 공개 사이트 | [Next.js·React](app/) · [서버 로직](lib/) · [Markdown 글](_posts/) | [디자인 시스템](DESIGN_SYSTEM.md) |
| 개인 작업공간 | [기능별 JavaScript 모듈](admin/features/) | [기능 구조](docs/workspace-features.md) · [클립보드](docs/clipboard.md) · [타임라인](docs/timeline.md) |
| 개인 데이터 | [Supabase 마이그레이션](_supabase/migrations/) · [Edge Functions](_supabase/functions/) | [앱 데이터베이스](_supabase/README.md) · [데이터 웨어하우스](_supabase/hojin-dw/README.md) |
| 자동화와 AI | [n8n](n8n/) · [MCP 서버](_supabase/functions/mcp/) | [파이프라인 수집](docs/pipeline-collector.md) · [에이전트 글쓰기](docs/agent-writing.md) |

<details>
<summary>로컬 실행과 테스트</summary>

Node.js 22 이상에서 실행합니다.

```sh
npm ci
npm run dev
```

[로컬 홈](http://localhost:3000/)에서 확인합니다. 테스트와 프로덕션 빌드는 아래 명령으로 실행합니다.

```sh
npm test
npm run build
npm start
```

`npm test`는 `tests/`와 `n8n/`의 테스트를 실행합니다. 개발 서버 시작과 빌드 전에 [admin-assets.mjs](scripts/admin-assets.mjs)가 `admin/`을 `public/admin-assets/`로 복사하고 기능 목록과 CSS를 생성한 뒤 Markdown 편집기를 번들합니다.

`admin/vendor/editor-deps.js`는 저장소에 포함된 번들입니다. [의존성 버전](scripts/build-editor-deps.mjs)을 바꿀 때만 `npm run vendor:editor-deps`로 다시 만들고 로그인과 글 편집을 확인합니다.

</details>

<details>
<summary>환경 변수와 로그인</summary>

| 환경 변수 | 용도 |
| --- | --- |
| `BLOG_SUPABASE_URL`, `BLOG_SUPABASE_PUBLISHABLE_KEY` | [기본 공개 설정](_config.yml) 대신 사용할 Supabase 프로젝트입니다. 두 값을 함께 지정합니다. |
| `DATA_NOTES_SITE_ORIGIN` | 공개 사이트의 기본 주소입니다. 기본값은 `https://hojinlee.com`입니다. |
| `BLOG_GOOGLE_CALLBACK_URL` | Google 로그인 콜백 전체 주소입니다. 설정하지 않으면 Google 버튼을 숨깁니다. |

운영 환경 변수는 Vercel에 설정합니다. 서비스 역할 키와 Google Client Secret은 프런트엔드나 저장소에 넣지 않습니다.

- 공개 회원가입은 꺼 둡니다. Supabase 사용자 UUID와 RLS로 초안 접근을 제한하고, 에이전트에는 기능별 권한을 부여합니다.
- 이메일 로그인과 비밀번호 복구는 `/admin/`에서 합니다. Supabase Auth의 Redirect URLs에 `https://hojinlee.com/admin/`을 등록합니다.
- Google 로그인은 Supabase에서 공급자를 켜고 OAuth 클라이언트 정보를 설정합니다. Google Cloud에는 `https://wdbkbzholdoenplilwni.supabase.co/auth/v1/callback`을 승인된 리디렉션 URI로 등록합니다.
- Supabase Redirect URLs와 `BLOG_GOOGLE_CALLBACK_URL`에는 `https://hojinlee.com/admin/google/callback/`을 사용합니다. Google 버튼은 등록한 출처에서만 표시됩니다. 관리자 로그인에는 기존 관리자 이메일과 일치하는 Google 인증 이메일을 사용합니다.

</details>

<details>
<summary>브랜치와 배포</summary>

작업 브랜치와 PR의 기준은 `main`입니다. Vercel 프로젝트 `data-notes`는 저장소 루트에서 Next.js 앱을 빌드합니다. Git 연결 시 `main`에 병합하면 자동 배포되며, 연결하지 않은 경우 Vercel 대시보드나 API에서 직접 배포합니다.

기존 `/data-notes/` 주소는 [리디렉션 설정](next.config.mjs)에 따라 루트 경로로 이동합니다. 2026년 12월 29일에 `production`을 `main`으로 합쳤고, 이전 Jekyll 사이트는 [8078ebc](https://github.com/leehee16/hojinlee.com/tree/8078ebc)에 남아 있습니다.

</details>
