// 날짜를 화면의 말로. 작업일지와 대시보드 통합 검색이 같이 쓴다.
// '2026-12-29' → '12월 29일'. 올해가 아니면 해도 적는다
export function dayName(day, now = new Date()) {
  const [year, month, date] = day.split('-').map(Number);
  return `${year === now.getFullYear() ? '' : year + '년 '}${month}월 ${date}일`;
}
