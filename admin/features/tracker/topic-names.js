// '주제' 탭에서 쓰는 이름 다듬기. 화면 부품을 부르지 않아 시험에서 바로 읽는다.
// 취소한 결제와 이름 없는 결제는 빼고, 많이 낸 순.
export function paymentNames(payments){
 const count=new Map();
 for(const p of payments){
  const name=p.store??p.payee;
  if(p.status!=='canceled'&&name?.trim())count.set(name,(count.get(name)??0)+1);
 }
 return [...count].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'ko-KR')).map(([name])=>name);
}
export function startLabel(startsOn){
 if(!startsOn)return '지난 기록까지';
 const [,month,day]=startsOn.split('-').map(Number);
 return month+'월 '+day+'일부터';
}
