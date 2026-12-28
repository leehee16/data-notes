// 물건의 별칭. 표 purchase.thing의 alias 칸(비워 둘 수 있다). 별칭이 없는 물건은 프로덕트명을 따라가고, 프로덕트명을 물건에 복사하지 않는다.
export function thingAliases(client) {
  let list = new Map();
  const purchase = () => client.schema('purchase'), soon = () => AbortSignal.timeout(10000);
  return {
    get list() { return list; },
    async read() {
      const {data, error} = await purchase().from('thing').select('thing_id,alias').not('alias', 'is', null).abortSignal(soon());
      if (error) throw error;
      list = new Map(data.map(row => [row.thing_id, row.alias]));
    },
    // 비우면(null) 별칭을 지운다. 바꾼 기록은 DB의 함수가 남긴다
    async set(id, alias) {
      const {error} = await purchase().rpc('set_thing_alias', {p_thing_id:id, p_alias:alias}).abortSignal(soon());
      if (error) throw error;
      if (alias) list.set(id, alias); else list.delete(id);
    },
  };
}
