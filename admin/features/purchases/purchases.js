import {el, button, page, pageHead, chips, status as statusLine, card } from '../../design/ui.js';
import {STATE, addDays, dayHeading, groupByDay, kstDay, kstTime, memberActions, money, paymentText, purchaseTitle, recordLabel} from './purchases-logic.js';
import {createNotice} from '../../design/notice.js';

// 구매 연결: 날짜별 구매 이벤트에 결제 기록(같은 결제를 알린 다른 출처)과 상품이 붙어 있다.
// 붙이기·떼기·맞음·되돌리기는 hojin-dw의 사람 결정 표에 남고, 자동 연결보다 앞선다.
const URL_ = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/purchase-links';
const WINDOW_DAYS = 30;
const ISSUE_DAYS = 365;

const ACTION_LABEL = {confirm:'맞음', detach:'떼기', reset:'되돌리기'};
const ACTION_TITLE = {
  confirm:'추정으로 묶인 연결이 맞다고 확정해요.',
  detach:'이 기록을 이 구매에서 떼어 따로 둬요.',
  reset:'직접 붙이거나 뗀 것을 지우고 자동 연결로 돌려요.',
};
const ACTION_DONE = {confirm:'맞다고 확정했습니다', detach:'떼어 냈습니다', reset:'자동 연결로 되돌렸습니다', attach:'붙였습니다'};

export function mountPurchases(client) {
  const controller = new AbortController();
  const signal = controller.signal;
  const today = kstDay(new Date().toISOString());
  let mode = 'issues';
  let from = addDays(today, -(ISSUE_DAYS - 1));
  const to = addDays(today, 1);
  let purchases = [];
  let busy = false;

  const root = page({className:'purchases-view'});
  const head = pageHead('구매 연결', {note:'날짜별 구매에 결제 기록과 상품이 붙어 있어요. 잘못 묶인 건 떼고, 빠진 결제는 붙여요.', onRefresh:() => load()});
  const modes = chips([{value:'issues', label:'확인할 것'}, {value:'all', label:'날짜별 전부'}], {
    selected:mode, label:'보기', tabs:true, onChange:value => {
      mode = value;
      from = addDays(today, -((mode === 'issues' ? ISSUE_DAYS : WINDOW_DAYS) - 1));
      load();
    },
  });
  const status = statusLine();
  const list = el('div', null, 'purchases-list');
  const more = button('이전 30일 더 보기');
  more.classList.add('purchases-more');
  more.onclick = () => { from = addDays(from, -WINDOW_DAYS); load(); };
  // 다른 화면처럼 카드 하나. 첫 줄은 보기 탭과 오른쪽 끝의 새로고침.
  const body = card(null, {className:'purchases-body'});
  const top = el('div', null, 'ui-card-tabs');
  top.append(modes.element, head.actions);
  body.append(top, status.element, list, more);
  const notice = createNotice(root), loadNotice = createNotice(root);
  root.append(head.element, body);

  async function call(body) {
    const {data} = await client.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error('session');
    const response = await fetch(URL_, {
      method:'POST', signal, cache:'no-store',
      headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
      body:JSON.stringify(body),
    });
    if (!response.ok) throw new Error('http ' + response.status);
    return response.json();
  }

  async function load({keepScroll = false} = {}) {
    if (busy) return;
    busy = true;
    head.setBusy(true);
    const y = window.scrollY;
    if (!keepScroll) { status.set(''); loadNotice.busy('불러오는 중…'); }
    try {
      const body = await call({op:'board', from, to, issues:mode === 'issues'});
      if (signal.aborted) return;
      purchases = body.purchases ?? [];
      render();
      loadNotice.clear();
      status.set(mode === 'issues'
        ? (purchases.length ? `최근 1년에서 확인할 구매 ${purchases.length}개` : '확인할 구매가 없어요.')
        : `${from} ~ ${today} 구매 ${purchases.length}개`);
      if (keepScroll) window.scrollTo(0, y);
    } catch {
      if (!signal.aborted) { status.set(''); loadNotice.bad('구매를 불러오지 못했습니다. 새로고침해 주세요.'); }
    } finally {
      busy = false;
      head.setBusy(false);
    }
  }

  async function decide(action, orderKey, target, label, control) {
    if (control) control.disabled = true;
    try {
      await call({op:'decide', action, order_key:orderKey, ...(target ? {target} : {})});
      if (signal.aborted) return;
      await load({keepScroll:true});
      notice.ok(`${label}: ${ACTION_DONE[action]}.`);
    } catch {
      if (signal.aborted) return;
      notice.bad('저장하지 못했습니다. 다시 시도해 주세요.');
      if (control) control.disabled = false;
    }
  }

  function badge(text, tone) {
    const b = el('span', text, 'purchases-badge');
    if (tone) b.dataset.tone = tone;
    return b;
  }

  function memberRow(p, m) {
    const row = el('li', null, 'purchases-member');
    const line = el('p', null, 'purchases-member-line');
    line.append(el('span', recordLabel(m), 'purchases-member-kind'));
    if (m.seller || m.platform) line.append(' ' + (m.seller || m.platform));
    const meta = [m.day, kstTime(m.at), money(m.amount, m.currency)].filter(Boolean).join(' · ');
    line.append(el('span', ' · ' + meta, 'purchases-quiet'));
    if (m.canonical && p.members.length > 1) line.append(' ', badge('대표'));
    if (m.estimated) line.append(' ', badge('추정', 'warn'));
    if (m.manual) line.append(' ', badge('직접'));
    row.append(line);
    if (m.basis && p.members.length > 1) row.append(el('p', '묶인 근거: ' + m.basis, 'purchases-basis'));
    const actions = memberActions(p, m);
    if (actions.length) {
      const bar = el('div', null, 'purchases-actions');
      for (const a of actions) {
        const b = button(ACTION_LABEL[a]);
        b.title = ACTION_TITLE[a];
        b.onclick = () => decide(a, m.order_key, null, recordLabel(m), b);
        bar.append(b);
      }
      row.append(bar);
    }
    return row;
  }

  async function showCandidates(p, box, control) {
    control.disabled = true;
    box.replaceChildren();
    notice.busy('후보 찾는 중…');
    const canon = p.members.find(m => m.canonical) ?? p.members[0];
    try {
      const {candidates = []} = await call({op:'candidates', order_key:canon.order_key});
      if (signal.aborted) return;
      notice.clear();
      if (!candidates.length) { box.replaceChildren(el('p', '앞뒤 3일 안에 붙일 기록이 없어요.', 'purchases-quiet')); return; }
      const ul = el('ul', null, 'purchases-candidates');
      for (const c of candidates) {
        const li = el('li', null, 'purchases-candidate');
        const text = el('p', null, 'purchases-member-line');
        text.append(el('span', recordLabel(c), 'purchases-member-kind'));
        if (c.seller || c.platform) text.append(' ' + (c.seller || c.platform));
        const meta = [c.day, kstTime(c.at), money(c.amount, c.currency), c.members > 1 ? `${c.members}개 기록 묶음` : null,
          c.lines ? `상품 ${c.lines}줄` : null].filter(Boolean).join(' · ');
        text.append(el('span', ' · ' + meta, 'purchases-quiet'));
        const attach = button('붙이기');
        attach.title = '이 기록(과 함께 묶인 기록)을 이 구매에 붙여요.';
        attach.onclick = () => decide('attach', c.order_key, canon.order_key, recordLabel(c), attach);
        li.append(text, attach);
        ul.append(li);
      }
      const close = button('닫기');
      close.onclick = () => { box.replaceChildren(); control.disabled = false; };
      box.replaceChildren(el('p', '앞뒤 3일 안, 금액이 가까운 순', 'purchases-quiet'), ul, close);
    } catch {
      if (signal.aborted) return;
      notice.clear();
      box.replaceChildren(el('p', '후보를 불러오지 못했습니다.', 'purchases-quiet'));
      control.disabled = false;
    }
  }

  function purchaseCard(p) {
    const card = el('article', null, 'purchases-card');
    const top = el('div', null, 'purchases-top');
    top.append(el('h3', purchaseTitle(p), 'purchases-title'));
    const sum = el('p', null, 'purchases-sum');
    sum.append(el('strong', money(p.net, p.currency) || '금액 없음'));
    const state = STATE.get(p.state);
    if (state) sum.append(' ', badge(state.label, state.tone));
    if (p.estimated) sum.append(' ', badge('추정 연결 있음', 'warn'));
    top.append(sum);
    card.append(top);

    if (p.payments.length) {
      const sec = el('section', null, 'purchases-section');
      sec.append(el('h4', '결제', 'purchases-label'));
      const ul = el('ul', null, 'purchases-rows');
      for (const row of p.payments) ul.append(el('li', paymentText(row)));
      sec.append(ul);
      card.append(sec);
    }
    if (p.lines.length) {
      const sec = el('section', null, 'purchases-section');
      sec.append(el('h4', '상품', 'purchases-label'));
      const ul = el('ul', null, 'purchases-rows');
      for (const l of p.lines) {
        const li = el('li', [l.name, Number(l.qty) > 1 ? `×${Number(l.qty)}` : null, money(l.paid)].filter(Boolean).join(' · '));
        if (l.cancelled) li.classList.add('purchases-cancelled');
        ul.append(li);
      }
      sec.append(ul);
      card.append(sec);
    }
    const sec = el('section', null, 'purchases-section');
    sec.append(el('h4', `묶인 기록 ${p.members.length}`, 'purchases-label'));
    const ul = el('ul', null, 'purchases-members');
    for (const m of p.members) ul.append(memberRow(p, m));
    sec.append(ul);
    const box = el('div', null, 'purchases-candidate-box');
    const add = button('결제 기록 붙이기');
    add.title = '같은 결제를 알린 다른 기록(카드 알림·영수증 메일·주문)을 찾아 이 구매에 붙여요.';
    add.onclick = () => showCandidates(p, box, add);
    const bar = el('div', null, 'purchases-actions');
    bar.append(add);
    sec.append(bar, box);
    card.append(sec);
    return card;
  }

  function render() {
    more.hidden = mode === 'issues';
    if (!purchases.length) {
      list.replaceChildren(el('p', mode === 'issues' ? '확인할 구매가 없어요.' : '이 기간에 구매가 없어요.', 'purchases-quiet'));
      return;
    }
    list.replaceChildren(...groupByDay(purchases).map(g => {
      const day = el('section', null, 'purchases-day');
      day.append(el('h2', dayHeading(g.day, today), 'purchases-date'), ...g.purchases.map(purchaseCard));
      return day;
    }));
  }

  void load();
  return {element:root, dispose() { controller.abort(); }};
}
