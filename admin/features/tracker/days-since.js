// 마지막 기록일에서 오늘까지 며칠 지났는지. 둘 다 서울 날짜(YYYY-MM-DD)이고, 기록이 없으면 null.
export const daysSince=(last,day)=>last?Math.round((Date.parse(day)-Date.parse(last))/86400000):null;
