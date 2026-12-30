# 디자인 값 점검 · #257 → #256

[전체 표 CSV](design-audit-257.csv)에서 파일과 줄을 함께 찾는다. 기준은 [main 409cdcd5b6a39cc3943e44cf27650d400ae3cdfa](https://github.com/leehee16/hojinlee.com/tree/409cdcd5b6a39cc3943e44cf27650d400ae3cdfa)다. **65개 파일 2,193행** 중 비교 기준 100행을 뺀 검토 대상은 2,093행이다. 한 설정이 양쪽 테마와 여러 화면에 반복될 수 있다.

|순서|전체|admin/features/ 포함분|결정할 내용|
|---|---:|---:|---|
|P1|140|21|팔레트·의미 매핑 125행, 로그인 대체색 5행, 선택·저장 등 코드 10행|
|P2|1,228|627|속성군과 값이 일치하는 122행부터 검토하고 나머지 1,106행은 부품별 묶음 검토|
|P3|725|342|배치·도형·브랜드 등 코드 723행과 표지 팔레트 2행의 예외 유지 여부|
|기준|100|27|정본 51행, 이미 토큰 등을 참조하는 예시 49행|

판정별로 config 125, 토큰 1,113, 일치 122, 코드 733, 정본 51, 참조 49행이다. config는 테마별로 편집할 값 또는 의미 키를 가리킨다. 저장 위치는 #256에서 결정한다. 토큰은 공통 스타일 또는 부품 내부 변수 후보이며 점으로 적은 이름과 ‘계열 검토’는 제안이다. 일치는 같은 속성군의 선언 전체를 기본 토큰 문자열과 비교했다. 단위 변환이나 계산식 전개는 하지 않았다.

## P1 · 테마와 분류색을 먼저 고정

|파일과 줄|현재 값·의미|#256 권고|
|---|---|---|
|app/design/tokens.css:6–45,83–116|dark 기본, light 재정의. 배경 #0a0a0a / #f5f1e8, 본문 #ededed / #27221a|config에서 모드별 팔레트를 정의하고 같은 CSS 변수로 공급. 43–45의 featured 3종은 밝은 재정의와 직접 소비처가 검색되지 않아 사용 여부 먼저 확인|
|public/theme.js:4–26, app/layout.jsx:5, admin/index.html:32|저장된 theme 우선, 없으면 기기 설정. light만 data-theme를 적는다|첫 렌더 전 실행과 탭 동기화는 코드 유지. DESIGN_SYSTEM.md의 ‘처음은 어두운 화면’은 CSS 기본값으로 한정해야 한다|
|public/face-login.css:3,10,16,36,40|bg #080807, quiet #bcb9ae, ink #f7f3e9, panel #191917, focus #ffd1a9|tokens.css:7–13,23의 #0a0a0a, #a1a1a1, #ededed, #161616, #ffffff와 각각 다름. lib/face-login.js:19의 editor.css에서 변수가 빠질 때만 쓰는 대체값을 정본에서 생성|
|app/design/tokens.css:15–22,92–98,120|ok/warn/bad/info는 #62ce91/#f2bb63/#f07a6a/#7cc8f8 → 밝은 화면 #116839/#7d4b00/#ab2d1a/#0a5b98|문자와 굵은 표식용 mark를 따로 설정. road의 지역 매핑 유지|
|admin/features/clipboard/clipboard.css:162, dashboard/quota.css:25, app/design/primitives.css:23|완료 --ok, 부족 --warn, 오류 --bad|상태 판단은 코드, 상태별 색은 위 변수로 유지. 이하 축약한 기능 경로의 기준은 admin/features/|
|app/design/badges.js:8–16|toby #3c7d66, wave #d97757, muse #0d6ae8, pickle #0ad84c, dot #7c5cd6. 전경 #fff|배지 키별 배경·전경을 양 모드 공통 config로 제공. dot 외곽선도 배경 연결. SVG 경로와 account.badge 할당은 유지|
|app/design/parts.css:14–21,47–54, worklog/worklog.css:23–29, worklog/worklog.js:81|research부터 study까지 7색과 ink #0a0a0a가 두 모드에 그대로 중복. task.epic.name → data-epic|공통 팔레트 한 벌과 이름 매핑만 설정. 미등록 이름은 18행의 hover/quiet 유지|
|app/design/parts.css:146, worklog/worklog-form.js:59, worklog/worklog.css:18|일반 태그는 quiet/edge, radius-pill. 작업일지 배지는 .3rem 모서리와 700 두께로 재정의|태그별 임의 색 매핑은 확인되지 않음. 기본 칩과 에픽 변형을 별도 부품으로 비교|
|app/design/parts.css:5–12,23–24,39–46,55–56, tracker/today-checks.js:5–12, tracker/record-garden.js:235,255,291|8개 키·한국어 이름이 배열 순서로 결합. 명도 0/27/−18/42/−27/13, 기본 green|키·이름·모드별 색을 한 항목으로 묶고 저장 키 보존. 색 혼합과 인덱스 계산은 코드 유지|

## P2–P3 · 화면별 적용과 예외

|파일과 줄|현재 값·의미|판정과 확인 사항|
|---|---|---|
|app/design/tokens.css:46–71,76–79|sans/display/mono, type 7종, leading 2종, space 5종, radius 4종, 44/48px, shadow-pop|글꼴 묶음·크기·간격은 토큰 유지. 공통 두께 단계는 새로 합의|
|accounts/accounts.css:13, clipboard/clipboard.css:31,53, schema/schema.css:168|아래 여백 1rem, 최소 높이 44px, gap .55rem, 터치 입력 1rem|각각 --space-md, --control-height, --space-sm, --type-body. 기능 내 일치 61건 중 44px 높이·최소 높이만 24건|
|dashboard/quota.css:22–23, purchases/purchases.css:101, things/things.css:7|1.15rem 반복. quota는 700과 1.15 행간, 작은 글자 .62rem/500|본문 1rem, reading 1.08rem과 다름. 수치 강조 단계와 작은 레이블 가독성을 따로 검토|
|clipboard/clipboard.css:23,24,27,93,154,160|999px와 22px, ink 혼합 7%/11%, 팝업 그림자와 inset 2px|pill 2rem과 높이별 결과 비교. hover 혼합 비율은 부품 토큰, Ctrl 표시용 안쪽 선은 shadow-pop과 분리|
|app/design/glass.css:21–26, app/theme.css:152–155|유리판 #ffffffd9, 그림자 0 4px 12px #00000040, Google 버튼 Roboto 500 14px/20px|유리판은 전용 토큰. 외부 버튼은 브랜드 규격 확인 후 예외 유지|
|dashboard/location.css:3–5, dashboard/location-card.js:22–30,107, dashboard/location-map.js:92|지도 혼합 65/22/28%, CSS → RGB 변환, 캔버스 500|혼합 비율과 두께만 토큰 검토. 테마 감시·그리기는 코드|
|app/page.jsx:31–54, admin/shared/post/blocks-view.js:89, schema/finder.js:213|타일 68%/48%, 자동 축소 하한 .72em, 행 수 비율|그림과 측정식은 코드. 데이터 크기 자체는 설정에서 제외|
|app/design/post-shape.js:4–5, app/design/brand-symbol.js:21,28–29|표지 색 배열, 로고 #fff, 아이콘 기기별 #10100f/#fff|작품 팔레트와 독립 아이콘 유지. 사이트 테마 스위치와 별도 동작|

검증 순서는 두 모드의 기본·저장·기기 전환, 로그인 CSS 누락, 배지와 미등록 에픽, 키보드 초점과 작은 글자, 좁은 화면의 44/48px 조작 영역이다. 이 문서는 정적 조사이며 런타임 대비·캐스케이드·DB 콘텐츠·원격 자산은 검증하지 않았다.

## 조사 범위와 재현

추적 524개 중 CSS 34개와 기타 소스·설정 415개(JS 221, JSX 14, MJS 6, TS 9, TSX 0, HTML 1, SVG 2, SQL 153, JSON 6, YML 2, TOML 1)를 검사했다. CSS 6,094개 선언에서 파싱 오류가 없었다. motion.css와 CopyArticleLink.module.css는 필터 결과 0건이다. CSS 2,080행과 기타 113행을 기록했다. inline/canvas는 84행이며 한 줄의 여러 연산은 함께 표시한다.

- tests/ 56개와 n8n/pipeline-collector.test.mjs는 테스트·예시, admin/vendor/editor-deps.js와 LICENSES.txt는 생성 번들·라이선스로 분리했다. 생성되는 public/admin-assets와 .next는 추적되지 않는다. SVG는 자산으로 구별하고 PNG, 잠금 파일, Markdown 12개, .gitignore, LUCIDE-LICENSE는 집계에서 뺐다.
- CSS 선언 단위로 위치와 선택자를 기록했다. 순수 var 참조는 주요 상태·태그·에픽 외에 생략했다. 숫자가 있는 혼합식, 색 리터럴, 글꼴·여백·선·치수 등을 포함하고 단독 0, auto, inherit, 100% 등은 생략했다. JS 등은 줄 단위 검색 후 테마·매핑을 대조했다. 동적으로 조립한 속성, 이름색, SVG 도형 수치, 일반 애니메이션 시간은 누락될 수 있다.
- 오탐으로 worklog/worklog.js:35의 #200, supabase/functions/mcp/server.ts:132와 supabase/migrations/20261230002732_worklog_numbers_epics.sql:33의 #243, pickColor 함수명, public/visit-events.js:19의 환경 통계를 제외했다.

기준 커밋의 별도 작업 트리에서 다음 명령으로 교차 확인한다. 아래 추출 절차는 Python 3과 tinycss2 1.5.1로 실행한다.

```sh
git rev-parse HEAD
git ls-files | wc -l
git grep -inE '#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|color-mix\(|oklch\(' -- ':!admin/vendor' ':!tests'
git grep -nE '\.style\b|style=|data-theme|colorKeys|dataset.epic|--(epic|series|ok|warn|bad)' -- app admin public lib ':!admin/vendor'
```

<details>
<summary>CSV 재생성 절차 (기준 커밋 전용, Python)</summary>

```python
import tinycss2 as css,subprocess,re,csv,collections,pathlib
files=subprocess.check_output(['git','ls-files'],text=True).splitlines()
rows=[]; decl=[]; tok={}; counts=collections.Counter()
def add(f,n,s,p,v,k,target,prio):
 rows.append([f,n,' '.join(s.split()),p,' '.join(v.split()),k,target,prio])
def walk(rs,scope=''):
 for r in rs:
  assert r.type!='error',r
  if r.type=='at-rule' and r.content and r.at_keyword!='font-face':
   walk(css.parse_rule_list(r.content,skip_comments=True,skip_whitespace=True),scope+'@'+r.at_keyword+css.serialize(r.prelude).strip()+' ')
  elif r.type in ('qualified-rule','at-rule') and r.content:
   s=scope+('font-face' if r.type=='at-rule' else css.serialize(r.prelude).strip())
   for d in css.parse_declaration_list(r.content,skip_comments=True,skip_whitespace=True):
    assert d.type=='declaration',d
    p=d.name;v=css.serialize(d.value).strip()
    decl.append((f,d.source_line,s,p,v))
    if f.startswith('app/design/') and s==':root' and p.startswith('--'):tok[p]=v
color=r'(?i)#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\('
for f in files:
 if f.startswith(('tests/','admin/vendor/')) or '.test.' in f:counts['test/vendor']+=1;continue
 if f.endswith('.png') or f=='package-lock.json':continue
 t=pathlib.Path(f).read_text()
 if f.endswith('.css'):
  walk(css.parse_stylesheet(t,skip_comments=True,skip_whitespace=True));continue
 if not f.endswith(('.js','.jsx','.ts','.tsx','.mjs','.html','.svg','.sql','.json','.yml','.toml')):continue
 counts[pathlib.Path(f).suffix]+=1
 for i,l in enumerate(t.splitlines(),1):
  if l.strip().startswith(('//','--','*')):continue
  if re.search(color,l):
   if f.endswith('badges.js'):add(f,i,l.split(':')[0].strip(),'작성자',' '.join(re.findall(r'#[\da-f]+',l)),'config','badge.bg/fg','P1')
   elif f.endswith('post-shape.js'):add(f,i,'표지','팔레트',l,'토큰','cover.palette','P3')
   elif f.endswith('.svg'):add(f,i,'SVG','그림',' '.join(re.findall(r'#[\da-fA-F]+',l)),'코드','원본 유지','P3')
   elif f.endswith('brand-symbol.js'):add(f,i,'로고','fill',l,'코드','브랜드 유지','P3')
   elif f.endswith('location-card.js'):add(f,i,'지도','RGB 변환',l,'참조','CSS 계산값 유지','기준')
   else:print('check',f,i,l[:85])
  if re.search(r'\.style\b|\bstyle\s*=|setAttribute\(.style|\.cssText|\.(?:font|fillStyle|strokeStyle)\s*=',l):
   add(f,i,'inline/canvas','표시식',l,'코드','동적·도형 유지','P3')
  if f.endswith('record-garden.js') and i in (235,291):add(f,i,'트래커','색 이름·기본키',l,'config','series.label/default','P1')
  if f.endswith('worklog.js') and i==81:add(f,i,'에픽','키',l,'코드','저장 이름 유지','P1')
  if f.endswith('worklog-form.js') and i==59:add(f,i,'태그','칩',l,'참조','ui-tag 유지','기준')
  if f=='public/theme.js' and i in (4,6,8,13,14,24,25):add(f,i,'테마','선택',l,'코드','theme 키·기기 연동','P1')
  if f.endswith('today-checks.js') and i in (5,7,11,12):add(f,i,'트래커','분류색',l,'config' if i in (5,11) else '코드','series 순서·명도','P1')
print(counts,len(decl),len(tok))
for f,n,s,p,v in decl:
 def out(k,target,prio):add(f,n,s,p,v,k,target,prio)
 if p.startswith('--') and s.startswith(':root') and f.startswith('app/design/') or p=='color-scheme':
  if re.search(color,v) or p=='color-scheme':out('config','theme.'+p.lstrip('-'),'P1')
  else:out('정본','유지','기준')
  continue
 if re.search(color,v):
  if f.endswith('face-login.css'):out('토큰',v.split(',')[0][4:]+' 기본값','P1')
  elif 'glass' in f:out('토큰','glass.'+p,'P2')
  else:out('코드','브랜드·마스크 유지','P3')
  continue
 if 'var(' in v and re.fullmatch(r'var\(--[\w-]+\)',v):
  if '--epic-' in v:out('config','epic → '+v,'P1')
  elif re.search(r'--(ok|warn|bad|info)\b',v) or 'tag' in s and p=='color':out('참조','유지','기준')
  continue
 if re.search('radius',p):prefix='--radius'
 elif re.match('gap|row-gap|column-gap|margin|padding|scroll-margin|scroll-padding|border-spacing',p):prefix='--space'
 elif p=='font-size':prefix='--type'
 elif p=='line-height':prefix='--leading'
 elif p.startswith('font') or p in ('letter-spacing','word-spacing'):prefix='typography.'
 elif 'shadow' in p:prefix='--shadow'
 elif 'color-mix(' in v:prefix='mix.'
 elif p.startswith('--'):prefix='local.'
 elif re.search('width|height|inset|^(top|left|right|bottom)$|^border|outline',p):prefix='layout.'
 else:continue
 if v in ('0','none','normal','inherit','auto','unset','initial','100%','transparent','currentColor') or not re.search(r'\d|bold|serif|system-ui',v):continue
 match=[k for k,x in tok.items() if x==v and k.startswith(prefix)]
 if 'google-signin' in s:out('코드','브랜드 규격 확인','P3')
 elif match:out('일치',match[0],'P2')
 elif prefix in ('layout.','local.'):
  if v in ('44px','48px') and 'height' in p:out('일치','--control-height' if v=='44px' else '--touch-height','P2')
  else:out('코드','배치·치수 확인','P3')
 elif prefix=='--radius' and v=='50%':out('코드','원형 유지','P3')
 else:out('토큰',prefix+(' 계열 검토' if prefix.startswith('--') else p),'P2')
rows.sort()
for group in ('','admin/features/','admin/','app/design/'):
 a=[r for r in rows if r[0].startswith(group)]
 print(group,len(a),collections.Counter(r[5] for r in a),collections.Counter(r[7] for r in a))
print(collections.Counter((r[3],r[4]) for r in rows if r[0].startswith('admin/features/') and r[5]=='일치').most_common(10))
with open('docs/design-audit-257.csv','w') as h:
 w=csv.writer(h,lineterminator='\n');w.writerow('파일 줄 선택자·맥락 속성·의미 현재값 판정 기존토큰·후보·조치 우선순위'.split());w.writerows(rows)
```

</details>
