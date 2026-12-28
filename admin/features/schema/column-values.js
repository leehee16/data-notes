// 칼럼 하나에 실제로 들어 있는 값을 읽는 쿼리와, 그 답 읽기. DOM을 쓰지 않는다.
const LONG = 200; // 이보다 긴 글은 잘라서 보이기만 한다(조건으로 넣지 않는다)

// 날짜와 소수는 처음과 끝, 나머지는 많은 순서로 20개
export function valuesQuery(table, column) {
  const kind = /^(?:timestamp|date|time|numeric|double|real)/.test(column.type) ? 'range' : 'top';
  return {kind, sql:kind === 'range' ? `select min(${column.name}), max(${column.name}), count(*) from ${table.id}`
    : `select left(${column.name}::text, ${LONG + 1}), count(*), sum(count(*)) over (), count(*) over () from ${table.id} group by 1 order by 2 desc, 1 limit 20`};
}
export function readRange({rows:[[from, to, total]]}) {
  return {from, to, total:Number(total)};
}
export function readTop({rows}) {
  return {total:Number(rows[0]?.[2] ?? 0), different:Number(rows[0]?.[3] ?? 0),
    top:rows.map(([value, count]) => ({value, count:Number(count), cut:(value?.length ?? 0) > LONG}))};
}
