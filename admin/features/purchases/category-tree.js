// 카테고리의 이름과 위 갈래. 표준 분류의 값(el-7-9-12-8)은 창구가 이름과 위 갈래를 같이 주고, 처음에 쓰던 값(kitchen)은 갈래 없이 표 purchase.product_categories에 이름만 있다.
const byKey = new Intl.Collator('en', {numeric:true}).compare;

// 직접 만든 카테고리의 값은 my-번호이고, 표준 분류의 한 갈래 아래에 있다. 직접 만든 것 아래에는 만들지 않는다
export const isCustom = key => key.startsWith('my-');

// 갈래 사이의 표시. 줄이 바뀔 때 표시가 줄 앞으로 넘어가지 않게 앞은 붙는 빈칸이다
export const STEP = '\u00a0› ';

export function categoryTree() {
  const standard = new Map(); // key → {parent, name, leaf}
  let named = new Map(); // key → 직접 고친 이름과 처음 값의 이름, 표의 차례대로
  let own = new Map(); // key → 직접 만든 카테고리의 원본 이름. 창구의 복사본은 다음에 적을 때 맞춰져서 그때까지는 이 이름이 새것이다
  const text = key => named.get(key) ?? own.get(key) ?? standard.get(key)?.name ?? '';
  // 맨 위 갈래부터 자신까지
  function line(key) {
    const keys = [];
    for (let at = key; at && !keys.includes(at); at = standard.get(at)?.parent) keys.unshift(at);
    return keys;
  }
  const place = key => { const at = [...named.keys()].indexOf(key); return standard.has(key) || at < 0 ? Infinity : at; };
  const order = (one, other) => { const a = place(one), b = place(other); return a === b ? byKey(one, other) : a - b; };
  return {
    // 창구가 보낸 [{category, parent, name_ko, leaf}]. 처음 값은 name_ko가 비어 있다
    take(categories) { for (const {category, parent, name_ko:name, leaf} of categories ?? []) if (name) standard.set(category, {parent, name, leaf}); },
    // 프로덕트는 마지막 층에만 담는다. 창구가 leaf를 안 주면 막지 않는다
    isLeaf:key => standard.get(key)?.leaf !== false,
    setNames(rows) { named = new Map(rows.map(({key, name}) => [key, name])); },
    hasName:key => named.has(key),
    setOwn(rows) { own = new Map(rows.map(({category, name}) => [category, name])); },
    isStandard:key => standard.has(key) && !isCustom(key),
    text,
    trail:key => line(key).map(text), // 맨 위 갈래부터 자신까지의 이름
    lineText:key => line(key).map(text).join(STEP),
    fullText:key => line(key).map(text).join(' '),
    topOf:key => line(key)[0] ?? null,
    above:key => line(key).reverse(), // 자신부터 맨 위 갈래까지
    order,
    // 같은 갈래에 든 다른 것. 카테고리가 없으면 맨 위 갈래들
    near(key) {
      const old = key ? !standard.has(key) : !standard.size;
      if (old) return [...named.keys()].filter(one => one !== key && !standard.has(one));
      const parent = standard.get(key)?.parent ?? null;
      return [...standard].filter(([one, {parent:of}]) => one !== key && (of ?? null) === parent).map(([one]) => one).sort(order);
    },
  };
}
