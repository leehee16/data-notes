# 작업공간 (저장소 leehee16/data-notes)

호진의 블로그 겸 개인 도구·데이터 허브. Next.js 16, 모든 경로는 /data-notes 아래. 구조와 환경 변수는 @README.md.
대화·문서에서는 "작업공간"이라고 부른다. 저장소 이름은 경로에만 쓴다.

## 호진의 규칙
- 요청한 필드·옵션·단계만 만든다. 더 넣고 싶은 게 있으면 만들지 말고 질문으로 묻는다.
- 요청하지 않은 보안 처리(가리기, 마스킹, 숨기기, 추가 확인 단계)를 넣지 않는다.
- 새 API 키·토큰·자격증명을 만들지 않는다. 있는 것을 쓴다. 꼭 필요하면 만들기 전에 먼저 말한다.
- 운영 배포와 production 합치기는 호진이 "합치고 배포"라고 한 뒤에만 한다. 미리보기 배포는 묻지 않고 한다.
- DB 변경은 요청 범위 안에서 묶어서 바로 하고, 끝난 뒤 한 번에 알린다. 단계마다 묻지 않는다.
- 요청하지 않은 push·작업을 덧붙이지 않는다.

## 흐름
1. production에서 feat/… 또는 fix/… 브랜치
2. DB 변경이 있으면 먼저 적용하고 기록한다 (미리보기도 hojin-apps 실제 데이터를 쓴다)
3. 고치고 npm test
4. 커밋 전에 scope-checker 서브에이전트에게 호진의 요청 원문과 함께 범위 검사를 맡긴다
5. 미리보기 배포 → 링크를 호진에게
6. 호진의 말이 있으면 production에 합치고 운영 배포

## 명령
- npm ci / npm run dev (http://localhost:3000/data-notes/) / npm test / npm run build
- public/admin-assets/ 는 생성물. admin/ 원본을 고친다. admin/vendor/editor-deps.js 는 커밋된 번들.

## DB
- hojin-apps(wdbkbzholdoenplilwni): 작업공간 앱. 기록 _supabase/migrations/, 엣지 함수 _supabase/functions/
- hojin-dw(fdlkifewgzkaadplfxmp): 개인 데이터 DW. 기록 _supabase/hojin-dw/migrations/, _supabase/hojin-dw/functions/
- 파일 이름 = DB에 기록된 버전, 내용 = 기록된 SQL과 같게. 기록된 파일은 고치지 않는다.
- bronze 원본은 DB가 아니라 스토리지 bronze-archive 에 둔다.

## 커밋
- 커밋 메시지는 한국어, "화면이름: 바꾼 내용" 형태 (예: "물건 화면: 소유 시작 날짜 표시").
- 화면 용어는 호진이 정한 말을 그대로 쓴다 (예: 물건 / 소유하지 않음 / 인식하지 않음).
