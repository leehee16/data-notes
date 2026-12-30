// 대시보드 카드 '통합 검색'. 치면 아래에 글, 테스크, 프로덕트를 묶음으로 보여 주고, 누르면 그 화면에서 그것이 열린다.
// 결과가 세 묶음이라 네모 칸이 아니라 한 줄 전체를 쓰고 결과만큼 길어진다(view.js의 full).
import { button, el, searchBox } from '../../design/ui.js';
import { searchWords } from '../../search.js';
import { searchGroups } from './search-sources.js';

const SHOWN = 5, MORE = 20; // 묶음마다 처음 보이는 줄, '더 보기'를 누를 때마다 더 보이는 줄

export function createSearch(ctx, makeGroups = searchGroups) {
  const element = el('section', null, 'workspace-section workspace-search');
  const title = el('h2', '통합 검색');
  title.id = 'search-title';
  element.setAttribute('aria-labelledby', title.id);
  const input = searchBox('통합'), results = el('div', null, 'workspace-search-results');
  results.hidden = true;
  element.append(title, input, results);
  let groups = makeGroups(ctx), turn = 0, timer, disposed = false;

  function link(group, {title, meta, query}) {
    const url = new URL(ctx.hrefOf(group.view), location.origin);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const node = el('a', null, 'workspace-search-row'), small = meta.filter(Boolean).join(' · ');
    node.href = url.pathname + url.search;
    node.append(el('b', title));
    if (small) node.append(el('small', small));
    return node;
  }
  function draw(section, group, items, shown) {
    const heading = el('h2', group.name, 'workspace-tile-label');
    heading.append(' ', el('span', items.length.toLocaleString('ko-KR'), 'workspace-search-count'));
    section.replaceChildren(heading);
    if (!items.length) return;
    const box = el('div', null, 'workspace-search-box');
    box.append(...items.slice(0, shown).map(item => link(group, item)));
    if (items.length > shown) box.append(button('더 보기', {small:true, className:'button-quiet', onClick:() => draw(section, group, items, shown + MORE)}));
    section.append(box);
  }
  function run() {
    const mine = ++turn, typed = input.value.trim(), words = searchWords(typed);
    results.hidden = !words.length;
    if (!words.length) { results.replaceChildren(); return; }
    // 다시 치는 동안에는 전 결과를 두고, 묶음마다 새 결과가 오면 바꾼다
    if (!results.children.length) {
      results.append(...groups.map(group => {
        const section = el('section', null, 'workspace-search-group');
        section.append(el('h2', group.name, 'workspace-tile-label'), el('p', '불러오는 중…', 'workspace-search-state'));
        return section;
      }));
    }
    groups.forEach((group, i) => {
      const section = results.children[i];
      group.find(words, typed).then(
        items => { if (mine === turn && !disposed) draw(section, group, items, SHOWN); },
        () => { if (mine === turn && !disposed) section.replaceChildren(el('h2', group.name, 'workspace-tile-label'), el('p', group.failed, 'workspace-search-state')); },
      );
    });
  }
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 250); });

  return {
    element,
    // 다른 화면에서 돌아오면 새로 읽는다
    reset() { groups = makeGroups(ctx); if (input.value.trim()) run(); },
    dispose() { disposed = true; clearTimeout(timer); },
  };
}
