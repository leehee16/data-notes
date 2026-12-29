// 카테고리 이름 찾기를 화면 안에서 한다. 차례는 창구(data-fill의 categories)와 같고, 한글은 치는 중의 글자(커ㅍ, 컾)도 맞는다.
// 표준 분류는 같이 배포하는 category-index.json의 [번호, 한국어 이름, 영어 이름]. 위 갈래는 번호의 마지막 '-' 앞이다.

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
// 낱자로 들어온 겹글자
const ALONE = {'ㅘ':'ㅗㅏ', 'ㅙ':'ㅗㅐ', 'ㅚ':'ㅗㅣ', 'ㅝ':'ㅜㅓ', 'ㅞ':'ㅜㅔ', 'ㅟ':'ㅜㅣ', 'ㅢ':'ㅡㅣ', 'ㄳ':'ㄱㅅ', 'ㄵ':'ㄴㅈ', 'ㄶ':'ㄴㅎ', 'ㄺ':'ㄹㄱ', 'ㄻ':'ㄹㅁ', 'ㄼ':'ㄹㅂ', 'ㄽ':'ㄹㅅ', 'ㄾ':'ㄹㅌ', 'ㄿ':'ㄹㅍ', 'ㅀ':'ㄹㅎ', 'ㅄ':'ㅂㅅ'};

export const jamo = text => [...text].map(letter => {
  const code = letter.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return ALONE[letter] ?? letter;
  return CHO[Math.floor(code / 588)] + JUNG[Math.floor(code % 588 / 28)] + JONG[code % 28];
}).join('');

const plain = text => (text ?? '').replace(/\s/g, '').toLowerCase();
const byCode = (one, other) => one < other ? -1 : one > other ? 1 : 0;

// rows: 표준 분류 [번호, 이름, 영어 이름]. own: 직접 만든 것 [{category, name, parent}]
export function categoryIndex(rows, own = []) {
  const nodes = new Map();
  const add = (key, name, en, parent) => { const ko = plain(name); nodes.set(key, {key, name, parent, ko, en:plain(en), letters:jamo(ko), leaf:true}); };
  for (const [key, name, en] of rows) add(key, name, en, key.includes('-') ? key.slice(0, key.lastIndexOf('-')) : null);
  for (const {category, name, parent} of own) add(category, name, '', parent);
  for (const {parent} of nodes.values()) { const up = nodes.get(parent); if (up) up.leaf = false; }
  // 위 갈래가 아래보다 먼저 오게
  const ordered = [], seen = new Set();
  const visit = node => {
    if (!node || seen.has(node.key)) return;
    seen.add(node.key);
    visit(nodes.get(node.parent));
    node.depth = (nodes.get(node.parent)?.depth ?? 0) + 1; // 창구처럼 parent를 따라 센다
    ordered.push(node);
  };
  nodes.forEach(visit);
  return {nodes, ordered};
}

// 마지막 글자만 치는 중으로 본다: 앞 글자들은 그대로 같고, 마지막 글자의 자모로 이어지는 첫 자리. 없으면 -1
function typing({ko, letters}, word) {
  const head = word.slice(0, -1), last = jamo(word.slice(-1));
  if (!letters.includes(jamo(head) + last)) return -1;
  for (let at = ko.indexOf(head); at >= 0 && at + head.length < ko.length; at = ko.indexOf(head, at + 1))
    if (jamo(ko.slice(at + head.length, at + head.length + 3)).startsWith(last)) return at;
  return -1;
}

// 똑같은 이름, / 로 나뉜 것 중 하나가 똑같은 이름, 그 글자로 끝나는 이름, 위쪽 갈래, 짧은 이름 순. 치는 중으로만 맞는 것은 그 뒤에, 그 글자로 시작하는 이름부터
function matched(index, word) {
  const found = [];
  for (const node of index.ordered) {
    const {ko, en} = node, exact = ko.includes(word) || en.includes(word), at = exact ? 0 : typing(node, word);
    if (at < 0) continue;
    found.push({node, order:[...exact ? [0, ko === word || en === word ? 0 : 1, ko.split('/').includes(word) ? 0 : 1, ko.endsWith(word) || en.endsWith(word) ? 0 : 1] : [1, at ? 1 : 0, 0, 0], node.depth, ko.length]});
  }
  found.sort((a, b) => a.order.reduce((got, value, i) => got || value - b.order[i], 0) || byCode(a.node.key, b.node.key));
  return new Map(found.map(({node}, i) => [node.key, i + 1]));
}

// leaf: 마지막 층만. 위 갈래의 이름이 맞아도 찾고, 그 순서를 아래의 마지막 층이 물려받는다
export function searchCategories(index, name, {leaf = false, limit = 50} = {}) {
  const word = plain(name);
  if (!word) return [];
  const own = matched(index, word);
  if (!leaf) return [...own.keys()].slice(0, limit);
  const inherited = new Map(), hits = [];
  for (const node of index.ordered) {
    const rank = Math.min(own.get(node.key) ?? Infinity, inherited.get(node.parent) ?? Infinity);
    if (rank === Infinity) continue;
    inherited.set(node.key, rank);
    if (node.leaf) hits.push({key:node.key, rank, self:own.get(node.key) ?? Infinity});
  }
  hits.sort((a, b) => a.rank - b.rank || (a.self === b.self ? 0 : a.self - b.self) || a.key.length - b.key.length || byCode(a.key, b.key));
  return hits.slice(0, limit).map(hit => hit.key);
}

// 창구가 주는 모양: 찾은 것과 그 위 갈래 [{category, parent, name_ko, leaf}]
export function categoryRows(index, keys) {
  const rows = new Map();
  for (const key of keys)
    for (let node = index.nodes.get(key); node && !rows.has(node.key); node = index.nodes.get(node.parent))
      rows.set(node.key, {category:node.key, parent:node.parent, name_ko:node.name, leaf:node.leaf});
  return [...rows.values()];
}
