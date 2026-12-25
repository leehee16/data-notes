// 글에 넣는 요소의 누르는 동작과, 화면 폭에 맞춰 다시 그리는 일. 글을 그린 뒤 mountBlocks(그린 곳, popup)을 부른다.
// popup은 부르는 쪽이 넘긴다: 작업공간과 공개 글이 design/popup.js를 서로 다른 자리에서 불러오기 때문이다.
import { columnList, drawErd, drawLine, grid, inline, paintSql, readQuery, readSchema, readTable, record } from './blocks.js';

const mounted = new WeakSet();

export function mountBlocks(root, popup) {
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

  function line(block, svg, table) {
    const read = block.querySelector('.blk-read');
    let picked = null, plan;
    const draw = () => {
      const width = svg.clientWidth;
      if (!width) return;
      plan = drawLine(table, width, picked);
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

  for (const block of root.querySelectorAll('.blk')) {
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
    const query = kind === 'query' ? readQuery(text) : null, table = query ? query.table : kind === 'number' ? null : readTable(text);
    const scroll = block.querySelector('.blk-scroll'), svg = block.querySelector('.blk-plot');
    if (scroll) rows(scroll, table);
    if (svg) line(block, svg, table);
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
