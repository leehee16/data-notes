// 잘린 글은 '…' 대신 끝을, 더 내릴 수 있는 스크롤은 아래쪽을 옅게 한다. 모양은 fade.css.
// 대상은 따로 적지 않는다: 스타일시트에서 말줄임·여러 줄 자르기·세로 스크롤을 선언한 선택자를 찾는다.
// 실제로 넘칠 때만 표시하므로 짧은 글과 끝까지 내린 목록은 그대로 선명하다.
const SKIP = 'input, textarea, select, .cm-editor, .cm-editor *';
const MARKS = ['data-clipped', 'data-clamp', 'data-fade'];
const clear = value => !value || value === 'none';
const plain = color => !color || color === 'transparent' || color === 'rgba(0, 0, 0, 0)';

export function findSelectors(sheets) {
  const found = {line:new Set(), clamp:new Set(), scroll:new Set()};
  const walk = list => {
    let rules;
    try { rules = list.cssRules; } catch { return; } // 다른 출처의 시트는 읽을 수 없다
    for (const rule of rules ?? []) {
      if (rule.styleSheet) walk(rule.styleSheet);
      if (rule.selectorText && rule.style) {
        const value = name => rule.style.getPropertyValue(name);
        if (value('text-overflow') === 'ellipsis') found.line.add(rule.selectorText);
        if (!clear(value('-webkit-line-clamp')) && value('-webkit-line-clamp') !== 'unset') found.clamp.add(rule.selectorText);
        if (/auto|scroll/.test(value('overflow-y') || value('overflow'))) found.scroll.add(rule.selectorText);
      }
      if (rule.cssRules) walk(rule);
    }
  };
  for (const sheet of sheets) walk(sheet);
  return {line:[...found.line], clamp:[...found.clamp], scroll:[...found.scroll]};
}

function matches(root, selectors) {
  const nodes = new Set();
  for (const selector of selectors) {
    try { for (const node of root.querySelectorAll(selector)) if (!node.matches(SKIP)) nodes.add(node); }
    catch { /* 이 브라우저가 모르는 선택자 */ }
  }
  return [...nodes];
}

export const hasMoreBelow = ({scrollTop, clientHeight, scrollHeight}) => scrollHeight - clientHeight - scrollTop > 1;

export function markFades(document, selectors) {
  const style = node => document.defaultView.getComputedStyle(node);
  // 원래 모양에서 다시 재려고 표시를 먼저 모두 지운다
  for (const node of document.querySelectorAll(MARKS.map(name => '[' + name + ']').join())) for (const name of MARKS) node.removeAttribute(name);
  const marks = [];
  for (const node of matches(document, selectors.line)) {
    const css = style(node);
    if (css.textOverflow === 'ellipsis' && css.overflowX !== 'visible' && clear(css.maskImage) && node.scrollWidth > node.clientWidth) {
      marks.push([node, {'data-clipped':'x'}]);
    }
  }
  for (const node of matches(document, selectors.clamp)) {
    const css = style(node), lines = css.webkitLineClamp;
    if (!clear(lines) && css.display !== 'none' && clear(css.maskImage) && node.scrollHeight > node.clientHeight + 1) {
      marks.push([node, {'data-clipped':'y', 'data-clamp':lines}]);
    }
  }
  const scrollers = matches(document, selectors.scroll).filter(node => {
    if (node === document.body || node === document.documentElement) return false;
    const css = style(node);
    // 바탕이나 테두리가 있는 상자는 옅게 하면 상자까지 흐려진다
    return /auto|scroll/.test(css.overflowY) && clear(css.maskImage) && plain(css.backgroundColor) && !parseFloat(css.borderBottomWidth);
  });
  for (const node of scrollers) if (hasMoreBelow(node)) marks.push([node, {'data-fade':'bottom'}]);
  for (const [node, values] of marks) for (const [name, value] of Object.entries(values)) node.setAttribute(name, value);
  return new Set(scrollers);
}

export function watchFades(document) {
  const view = document.defaultView;
  if (!view?.ResizeObserver || !view.MutationObserver) return;
  let frame = 0, selectors = null, sheets = 0, scrollers = new Set();
  const run = () => {
    frame = 0;
    // 화면을 옮기며 스타일시트가 늘면 선택자를 다시 찾는다
    if (!selectors || sheets !== document.styleSheets.length) {
      sheets = document.styleSheets.length;
      selectors = findSelectors(document.styleSheets);
    }
    scrollers = markFades(document, selectors);
  };
  const schedule = () => { frame ||= view.requestAnimationFrame(run); };
  const resize = new view.ResizeObserver(schedule);
  resize.observe(document.documentElement);
  resize.observe(document.body);
  new view.MutationObserver(schedule).observe(document.body, {
    subtree:true, childList:true, characterData:true, attributes:true,
    attributeFilter:['hidden', 'open', 'class', 'style', 'aria-expanded', 'data-state'],
  });
  // 스크롤은 그 상자만 고친다
  document.addEventListener('scroll', event => {
    const node = event.target;
    if (!scrollers.has(node)) return;
    if (hasMoreBelow(node)) node.setAttribute('data-fade', 'bottom');
    else node.removeAttribute('data-fade');
  }, {capture:true, passive:true});
  document.addEventListener('load', () => { selectors = null; schedule(); }, true);
  document.addEventListener('transitionend', schedule, true);
  view.addEventListener('resize', schedule);
  void document.fonts?.ready.then(schedule);
  schedule();
}

// 화면이 다 뜬 뒤에 시작한다(서버에서 그린 화면을 React가 이어받기 전에 속성을 붙이지 않는다)
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'complete') watchFades(document);
  else window.addEventListener('load', () => watchFades(document), {once:true});
}
