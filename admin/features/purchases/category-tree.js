// 카테고리의 이름과 위 갈래. 표준 분류의 값(el-7-9-12-8)은 창구가 이름과 위 갈래를 같이 주고, 처음에 쓰던 값(kitchen)은 갈래 없이 표 purchase.product_categories에 이름만 있다.
const byKey = new Intl.Collator('en', {numeric:true}).compare;

// 직접 만든 카테고리의 값은 my-번호이고, 표준 분류나 직접 만든 것 아래에 있다
export const isCustom = key => key.startsWith('my-');
// 만드는 중이라 창구의 값이 아직 없는 것. 이름과 갈래만 보이고, 고르는 목록에는 안 나온다
export const isMaking = key => key.startsWith('my-making-');

// 직접 만든 것과 마지막 층 아래에는 이 층(맨 위 = 1)까지 만든다. 표준 분류의 위 층 아래는 몇 층이든 된다
export const DEPTH = 5;

// 갈래 사이의 표시. 줄이 바뀔 때 표시가 줄 앞으로 넘어가지 않게 앞은 붙는 빈칸이다
export const STEP = '\u00a0› ';

// 같은 이름으로 보는 기준은 창구와 같다: 빈칸과 대소문자를 빼고 같으면 같은 이름
export const sameName = (one, other) => one.replace(/\s/g, '').toLowerCase() === other.replace(/\s/g, '').toLowerCase();

export function categoryTree() {
  const standard = new Map(); // key → {parent, name, leaf}
  let named = new Map(); // key → 직접 고친 이름과 처음 값의 이름, 표의 차례대로
  let own = new Map(); // key → 직접 만든 카테고리의 원본 {name, parent}. 창구의 복사본은 다음에 적을 때 맞춰져서 그때까지는 이 이름이 새것이다
  const held = new Map(); // 만드는 중인 것 {name, parent}
  const text = key => named.get(key) ?? own.get(key)?.name ?? standard.get(key)?.name ?? held.get(key)?.name ?? '';
  // 맨 위 갈래부터 자신까지
  function line(key) {
    const keys = [];
    for (let at = key; at && !keys.includes(at); at = standard.get(at)?.parent ?? own.get(at)?.parent ?? held.get(at)?.parent) keys.unshift(at);
    return keys;
  }
  const place = key => { const at = [...named.keys()].indexOf(key); return standard.has(key) || at < 0 ? Infinity : at; };
  const order = (one, other) => { const a = place(one), b = place(other); return a === b ? byKey(one, other) : a - b; };
  // 프로덕트는 마지막 층에만 담는다. 창구가 leaf를 안 주면 막지 않는다. 직접 만든 것이 아래에 있으면 위 층이다
  const isLeaf = key => standard.get(key)?.leaf !== false && ![...own.values()].some(one => one.parent === key);
  return {
    // 창구가 보낸 [{category, parent, name_ko, leaf}]. 처음 값은 name_ko가 비어 있다
    take(categories) { for (const {category, parent, name_ko:name, leaf} of categories ?? []) if (name) standard.set(category, {parent, name, leaf}); },
    isLeaf,
    // 그 아래에 새 카테고리를 만들 수 있는가
    canHold:key => !isMaking(key) && (standard.has(key) || own.has(key)) && (!isCustom(key) && !isLeaf(key) || line(key).length < DEPTH),
    hold(key, name, parent) { held.set(key, {name, parent}); },
    setNames(rows) { named = new Map(rows.map(({key, name}) => [key, name])); },
    hasName:key => named.has(key),
    setOwn(rows) { own = new Map(rows.map(({category, name, parent}) => [category, {name, parent}])); },
    // 같은 갈래 바로 아래의 다른 것이 그 이름을 쓰는가
    taken(key, name) {
      const parent = own.get(key)?.parent ?? standard.get(key)?.parent ?? null;
      const beside = [...standard, ...own].filter(([one, {parent:of}]) => one !== key && (of ?? null) === parent);
      return beside.some(([one]) => sameName(text(one), name));
    },
    isStandard:key => standard.has(key) && !isCustom(key),
    text,
    trail:key => line(key).map(text), // 맨 위 갈래부터 자신까지의 이름
    lineText:key => line(key).map(text).join(STEP),
    fullText:key => line(key).map(text).join(' '),
    topOf:key => line(key)[0] ?? null,
    // 그 갈래 아래의 마지막 층. 창구가 보낸 것과 직접 만든 것(비어 있어도)
    below:key => [...new Set([...standard.keys(), ...own.keys()])].filter(one => one !== key && isLeaf(one) && line(one).includes(key)),
    above:key => line(key).reverse(), // 자신부터 맨 위 갈래까지
    order,
    // 같은 갈래에 든 다른 것. 카테고리가 없으면 맨 위 갈래들
    near(key) {
      const old = key ? !standard.has(key) && !held.has(key) : !standard.size;
      if (old) return [...named.keys()].filter(one => one !== key && !standard.has(one));
      const parent = standard.get(key)?.parent ?? held.get(key)?.parent ?? null;
      return [...standard].filter(([one, {parent:of}]) => one !== key && (of ?? null) === parent).map(([one]) => one).sort(order);
    },
  };
}
