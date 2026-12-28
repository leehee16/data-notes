// 쿼리 하나를 읽기 전용으로 실행하고 글자로 돌려준다. 데이터베이스만 있으면 어디서나 시험할 수 있게 index.ts와 나눴다.
export class TooMany extends Error {}
export class NotSelect extends Error {}
// 줄을 돌려주는 문장만 받는다. 앞의 주석과 괄호는 건너뛴다.
const READS = /^(?:\s|\(|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*(?:select|with|values|table)\b/i;
const MOST = 500;
const TIMESTAMP = 1114, TIMESTAMPTZ = 1184, BOOL = 16;

// 시각은 분까지만: 2026-12-16 16:05:00+09 → 2026-12-16 16:05
const word = (value, type) => value === null ? null
  : type === TIMESTAMP || type === TIMESTAMPTZ ? value.slice(0, 16)
  : type === BOOL ? (value === "t" ? "true" : "false") : value;

export async function runQuery(sql, text) {
  if (!READS.test(text)) throw new NotSelect();
  const decoder = new TextDecoder();
  return await sql.begin("read only", async (tx) => {
    await tx`set local statement_timeout = '10s'`;
    await tx`set local timezone = 'Asia/Seoul'`;
    let columns = [];
    const rows = [];
    // simple: false → 한 문장만 받는다. 문장을 이어 붙여 읽기 전용을 벗어날 수 없다.
    const found = await tx.unsafe(text, [], { simple: false }).raw().cursor(MOST + 1, (part) => {
      columns = part.columns ?? columns;
      for (const row of part) rows.push(row.map((value) => value === null ? null : decoder.decode(value)));
      return sql.CLOSE;
    });
    columns = columns.length ? columns : found?.columns ?? [];
    if (rows.length > MOST) throw new TooMany();
    return { columns: columns.map((column) => column.name), rows: rows.map((row) => row.map((value, k) => word(value, columns[k].type))), fetched_at: new Date().toISOString() };
  });
}
