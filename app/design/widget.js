// 대시보드 카드 공통 껍데기. 모양은 widget.css.
// 카드 하나는 제목·건수 배지·오른쪽 동작 자리를 가진 header, 내용을 담는 body,
// loading·empty·ready·error 네 상태를 나타내는 state로 나뉜다.
// 대시보드의 tile()은 header의 h2(제목)를 카드 위 이름표(.workspace-tile-label)로 옮긴다.
import { button, el } from './ui.js';

export const WIDGET_STATES = Object.freeze(['loading', 'empty', 'ready', 'error']);
export const WIDGET_KINDS = Object.freeze(['sub-widget', 'mini-widget']);

// 대시보드 카드 4장의 분류(2:2). sub-widget은 큰 기능이 내놓는 요약 위젯, mini-widget은 전용 화면이 없는 독립 위젯이다.
// ownerDomain은 sub-widget을 거느린 화면 이름, moreHref는 그 화면 주소다. #333(알림센터)의 수신함 위젯이 이 계약을 그대로 쓴다.
export const WIDGET_META = Object.freeze({
  inbox: Object.freeze({ id:'inbox', label:'알림센터', kind:'sub-widget', ownerDomain:'알림센터', moreHref:'/notifications/' }),
  search: Object.freeze({ id:'search', label:'통합 검색', kind:'sub-widget', ownerDomain:'작업공간 전체', moreHref:null }),
  quota: Object.freeze({ id:'quota', label:'Claude 사용량', kind:'mini-widget', ownerDomain:null, moreHref:null }),
  location: Object.freeze({ id:'location', label:'발자취', kind:'mini-widget', ownerDomain:null, moreHref:null }),
});

const DEFAULT_STATE_TEXT = {
  loading: '불러오는 중…',
  empty: '',
  ready: '',
  error: '불러오지 못했어요.',
};

export function createWidget({
  id,
  title = WIDGET_META[id]?.label ?? id,
  className = '',
  count = null,
  actions = [],
  moreHref = null,
  moreLabel = '전체 보기',
  state = 'loading',
} = {}) {
  if (!id) throw new Error('위젯 id가 없어요.');
  const element = el('section', null, ['workspace-section', 'widget', className].filter(Boolean).join(' '));
  element.dataset.widgetId = id;
  const titleId = id + '-title';
  element.setAttribute('aria-labelledby', titleId);

  const header = el('header', null, 'widget-head');
  const titleNode = el('h2', null, 'widget-title');
  titleNode.id = titleId;
  const countNode = el('span', null, 'widget-count');
  countNode.hidden = true;
  const actionsNode = el('div', null, 'widget-actions');
  header.append(titleNode, actionsNode);

  const body = el('div', null, 'widget-body');
  const stateNode = el('div', null, 'widget-state');
  stateNode.setAttribute('role', 'status');
  const stateText = el('p', null, 'widget-state-text');
  const retryButton = button('다시 읽기', { small:true, className:'widget-retry' });
  retryButton.hidden = true;
  stateNode.append(stateText, retryButton);
  element.append(header, body, stateNode);

  let currentTitle = title ?? id;
  let currentCount = null;
  let retryHandler = null;
  let currentState = 'ready';

  function paintTitle() {
    titleNode.replaceChildren(currentTitle);
    if (currentCount !== null) titleNode.append(' ', countNode);
  }
  function setTitle(next) {
    currentTitle = next ?? '';
    paintTitle();
  }
  function setCount(value) {
    const number = value === null || value === undefined ? NaN : Number(value);
    currentCount = Number.isFinite(number) && number > 0 ? value : null;
    countNode.textContent = currentCount === null ? '' : String(currentCount);
    countNode.hidden = currentCount === null;
    paintTitle();
  }
  function setState(next, { message, retry = null, retryLabel = '다시 읽기', keepBody = false } = {}) {
    if (!WIDGET_STATES.includes(next)) throw new Error('알 수 없는 위젯 상태: ' + next);
    currentState = next;
    element.dataset.state = next;
    const visible = next !== 'ready';
    stateNode.hidden = !visible;
    body.hidden = visible && !keepBody;
    stateText.textContent = message ?? DEFAULT_STATE_TEXT[next];
    retryHandler = next === 'error' && typeof retry === 'function' ? retry : null;
    retryButton.hidden = retryHandler === null;
    retryButton.textContent = retryLabel;
  }
  retryButton.addEventListener('click', () => { retryHandler?.(); });

  actionsNode.append(...actions.filter(Boolean));
  let moreNode = null;
  if (moreHref) {
    moreNode = el('a', moreLabel, 'button button-small button-quiet widget-more');
    moreNode.href = moreHref;
    actionsNode.append(moreNode);
  }

  setCount(count);
  setState(state);
  return {
    element, header, title:titleNode, count:countNode, actions:actionsNode, body, state:stateNode, more:moreNode,
    setTitle, setCount, setState,
    get status() { return currentState; },
  };
}
