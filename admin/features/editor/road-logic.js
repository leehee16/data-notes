// 글 옆 길(목차 줄)의 셈. 화면 없이 계산만 한다(Node 테스트로 확인). 그리는 일은 post-road.js.
// 길 전체가 글 전체이고, 제목마다 구간이 나뉘며, 코멘트가 달린 자리만 색이 든다.

// 한글은 글자마다, 영어와 숫자는 낱말마다 하나로 세고 1분에 400개를 읽는다고 어림한다.
const PER_MINUTE = 400;
export const lettersIn = text => (text.match(/[가-힣]|(?:(?![가-힣])[\p{L}\p{N}_])+/gu) ?? []).length;
export const minutesLeft = (letters, part) => Math.ceil(letters * Math.max(0, 1 - part) / PER_MINUTE);

// contents: 문단 글자들. 'names' 제목이 있는 길 / 'bare' 코멘트 자리만 있는 길 / null 짧아서(2분 안쪽) 길이 필요 없는 글
export function roadFor(contents, notes) {
  const letters = contents.reduce((sum, content) => sum + lettersIn(content), 0);
  const headings = contents.filter(content => /^ {0,3}#{1,6}\s+\S/.test(content)).length;
  const kind = letters < PER_MINUTE * 2 ? null : headings > 1 ? 'names' : notes > 0 ? 'bare' : null;
  return {kind, letters};
}

// 막히는 정도: 그 문단과 바로 앞뒤 문단의 코멘트를 더해 1개는 1, 2~3개는 2, 4개부터 3. 코멘트가 없는 문단은 0
export const jamLevels = counts => counts.map((count, i) => {
  if (!count) return 0;
  const near = count + (counts[i - 1] ?? 0) + (counts[i + 1] ?? 0);
  return near > 3 ? 3 : near > 1 ? 2 : 1;
});

// places = [{top, bottom, notes, head:{name, level} | null}] 글 순서대로, height = 글 높이
// → 구간 [{name, top, bottom, sub, notes, place, jams:[{top, bottom, level, place}]}]. place는 places의 번호(글 맨 앞 구간은 -1)
export function roadParts(places, height, kind) {
  const heads = kind === 'names' ? places.map((item, place) => ({...item.head, top:item.top, place})).filter(head => head.name) : [];
  const base = Math.min(...heads.map(head => head.level));
  const parts = heads.filter(head => head.level <= base + 1).map(({name, level, top, place}) => ({name, top, place, sub:level > base}));
  // 첫 제목 앞에도 글이 있으면 '처음' 구간을 둔다.
  if (!parts.length || parts[0].place > 0 || parts[0].top > 40) parts.unshift({name:'처음', top:0, place:-1, sub:false});
  else parts[0].top = 0;
  parts.forEach((part, i) => { part.bottom = parts[i + 1]?.top ?? height; part.notes = 0; part.jams = []; });

  const body = places.map((item, place) => ({...item, place})).filter(item => !item.head);
  const levels = jamLevels(body.map(item => item.notes));
  body.forEach((item, i) => {
    if (!levels[i]) return;
    const part = parts.findLast(part => part.top <= item.top + 1) ?? parts[0];
    part.notes += item.notes;
    part.jams.push({top:item.top, bottom:Math.min(part.bottom, places[item.place + 1]?.top ?? item.bottom), level:levels[i], place:item.place});
  });
  return parts;
}

// 구간 하나를 화면 높이 high에 8px쯤마다 눈금으로. 눈금이 맡은 글 자리에 코멘트가 있으면 그 색(level)이 든다.
export function roadTicks(part, high) {
  const count = Math.max(1, Math.round(high / 8)), long = (part.bottom - part.top) / count;
  return Array.from({length:count}, (_, i) => {
    const top = part.top + i * long;
    const jams = part.jams.filter(jam => jam.top < top + long && jam.bottom > top);
    return {y:(i + .5) * high / count, level:Math.max(0, ...jams.map(jam => jam.level))};
  });
}
// 지금 자리에서 멀어질수록 1에서 0으로 준다. 눈금 길이와 밝기에 쓴다.
export const nearness = distance => Math.exp(-((distance / 13) ** 2));

// 지금 읽는 줄이 글 위에서 몇 px인지. 보통은 화면 위쪽(from)이고, 마지막 한 화면에서는 글 끝까지 따라 내려간다.
export function readingLine({top, height, view, from}) {
  const below = Math.max(0, top + height - view);
  const tail = below < view ? (view - from) * (1 - below / view) : 0;
  return Math.min(height, Math.max(0, from - top + tail));
}
