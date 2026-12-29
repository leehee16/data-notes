// 글에 넣는 요소의 누르는 동작과, 화면 폭에 맞춰 다시 그리는 일. 글을 그린 뒤 mountBlocks(그린 곳, popup)을 부른다.
// popup은 부르는 쪽이 넘긴다: 작업공간과 공개 글이 design/popup.js를 서로 다른 자리에서 불러오기 때문이다.
import { columnList, dataTable, drawErd, esc, drawLine, flow, grid, inline, paintSql, readChart, readyFlow, readQuery, readSchema, readTable, record, renderBlock, useTex } from './blocks.js';

const mounted = new WeakSet();

// 수식을 그리는 코드와 모양은 이 사이트가 내주는 파일이고, 수식이 있는 글에서만 불러온다. 공개 글은 서버가 이미 그려서 코드가 필요 없다.
const TEX = '/admin-assets/vendor/katex/';
let loading = null;
const loadTex = () => loading ??= import(/* webpackIgnore: true */ TEX + 'katex.js').then(module => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = TEX + 'katex.css';
  document.head.append(link);
  useTex(module.default);
}).catch(error => { loading = null; throw error; });

// 순서도를 그리는 코드도 같은 방식이다. 공개 글은 서버가 이미 그렸다.
const FLOW = '/admin-assets/vendor/mermaid/mermaid.js';
let drawer = null;
const loadFlow = () => drawer ??= import(/* webpackIgnore: true */ FLOW).then(module => module.default).catch(error => { drawer = null; throw error; });

// 작업공간에서 이미지 주소를 넣는 함수(admin/images.js의 show). 공개 글은 서버가 이미 넣었다.
let showImages = null;
export const useImages = show => { showImages = show; };
// 작업공간에서 데이터 상자의 쿼리를 실행하는 것(query-run.js의 createQueries). 공개 글은 서버가 이미 결과를 그렸다.
let queries = null, problemOf = null;
export const useQueries = (runner, problem) => { queries = runner; problemOf = problem; };
const missing = node => {
  const hint = document.createElement('p');
  hint.className = 'blk-hint blk-image-missing';
  hint.textContent = '이미지를 불러오지 못했어요.';
  node.replaceWith(hint);
};

export function mountBlocks(root, popup) {
  void showImages?.(root, {onMissing:missing});
  const show = (title, html, {wide = false, copy = ''} = {}) => {
    const box = popup({title, wide, className:'blk-popup', onClose:() => box.element.remove()});
    box.body.innerHTML = html;
    if (copy) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button';
      button.textContent = '복사';
      button.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(copy); button.textContent = '복사했어요'; }
        catch { button.textContent = '복사하지 못했어요'; }
      });
      box.foot.append(button);
    }
    box.open();
    return box;
  };
  const whenWide = (node, draw) => {
    let width = 0;
    const run = () => { const now = node.clientWidth; if (now && now !== width) { width = now; draw(now); } };
    run();
    if (typeof ResizeObserver === 'function') new ResizeObserver(run).observe(node);
  };

  // 잘린 글이나 화면 밖 열이 있는 표만 줄을 누를 수 있다. 누르면 그 줄만 팝업으로 보인다.
  function rows(scroll, table, pane = scroll) {
    const list = [...scroll.querySelectorAll('tbody tr')];
    const check = () => {
      const over = pane.scrollWidth > pane.clientWidth + 2;
      const on = over || [...scroll.querySelectorAll('td > span')].some(cell => cell.scrollHeight > cell.clientHeight + 2);
      scroll.toggleAttribute('data-more', pane === scroll && over && scroll.scrollLeft + scroll.clientWidth < scroll.scrollWidth - 4);
      for (const row of list) if (on) row.tabIndex = 0; else row.removeAttribute('tabindex');
    };
    const open = event => {
      const row = event.target.closest('tr[tabindex]');
      if (!row || event.target.closest('a') || (event.type === 'keydown' && event.key !== 'Enter') || !getSelection().isCollapsed) return;
      event.preventDefault();
      const cells = table.rows[list.indexOf(row)];
      show((cells[0] ?? '한 줄').replaceAll('**', ''), record(table, cells));
    };
    whenWide(scroll, check);
    scroll.addEventListener('scroll', check, {passive:true});
    scroll.addEventListener('click', open);
    scroll.addEventListener('keydown', open);
  }

  // 긴 식은 = 나 + 뒤에서 줄이 바뀐다. 못 나누는 식(분수, 행렬)은 글자를 줄이고, 그래도 넘치면 그 식만 옆으로 민다.
  function fitMath(line) {
    const shrink = () => {
      line.style.fontSize = '';
      const over = line.scrollWidth / line.clientWidth;
      if (over > 1.01) line.style.fontSize = Math.max(.72, .98 / over) + 'em';
      fade();
    };
    const fade = () => line.toggleAttribute('data-more', line.scrollLeft + line.clientWidth < line.scrollWidth - 4);
    whenWide(line, shrink);
    document.fonts?.ready.then(shrink);
    line.addEventListener('scroll', fade, {passive:true});
  }

  function line(block, svg, table, axis) {
    const read = block.querySelector('.blk-read');
    let picked = null, plan;
    if (read.dataset.tones) table.tones = new Map(JSON.parse(read.dataset.tones)); // 글 전체에서 정한 색
    const draw = () => {
      const width = svg.clientWidth;
      if (!width) return;
      plan = drawLine(table, width, picked, axis);
      svg.setAttribute('viewBox', `0 0 ${width} 220`);
      svg.innerHTML = plan.svg;
      read.innerHTML = plan.read;
    };
    const pick = i => { if (i !== picked) { picked = i; draw(); } };
    const point = event => {
      if (!plan) return;
      const x = event.clientX - svg.getBoundingClientRect().left;
      pick(plan.xs.reduce((best, at, i) => Math.abs(at - x) < Math.abs(plan.xs[best] - x) ? i : best, 0));
    };
    whenWide(svg, draw);
    svg.addEventListener('pointerdown', point);
    svg.addEventListener('pointermove', point);
    svg.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') pick(null); });
    svg.addEventListener('keydown', event => {
      const step = {ArrowRight:1, ArrowLeft:-1}[event.key];
      if (!step || !plan) return;
      event.preventDefault();
      pick(Math.min(table.rows.length - 1, Math.max(0, plan.at + step)));
    });
  }

  // 데이터 상자: 실행한 결과로 바꾼다. 아는 결과는 바로 넣어서 다른 글을 쓰는 동안 깜빡이지 않는다.
  function fillData(block, place, all) {
    const {title, text:sql} = block.dataset, kept = queries.kept(root), old = kept[place];
    const put = result => {
      if (!block.isConnected) return;
      kept[place] = {sql, html:dataTable(title, result)};
      block.outerHTML = kept[place].html;
      mountBlocks(root, popup);
    };
    // 앞의 결과(없으면 쿼리)와 '실행'. 다른 상자의 결과가 이 자리에 남아 있으면 쓰지 않는다.
    const ask = (error, busy = false) => {
      const before = old && !all.some(other => other !== block && other.dataset.text === old.sql);
      block.innerHTML = before ? old.html.replace(/^<figure[^>]*>|<\/figure>\s*$/g, '') : (title ? `<figcaption>${inline(title)}</figcaption>` : '') + paintSql(sql);
      block.toggleAttribute('data-old', Boolean(before));
      if (error) block.insertAdjacentHTML('beforeend', `<p class="blk-hint blk-data-hint">${esc(problemOf(error))}</p>`);
      block.insertAdjacentHTML('beforeend', `<div class="blk-foot"><button class="button button-small" type="button">${busy ? '실행 중…' : '실행'}</button></div>`);
      const button = block.lastElementChild.firstElementChild;
      button.disabled = busy;
      button.addEventListener('click', () => { ask(null, true); wait(queries.press(sql)); });
    };
    const wait = answer => answer.then(put, error => { if (block.isConnected) ask(error); });
    const known = queries.known(sql), wrong = queries.wrong(sql);
    if (known) put(known);
    else if (queries.running(sql)) { ask(null, true); wait(queries.press(sql)); }
    else if (wrong) ask(wrong);
    else if (queries.waits(sql)) ask();
    else wait(queries.run(sql));
  }
  const fresh = queries ? [...root.querySelectorAll('.blk[data-blk="data"]')].filter(block => !mounted.has(block)) : [];
  fresh.forEach(block => mounted.add(block));
  fresh.forEach(fillData);

  const waiting = [...root.querySelectorAll('.blk[data-wait]')];
  if (waiting.length) loadTex().then(() => {
    for (const block of waiting) {
      if (!block.isConnected) continue;
      const {title, text, wait} = block.dataset;
      block.outerHTML = renderBlock('math ' + title, text, {edit:wait === 'edit'}).html;
    }
    mountBlocks(root, popup);
  }, () => {}); // 못 불러오면 적은 글자 그대로 남는다

  const drawings = [...root.querySelectorAll('.flow-wait:not([data-failed])')];
  if (drawings.length) loadFlow().then(async mermaid => {
    await readyFlow(mermaid, drawings.map(node => node.dataset.source));
    for (const node of drawings) {
      if (!node.isConnected) continue;
      const html = flow(node.dataset.source, {edit:Boolean(node.dataset.edit)});
      if (html.startsWith('<div class="flow-wait"')) node.dataset.failed = '';
      else node.outerHTML = html;
    }
    mountBlocks(root, popup);
  }).catch(() => {}); // 못 불러오면 적은 글자 그대로 남는다

  for (const button of root.querySelectorAll('.code-copy')) {
    if (mounted.has(button)) continue;
    mounted.add(button);
    button.addEventListener('click', async () => {
      const text = button.parentElement.querySelector('code').textContent.replace(/\n$/, '');
      try { await navigator.clipboard.writeText(text); button.dataset.done = 'yes'; }
      catch { button.dataset.done = 'no'; }
      setTimeout(() => delete button.dataset.done, 2000);
    });
  }
  // 그림은 누르면 제 크기로 팝업에 보인다.
  for (const canvas of root.querySelectorAll('.flow-canvas')) {
    if (mounted.has(canvas)) continue;
    mounted.add(canvas);
    const open = event => {
      if ((event.type === 'keydown' && !['Enter', ' '].includes(event.key)) || !getSelection().isCollapsed) return;
      event.preventDefault();
      const box = show('그림', `<div class="flow-full">${canvas.innerHTML}</div>`, {wide:true}), svg = box.body.querySelector('svg');
      svg.style.width = svg.viewBox.baseVal.width + 'px';
      svg.style.maxWidth = 'none';
    };
    canvas.addEventListener('click', open);
    canvas.addEventListener('keydown', open);
  }

  for (const block of root.querySelectorAll('.blk:not([data-wait])')) {
    if (mounted.has(block)) continue;
    mounted.add(block);
    const {blk:kind, title, text} = block.dataset, plain = title.replace(/\*\*|`/g, '');
    if (kind === 'schema') {
      const read = readSchema(text), erd = block.querySelector('.blk-erd');
      const entity = id => {
        const table = read.tables.find(item => item.id === id);
        show(table.id, (table.note ? `<p class="blk-note">${inline(table.note)}</p>` : '') + columnList(table.columns, true)).heading.classList.add('blk-mono');
      };
      if (erd) whenWide(erd, width => { erd.innerHTML = drawErd(read, width - 2); });
      block.addEventListener('click', event => {
        const button = event.target.closest('[data-entity], [data-open="columns"]');
        if (button) entity(button.dataset.entity ?? read.tables[0].id);
      });
      continue;
    }
    if (kind === 'image') continue;
    if (kind === 'math') { block.querySelectorAll('.blk-tex').forEach(fitMath); continue; }
    const chart = kind === 'chart' ? readChart(text) : null;
    const query = kind === 'query' ? readQuery(text) : null, table = query ? query.table : chart ? chart.table : kind === 'number' ? null : readTable(text);
    const scroll = block.querySelector('.blk-scroll'), svg = block.querySelector('.blk-plot');
    if (scroll) rows(scroll, table);
    if (svg) line(block, svg, table, chart.axis);
    block.addEventListener('click', event => {
      const what = event.target.closest('[data-open]')?.dataset.open;
      if (what === 'sql') show(plain || 'SQL', paintSql(query.sql), {wide:true, copy:query.sql});
      if (what === 'table') {
        const box = show(plain || table.rows.length.toLocaleString('ko-KR') + '줄', grid(table), {wide:true});
        rows(box.body.querySelector('.blk-scroll'), table, box.body);
      }
    });
  }
}
