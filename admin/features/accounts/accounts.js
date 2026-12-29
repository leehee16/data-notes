// 계정 관리: 왼쪽은 작업공간에 이름이 있는 계정, 오른쪽은 고른 계정의 메뉴별 권한. 좁은 화면에서는 누르면 팝업으로 연다.
// 표는 public.account와 public.account_access, 읽기는 함수 account_list. 비밀번호는 엣지 함수 account-password가 정한다.
import { button, card, el, field, page, pageHead } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { createNotice } from '../../design/notice.js';
import { writerName } from '../../design/badges.js';
import { accessRows, kindName, passwordProblem } from './accounts-logic.js';

export function mountAccounts({client, features, label, passkey}) {
  const element = page({className:'accounts-page'});
  const notice = createNotice(element), loadNotice = createNotice(element);
  const box = card(null, {className:'accounts-card'}), list = el('ul', null, 'accounts-list'), side = el('section', null, 'accounts-detail');
  box.append(list, side);
  element.append(pageHead(label).element, box);
  box.hidden = true;
  let accounts = [], picked = null, disposed = false;
  const narrow = () => getComputedStyle(side).display === 'none';

  function detail(account, beforePassword) {
    const head = el('div', null, 'accounts-head'), who = el('div'), nodes = [head];
    who.append(writerName(account.name, account.badge, 'h2'), el('p', [kindName(account.kind), account.email].filter(Boolean).join(' · ')));
    head.append(who);
    if (account.can_set_password) head.append(button('비밀번호 정하기', {onClick:() => { beforePassword?.(); openPassword(account); }}));
    // 패스키는 지금 로그인한 내 계정에만
    if (passkey && account.email === passkey.email) {
      const register = button('패스키 등록', {onClick:async () => {
        register.disabled = true;
        beforePassword?.(); // 좁은 화면의 팝업은 닫아야 결과 말풍선이 보인다
        try {
          await passkey.register();
          notice.ok('패스키를 등록했어요.');
        } catch { notice.bad('패스키를 등록하지 못했어요. 다시 눌러 주세요.'); }
        finally { register.disabled = false; }
      }});
      head.append(register);
    }
    const rows = accessRows(account.access, features);
    if (rows.length) {
      const table = el('table', null, 'accounts-access'), top = el('tr'), body = el('tbody'), thead = el('thead');
      for (const name of ['메뉴', '누구 자료', '권한']) { const cell = el('th', name); cell.scope = 'col'; top.append(cell); }
      thead.append(top);
      for (const cells of rows) { const row = el('tr'); row.append(...cells.map(text => el('td', text))); body.append(row); }
      table.append(thead, body);
      nodes.push(table);
    }
    return nodes;
  }
  const sheet = popup({wide:true});
  function choose(account) {
    picked = account;
    for (const node of list.querySelectorAll('button')) node.setAttribute('aria-pressed', String(node.dataset.key === account.key));
    side.replaceChildren(...detail(account));
  }
  function draw() {
    list.replaceChildren(...accounts.map(account => {
      const row = el('li'), open = el('button', null, 'accounts-row');
      open.type = 'button';
      open.dataset.key = account.key;
      open.append(writerName(account.name, account.badge), el('span', kindName(account.kind), 'accounts-kind'));
      open.addEventListener('click', () => {
        choose(account);
        if (!narrow()) return;
        sheet.heading.textContent = account.name;
        sheet.body.replaceChildren(...detail(account, sheet.close));
        sheet.open();
      });
      row.append(open);
      return row;
    }));
    choose(accounts.find(({key}) => key === picked?.key) ?? accounts[0]);
    box.hidden = false;
  }

  // ---- 비밀번호 정하기
  const word = el('input', null, 'control'), email = el('input'), context = el('p', null, 'accounts-context');
  Object.assign(word, {type:'password', name:'new-password', autocomplete:'new-password', required:true, maxLength:72});
  // 비밀번호 관리자가 이 계정의 것으로 기억하게 한다. 화면에는 보이지 않는다.
  Object.assign(email, {type:'email', name:'username', autocomplete:'username', hidden:true, readOnly:true});
  let target = null;
  const passwordBox = popup({title:'비밀번호 정하기', changed:() => Boolean(word.value), onSubmit:() => void savePassword(), onClose() { word.value = ''; notice.clear('bad'); }});
  passwordBox.body.append(context, email, field('새 비밀번호', word));
  passwordBox.foot.append(button('취소', {onClick:passwordBox.requestClose}), button('저장', {primary:true, submit:true}));
  function openPassword(account) {
    target = account;
    context.textContent = [account.name, account.email].join(' · ');
    email.value = account.email;
    word.value = '';
    passwordBox.open(word);
  }
  async function savePassword() {
    if (!word.value) { word.focus(); return; }
    passwordBox.setBusy(true);
    notice.busy('저장 중…');
    let failed = '';
    try {
      const {data} = await client.auth.getSession();
      const response = await fetch(document.body.dataset.url + '/functions/v1/account-password', {method:'POST', cache:'no-store', signal:AbortSignal.timeout(20000),
        headers:{Authorization:'Bearer ' + data.session.access_token, 'Content-Type':'application/json'}, body:JSON.stringify({account:target.key, password:word.value})});
      if (!response.ok) failed = passwordProblem(await response.json().catch(() => ({})));
    } catch { failed = passwordProblem({}); }
    if (disposed) return;
    passwordBox.setBusy(false);
    if (failed) { notice.bad(failed); return; }
    word.value = '';
    passwordBox.close();
    notice.ok('비밀번호를 정했어요.');
  }

  element.append(sheet.element, passwordBox.element);
  (async () => {
    loadNotice.busy('불러오는 중…');
    const {data, error} = await client.rpc('account_list');
    if (disposed) return;
    if (error || !data?.length) { loadNotice.bad('계정을 불러오지 못했어요. 메뉴를 다시 눌러 주세요.'); return; }
    loadNotice.clear();
    accounts = data;
    draw();
  })().catch(() => { if (!disposed) loadNotice.bad('계정을 불러오지 못했어요. 메뉴를 다시 눌러 주세요.'); });
  return {element, leave() { sheet.close(); passwordBox.close(); }, dispose() { disposed = true; sheet.close(); passwordBox.close(); }};
}
