const f=(k,b)=>'```'+k+'\n'+b+'\n```';
const month=(n,fn)=>Array.from({length:n},(_,i)=>`| ${2025+Math.floor(i/12)}-${String(i%12+1).padStart(2,'0')} | ${fn(i)} |`).join('\n');
const big='library: 도서관\n- id bigint pk\nbranch: 지점\n- id bigint pk\n- library_id bigint > library.id\nbook: 책\n- id bigint pk\nbook_copy: 책 한 권\n- id bigint pk\n- book_id bigint > book.id\n- branch_id bigint > branch.id\nmember: 회원\n- id bigint pk\nloan: 빌림\n- id bigint pk\n- copy_id bigint > book_copy.id\n- member_id bigint > member.id\nfine: 연체료\n- id bigint pk\n- loan_id bigint > loan.id';
const small='book: 책\n- id bigint pk\nloan: 빌림\n- id bigint pk\n- book_id bigint > book.id';
const raw=[
 ['고정: 비가 온 날에는 우산이 얼마나 팔릴까',[f('chart',`| 달 | **비 온 날** | 맑은 날 |\n`+month(18,i=>`${40+Math.round(30*Math.sin(i/2))+i*2} | ${30+i}`))],1],
 ['고정: 그림이 없는 글은 두 칸에서 이렇게 보인다',['글뿐이다.'],1],
 ['고정: 도서관은 표 일곱 개로 돌아간다',[f('schema',big)],1],
 ['1%만 찾는데 왜 절반 가까이 읽을까',[f('chart','x: log\n| 비율 | **섞인 칸** | 순서대로 |\n| 0.01% | 0.5% | 0.01% |\n| 0.1% | 5.3% | 0.1% |\n| 1% | 42.5% | 1% |\n| 3% | 81.3% | 3% |\n| 10% | 99.7% | 10% |\n| 30% | 100% | 30% |')]],
 ['산 것과 가진 것은 다르다',[f('schema',small)]],
 ['짧은 제목',['글']],
 ['제목이 아주 길어서 세 줄을 넘어가면 어떻게 되는지 보려고 일부러 끝없이 늘여 쓴 지어낸 글, 그래프도 하나 있다',[f('chart','| 이름 | 값 |\n| 하나 | 12 |\n| **둘** | 40 |\n| 셋 | 25 |')]],
 ['그림이 없는데 제목이 아주 길어서 카드 하나를 다 채우고도 남는 글은 어디에서 잘리는지 보려고 일부러 늘여 쓴 지어낸 글이다. 여기까지 보이면 안 된다',['글']],
 ['표 일곱 개를 한 칸에 넣으면',[f('schema',big)]],
 ['막대가 열둘',[f('chart','| 이름 | 올해 | 작년 |\n'+Array.from({length:16},(_,i)=>`| ${i} | ${80-i*5} | ${60-i*3} |`).join('\n'))]],
 ['이익과 손해',[f('chart','| 이름 | 값 |\n| 가 | 30 |\n| 나 | -14 |\n| 다 | 8 |\n| 라 | -22 |')]],
 ['Supercalifragilisticexpialidocious PostgreSQL 인덱스',['글']],
 ['값이 하나뿐인 막대',[f('chart','| 이름 | 값 |\n| 가 | 30 |')]],
 ['중간이 빈 기록',[f('chart','| 날 | 값 |\n| 2026-01-01 | 3 |\n| 2026-01-02 | null |\n| 2026-01-05 | 5 |\n| 2026-01-06 | 4 |\n| 2026-02-01 | 9 |')]],
];
export const rows=raw.map(([title,paragraphs,pin],i)=>({draft_id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),title,paragraphs,pin,category:'시험',description:'지어낸 글',published_at:new Date(Date.UTC(2026,11,25)-i*3600e3*7).toISOString()}));
