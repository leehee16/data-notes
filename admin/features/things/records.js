// 물건의 기록. 직접 적은 것은 타임라인과 같은 표 life.fact에 한 줄이고, 물건은 life.fact_link, 파일은 life.fact_file로 이어진다.
// 소유를 켜고 끈 것은 바꾼 기록(purchase.change_log)에 이미 있어 읽기만 한다. 주문과 택배는 구매의 창구가 준 것을 비춰 보인다(things-model.js recordRows).
export function recordStore(client) {
  const life = () => client.schema('life'), soon = () => AbortSignal.timeout(10000);
  const check = ({data, error}) => { if (error) throw error; return data; };
  return {
    // [{fact_id, date, type, text, things:[물건 번호], files:[life.file의 줄]}]
    read:async () => check(await life().rpc('thing_records').abortSignal(soon())),
    // date가 없으면 지금
    add:async (thing, text, files, date = null) => check(await life().rpc('add_thing_record', {p_thing:thing, p_text:text, p_files:files, p_date:date}).abortSignal(soon())),
    remove:async id => { if (!check(await life().from('fact').delete().eq('fact_id', id).select('fact_id').abortSignal(soon())).length) throw new Error('not deleted'); },
    owned:async thing => check(await client.schema('purchase').from('change_log').select('changed_at,before_value,after_value')
      .eq('target_table', 'thing').eq('field', 'owned').eq('target_id', thing).order('change_id').abortSignal(soon())),
  };
}
