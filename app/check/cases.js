import {readFileSync} from 'node:fs';
import path from 'node:path';
import {publishedBody,prepareMath} from '../../lib/published.js';
const real=readFileSync(path.join(process.cwd(),'app/check/public-post.txt'),'utf8');
const lorem='비 오는 날 창가에 앉아 지난주에 적어 둔 메모를 다시 읽었다. 같은 문장인데 오늘은 다르게 들린다. '.repeat(5);
export function split(body){const out=[];let buf='',fence=false,blank=false;for(const line of body.split('\n')){if(!fence&&!line.trim()){blank=true;continue;}
 if(buf&&!fence&&((blank&&!/^(\s{2,}|\t)/.test(line))||/^#{1,6}\s/.test(line)||/^#{1,6}\s[^\n]*$/.test(buf))){out.push(buf);buf='';}
 buf=buf?buf+(blank&&!fence?'\n\n':'\n')+line:line;blank=false;if(/^```/.test(line))fence=!fence;}if(buf)out.push(buf);return out;}
const long=split(real);
const noteText=['여기서 한 번 멈췄다.','이 숫자는 어디서 나온 걸까? 다음 문단을 보면 풀린다.','같은 실험을 작은 표로 해 봐도 비슷하게 나온다.','줄 수와 페이지 수를 나눠 생각하는 습관이 필요하다.','나중에 다시 볼 것.'];
const at=(n,i,quote=null)=>({comment_id:'c'+n+'-'+i,n,quote,before_text:'',after_text:'',content:noteText[(n+i)%5],created_at:`2026-12-2${i%6}T0${i%9}:10:00Z`,blog_writers:{name:(n+i)%2?'Claude':'호진'}});
const spread=(count,pick)=>Array.from({length:count},(_,k)=>k+1).flatMap(n=>Array.from({length:pick(n)},(_,i)=>at(n,i)));
const many=Array.from({length:34},(_,i)=>[`${i%4?'### ':'## '}${i+1}번째 이야기${i%5===0?'인데 제목이 꽤 길어서 한 줄에 다 들어가지 않는 경우':''}`,lorem,lorem]).flat();
const plainLong=Array.from({length:24},()=>lorem);
export const cases={
 long:{p:long,c:[at(3,0),at(3,1),at(12,0),at(24,0),at(25,0),at(25,1),at(26,0),at(33,0),at(48,0),at(49,1)].filter(x=>!/^#/.test(long[x.n-1]))},
 heavy:{p:long,c:spread(long.length,n=>/^#/.test(long[n-1])?0:n%3)},
 plain:{p:long,c:[]},
 short:{p:['짧은 글이다.','## 하나',lorem,'## 둘',lorem],c:[at(3,0)]},
 bare:{p:plainLong,c:[at(4,0),at(5,0),at(15,0),at(16,0),at(16,1),at(16,2)]},
 none:{p:plainLong,c:[]},
 ask:{p:['짧은 글이다.','```ask 표본\n만 명과 백 명, 어느 쪽을 믿으시겠어요?\n```',...plainLong],c:[at(1,0),at(2,0),at(2,1),at(4,0)]},
 many:{p:many,c:[at(2,0),at(50,0),at(51,0),at(51,1),at(52,0)].filter(x=>!/^#/.test(many[x.n-1]))},
};
export async function body(name){const {p,c}=cases[name];const row={paragraphs:p,comments_public:c.length>0,blog_writers:{name:'Claude'},blog_publication_comments:c};await prepareMath(row);return publishedBody(row);}
