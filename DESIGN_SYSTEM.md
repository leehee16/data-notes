# 데이터 작업 노트 디자인 시스템

검은 캔버스 위에 제목, 본문, 조작 영역 순서가 읽히도록 구성한다. 홈의 명조 제목과 구리색 읽기 링크는 대표 글에 시선을 모은다. 같은 성격의 요소는 공개 화면과 관리자 화면에서 같은 클래스를 쓴다.

## 원본 파일

- [토큰](app/design/tokens.css)에서 값을 정한다. 캔버스·표면·입력은 `--bg / --panel / --field`, 본문·보조 글자는 `--ink / --quiet`, 강조·오류·포커스는 `--accent / --error / --focus`를 쓴다.
- 글꼴은 UI·한글 본문 `--sans`, 제목 `--display`, 코드 `--mono`다. 본문·메타·읽기·섹션·표제에 대응하는 `--type-*`를 선택한다. 간격은 `--space-xs`에서 `--space-xl`, 카드 안쪽은 `--pad`, 모서리는 `--radius-control / --radius / --radius-pill`이다.
- [프리미티브](app/design/primitives.css)는 공통 동작과 상태를, [화면 스타일](app/theme.css)은 배치와 홈 일러스트를 담당한다. Next가 공개 CSS를 묶고, [관리자 에셋 준비](scripts/admin-assets.mjs)가 동일한 파일을 로그인·복구·콜백에 제공한다. 생성 디렉터리의 파일을 직접 편집하지 않는다.

| 부품 | 적용 규칙 | 실제 사용처 |
|---|---|---|
| 버튼·링크 버튼 | 작업에는 button, 이동에는 href가 있는 a에 `.button`. 화면의 주 동작 하나에 `.button-primary`를 더한다. | 검색, 초기화, 로그인, 임시저장, 복구 후 돌아가기 |
| 폼 | `.field`인 label 안에 `.control`인 input·select·textarea를 넣는다. 떨어진 라벨은 for/id로 연결한다. 플레이스홀더는 보조 설명이다. | 전체 글 필터, 로그인, 편집기 |
| 필터 칩 | `.chip`에 목적지 URL을 준다. 선택한 항목 한 개에만 aria-current="true"를 준다. | [TopicFilter](app/HomeSections.jsx) |
| 표면·카드 | `.surface`가 배경·반경·기본 여백을 소유한다. 카드 내부 정보 구조는 TopicCards·PostCard에 둔다. 링크 안에 별도 버튼을 넣지 않는다. | 주제 카드, 글 카드, 필터, 인증·편집 폼 |
| 상태 | `.status`와 role="status"를 쓴다. 작업 중에는 data-state="loading", 실패 시 "error". 문구로 결과와 다음 행동을 전달한다. | 검색 개수, 저장 버튼 옆 피드백, OAuth 콜백 |
| 헤더·폭 | [siteHeader](lib/site-header.js)와 `.nav-link`가 공통 탐색을 제공한다. `.wrap`은 셸 폭, 글·로그인·편집기는 각각 전용 폭 토큰을 사용한다. | 공개 React 셸과 관리자 HTML |

## 배치·키보드·상태

- 홈은 주제 칩 → 대표 글 → 주제 카드 순서를 지킨다. 넓은 화면에서는 검색과 탐색을 가로로, 전체 글의 필터는 결과 옆에 둔다. 54rem 미만에서는 검색과 필터를 순차 배치하고 긴 제목은 줄바꿈한다.
- 조작 영역은 기본 44px 이상, 모바일 로그인 입력은 48px 이상이다. Tab 순서는 읽는 순서를 따르고 `:focus-visible`의 2px 외곽선과 3px 간격을 유지한다.
- hover는 명도 또는 밑줄로 표시한다. 네이티브 disabled는 조작을 막는다. 저장처럼 포커스를 보존해야 할 때는 aria-disabled와 이벤트 중복 방지 검사를 함께 쓴다.
- 작업 중 버튼에는 aria-busy, 옆의 상태 영역에는 진행 문구를 준다. 실패하면 입력을 유지하고 오류 문구를 읽어 준다. 오류 필드는 필요할 때 aria-invalid와 aria-describedby로 메시지를 연결한다. 상태를 색만으로 전달하지 않는다.

## 새 화면에 적용하는 예

아래는 현재 전체 글의 필터 컴포넌트에서 쓰는 조합이다. 관리자 HTML에서는 className을 class로 바꾼다.

```jsx
<label className="field">
  글 검색
  <input className="control" type="search" value={filters.q}
    onChange={event => update({q: event.target.value})} />
</label>
<button className="button" type="button"
  onClick={() => update({q: '', topic: '', sort: 'new'})}>초기화</button>
<p className="status" role="status">글 {results.length}개</p>
```

[375px 실제 화면](_review/system-375.webp) · [1440px 실제 화면](_review/system-1440.webp)
