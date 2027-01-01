// 프로덕트 팝업의 카테고리 탭과 '새 카테고리' 창, 그리고 카테고리를 찾아 고르는 칸(picker). 고르는 칸은 카테고리 나무의 '옮기기'도 쓴다.
import {button, el, empty, field, searchBox} from '../../design/ui.js';
import {categoryCrumbs, categoryLevel, categoryLine} from '../../shared/purchase/category-line.js';
import {isCustom, isMaking} from '../../shared/purchase/category-tree.js';
import {reason} from '../../shared/purchase/purchases-api.js';
import {byText, countByCategory} from '../../shared/purchase/purchases-model.js';
import {leaveToSave, press} from './view-parts.js';

// data(): 지금 읽어 둔 것. shown(): 지금 열린 창의 상태(친 글, 누른 층, 찾은 것). open(창) · paint(): 창을 열고 다시 그리기. sheet: 창
// openNames(): 이름 관리 창 열기. chooseCategory(프로덕트, 카테고리) · createCategory(이름, 위 갈래) · renameCategory(카테고리, 이름): 적기
export function categoryPanels({categories, call, data, shown, open, paint, sheet, notice, stop, openNames, chooseCategory, createCategory, renameCategory}) {
  const categoryText = categories.text;

  // 카테고리 고르기: 지금 것, 검색, 고를 것. now(): 지금 것. near(): 치지 않을 때 고를 것. use(key): 찾은 것 가운데 쓸 것. shows: 맨 위에 지금 것을 보일지. steps: 줄의 위 층도 누를 때 {chain(key): 줄에 적을 갈래, press(층)}. mark(key): 이름 옆 표시. count(key): 오른쪽에 보일 수. fixed(): 지금 것을 눌러도 바뀔 것이 없는지. leaf: 마지막 층만 찾기
  function categoryPicker({now, near, pick, use = () => true, mark = () => [], count = () => 0, fixed = () => true, leaf = false, shows = true, steps = null}) {
    const input = searchBox('카테고리'), top = el('div', null, 'buy-category-now'), list = el('div');
    const choose = key => {
      clearTimeout(shown().wait);
      input.value = shown().typed = '';
      shown().found = null;
      pick(key);
    };
    const row = key => {
      const many = count(key), small = many ? [el('small', many.toLocaleString('ko-KR'))] : [];
      if (steps) {
        // 위 층은 그 층을 누르고, 맨 아래 이름과 나머지 자리는 그 카테고리를 고른다
        const node = el('div', null, 'buy-category'), chain = steps.chain(key);
        const line = categoryCrumbs(chain, categoryText, one => one === key ? press(null, 'buy-pick', 'category ' + key) : press(null, 'buy-crumb', `layer ${one} ${key}`, () => steps.press(one)));
        line.append(...mark(key));
        node.append(line, ...small);
        node.addEventListener('click', event => { if (!event.target.closest('.buy-crumb')) choose(key); });
        return node;
      }
      const one = press(null, 'buy-category', 'category ' + key, () => choose(key));
      const name = categoryLine(categories.trail(key)), on = now() === key;
      name.append(...mark(key));
      one.append(name, ...small);
      one.setAttribute('aria-pressed', String(on));
      one.disabled = on && fixed();
      return one;
    };
    const fill = () => {
      const typed = shown().typed.trim(), key = now();
      top.replaceChildren(...key && shows ? [row(key)] : []);
      if (typed && !shown().found) return; // 찾는 동안은 있던 목록을 둔다
      const keys = [...new Set(typed ? shown().found.filter(use) : near())];
      list.replaceChildren(...keys.filter(one => one && one !== key).map(row), ...typed && !keys.length ? [empty('카테고리가 없어요.')] : []);
    };
    const find = () => {
      const view = shown(), name = input.value.trim();
      view.typed = input.value;
      clearTimeout(view.wait);
      if (!name) { view.found = null; fill(); return; }
      view.wait = setTimeout(async () => {
        try {
          const found = await categories.find(call, name, leaf);
          if (shown() !== view || view.typed.trim() !== name) return;
          view.found = found;
          view.fill?.();
        } catch (error) { if (shown() === view && !stop.aborted) notice.bad(reason(error, '카테고리를 찾지 못했어요. 다시 검색해 주세요.')); }
      }, categories.ready() ? 0 : 200);
    };
    categories.warm();
    input.classList.add('buy-typing');
    input.maxLength = 40;
    input.value = shown().typed ??= '';
    input.dataset.mark = 'category-name';
    input.addEventListener('input', find);
    input.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    shown().fill = fill;
    fill();
    return [top, input, list];
  }
  // 지금 카테고리의 갈래. 층을 누르면 그 아래에 칸이 열린다: 만들기(마지막 층이면 같은 층에. 5층 전이면 아래에도), 직접 만든 것은 이름도. 만들면 이 프로덕트를 거기에 넣는다
  // 지금 카테고리와 다른 갈래의 층을 누르면(검색해서 나온 줄) 그 층의 갈래를 대신 보인다. 다시 누르면 지금 카테고리로 돌아온다
  function categoryNow(product, counts) {
    const current = product.category ? categories.above(product.category) : [], at = shown().step ?? null;
    const key = at && !current.includes(at) ? at : product.category, chain = categories.above(key).reverse(), count = counts.get(key);
    if (!key) return [];
    const beside = one => categories.isLeaf(one) ? categories.above(one)[1] : null; // 같은 층에 만들 때의 위 갈래. 맨 위층의 마지막 층은 없다
    const box = el('div', null, 'buy-category-at'), where = el('div', null, 'buy-node-where');
    const crumbs = categoryCrumbs(chain, categoryText, one => {
      if (!beside(one) && !categories.canHold(one) && !isCustom(one) || isMaking(one)) return null;
      const step = press(null, 'buy-crumb', 'step ' + one, () => { Object.assign(shown(), {step:at === one ? null : one, stepName:'', belowName:'', seen:null}); paint(); });
      step.setAttribute('aria-pressed', String(at === one));
      return step;
    });
    where.append(crumbs, categoryLevel(chain.length, categories.isLeaf(key)),
      ...product.base_by && product.base_category === key ? [el('span', byText(product.base_by), 'buy-by')] : []);
    box.append(where, ...count ? [el('small', count.toLocaleString('ko-KR'))] : []);
    if (!at) return [box];
    const nodes = [box];
    if (isCustom(at)) {
      const input = el('input', null, 'control buy-typing');
      input.maxLength = 40;
      input.value = categoryText(at);
      input.dataset.mark = 'step-rename';
      nodes.push(field('이름', leaveToSave(input, () => renameCategory(at, input.value))));
    }
    if (beside(at)) nodes.push(...maker('같은 층에 만들기', beside(at), 'step-new', 'stepName'));
    if (categories.canHold(at)) nodes.push(...maker('아래에 만들기', at, 'step-below', 'belowName'));
    return nodes;
  }
  // 새 이름 칸과 만들기. 친 글은 shown[kept]에 남는다
  function maker(head, parent, mark, kept) {
    const input = el('input', null, 'control buy-typing'), line = el('div', null, 'buy-category-make');
    const add = button('만들기', {primary:true, onClick:() => { if (createCategory(input.value, parent)) add.disabled = true; }});
    input.maxLength = 40;
    input.value = shown()[kept] ?? '';
    input.placeholder = '새 카테고리 이름';
    input.dataset.mark = mark;
    input.setAttribute('aria-label', head === '같은 층에 만들기' ? '같은 층의 새 카테고리 이름' : '아래의 새 카테고리 이름');
    input.addEventListener('input', () => { shown()[kept] = input.value; add.disabled = !input.value.trim(); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    add.disabled = !input.value.trim();
    line.append(input, add);
    return [el('h3', head, 'buy-category-head'), line];
  }
  // 치지 않으면 같은 갈래의 것(층을 누르면 그 아래에서 프로덕트가 담긴 것과 직접 만든 것)이고, 직접 고른 뒤에는 바탕의 것이 맨 앞에 남아 누르면 돌아간다. 바탕의 것이 없으면 '처음 카테고리로'
  function categoryPanel({id}, line) {
    const product = () => data().productById.get(id) ?? {}, links = el('div', null, 'buy-category-links');
    links.append(press('새 카테고리', 'buy-link buy-other', 'new-category', () => {
      const [, above] = categories.above(product().category); // 처음에는 지금 카테고리의 옆자리. 위 갈래가 없으면 맨 위
      open({view:'newCategory', line:line.id, name:shown().typed.trim(), typed:'', parent:above ?? null});
    }), press('관리', 'buy-link buy-other', 'manage', () => openNames()));
    const {input_category:picked, base_category:first, category} = product();
    if (picked && !(first && categories.isLeaf(first))) links.append(press('처음 카테고리로', 'buy-link buy-other', 'first-category', () => chooseCategory(product(), category)));
    const counts = countByCategory(data());
    // 누른 층의 아래. 마지막 층을 누르면 그 위 갈래의 아래(같은 층과 그 옆 갈래)
    const layer = () => {
      const at = shown().step;
      return at ? (categories.isLeaf(at) ? categories.above(at)[1] : at) : null;
    };
    const nearby = () => {
      const under = layer(), {base_category:first, category:now} = product();
      // 카테고리가 없으면 옆자리도 없다. 맨 위 갈래를 대신 내면 그중 마지막 층 하나(기프트 카드)만 늘 뜬다
      if (!under) return [first, ...now ? categories.near(now) : []];
      // 검색해서 나온 줄의 층을 눌렀으면 그때 보이던 것(shown.seen)도 남긴다
      const found = [...new Set([...categories.below(under).filter(key => counts.get(key) || isCustom(key)), ...(shown().seen ?? []).filter(key => categories.above(key).includes(under))])].filter(key => key !== now);
      return [...first && categories.above(first).includes(under) ? [first] : [], ...found.sort((a, b) => categories.lineText(a).localeCompare(categories.lineText(b), 'ko'))];
    };
    return [...categoryNow(product(), counts), ...categoryPicker({
      count:key => counts.get(key) ?? 0,
      now:() => product().category, near:() => nearby().filter(categories.isLeaf), use:categories.isLeaf, leaf:true, shows:false,
      mark:key => product().base_by && product().base_category === key ? [el('span', byText(product().base_by), 'buy-by')] : [],
      steps:{
        // 누른 층 아래의 줄은 그 층 밑의 갈래만 적는다
        chain:key => {
          const under = shown().typed.trim() ? null : layer(), chain = categories.above(key).reverse();
          return under && chain.includes(under) ? chain.slice(categories.above(under).length) : chain;
        },
        press(one) {
          clearTimeout(shown().wait);
          Object.assign(shown(), {step:one, stepName:'', belowName:'', seen:shown().typed.trim() ? shown().found : shown().seen, typed:'', found:null});
          paint();
          sheet.body.scrollTop = 0; // 누른 층의 갈래와 만들 칸이 위에 있다
        },
      },
      pick:key => { Object.assign(shown(), {step:null, seen:null}); chooseCategory(product(), key); },
    }), links];
  }
  // 이름과 상위 카테고리. 상위는 비워도 된다
  function newCategory(line) {
    const input = el('input', null, 'control buy-typing'), parents = key => !isCustom(key) || categories.canHold(key), above = categories.above(line.product.category).filter(parents), heading = el('h3', '상위 카테고리', 'buy-category-head');
    input.value = shown().name;
    input.maxLength = 40;
    input.addEventListener('input', () => { shown().name = input.value; });
    const picker = categoryPicker({now:() => shown().parent, near:() => above.length ? above : categories.near(null), use:parents, pick:key => { shown().parent = key; paint(); }});
    const clear = shown().parent ? [press('상위 비우기', 'buy-link buy-other', 'no-parent', () => { shown().parent = null; paint(); })] : [];
    return {title:'새 카테고리', nodes:[field('이름', input), heading, ...picker, ...clear],
      foot:[button('취소', {onClick:() => open({view:'product', tab:'category', line:line.id})}), button('저장', {primary:true, submit:true})]};
  }
  return {picker:categoryPicker, panel:categoryPanel, newCategory};
}
