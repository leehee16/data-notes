// 계정 관리: 왼쪽은 작업공간에 이름이 있는 계정, 오른쪽은 고른 계정의 메뉴별 권한. 좁은 화면에서는 누르면 팝업으로 연다.
// 표는 public.account와 public.account_access, 읽기는 함수 account_list. 비밀번호는 엣지 함수 account-password가 정한다.
// 관리 권한이 있으면 에이전트를 여기서 더하고(엣지 함수 account-create), 메뉴 권한(set_account_access, 메뉴의 규칙은 account_area)과
// MCP 도구(set_account_tool, 도구는 mcp_tool, 켜 둔 것은 account_tool)를 바꾼다.
import { button, card, el, field, page, pageHead, pick } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { createNotice } from '../../design/notice.js';
import { writerName } from '../../design/badges.js';
import { accessRows, addProblem, kindName, menuRows, passwordProblem, toolRows } from './accounts-logic.js';

export function mountAccounts({client, access, features, label, passkey}) {
  const element = page({className:'accounts-page'});
  const notice = createNotice(element), loadNotice = createNotice(element);
  const box = card(null, {className:'accounts-card ui-card-flat'}), names = el('div'), list = el('ul', null, 'accounts-list'), side = el('section', null, 'accounts-detail');
  names.append(list);
  if (access === 'manage') names.append(button('계정 추가', {className:'accounts-add', onClick:() => openNew()}));
  box.append(names, side);
  element.append(pageHead(label).element, box);
  box.hidden = true;
  let accounts = [], areas = [], tools = [], turned = [], picked = null, shown = null, disposed = false;
  const manage = access === 'manage';
  const narrow = () => getComputedStyle(side).display === 'none';

  function detail(account, beforePassword) {
    const head = el('div', null, 'accounts-head'), who = el('div'), nodes = [head];
    who.append(writerName(account.name, account.badge, 'h2'), el('p', [kindName(account.kind), account.email].filter(Boolean).join(' · ')));
    head.append(who);
    const agent = manage && account.kind === 'agent';
    const password = account.can_set_password ? button('비밀번호 정하기', {onClick:() => { beforePassword?.(); openPassword(account); }}) : null;
    if (password && !agent) head.append(password);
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
    if (agent) {
      const connect = el('div', null, 'accounts-connect');
      connect.append(button('MCP 주소 복사', {onClick:() => void copyAddress()}));
      if (password) connect.append(password);
      nodes.push(el('h3', '연결', 'accounts-title'), connect, el('h3', '메뉴 권한', 'accounts-title'), permissionTable(account));
      if (menuRows(account.access, areas, features).some(row => !row.value)) nodes.push(readAll(account));
      nodes.push(el('h3', 'MCP 도구', 'accounts-title'), toolTable(account));
    }
    else {
      const rows = accessRows(account.access, features);
      if (rows.length) nodes.push(accessTable(['메뉴', '누구 자료', '권한'], rows.map(cells => cells.map(text => el('td', text)))));
    }
    return nodes;
  }
  function accessTable(names, rows) {
    const table = el('table', null, 'accounts-access'), top = el('tr'), body = el('tbody'), thead = el('thead');
    for (const name of names) { const cell = el('th', name); cell.scope = 'col'; top.append(cell); }
    thead.append(top);
    for (const cells of rows) { const row = el('tr'); row.append(...cells); body.append(row); }
    table.append(thead, body);
    return table;
  }
  function permissionTable(account) {
    return accessTable(['메뉴', '권한'], menuRows(account.access, areas, features).map(({area, label:name, value, choices}) => {
      const select = pick(choices, {value, label:name + ' 권한'}), held = el('td');
      select.dataset.area = area;
      select.addEventListener('change', () => void change(select, () => client.rpc('set_account_access', {p_account:account.key, p_area:area, p_access:select.value || null})));
      held.append(select);
      return [el('td', name), held];
    }));
  }
  // 없는 메뉴만 보기로 넣는다. 있던 권한은 그대로다
  function readAll(account) {
    const all = button('모든 화면 보기', {className:'accounts-do accounts-all', onClick:() => void change(all, () => client.rpc('add_read_access', {p_account:account.key}))});
    return all;
  }
  function toolTable(account) {
    return accessTable(['도구', '필요한 권한', '켜짐'], toolRows(tools, turned, account.key, features).map(({name, title, needs, on}) => {
      const check = el('input'), held = el('td');
      Object.assign(check, {type:'checkbox', checked:on});
      check.setAttribute('aria-label', title);
      check.dataset.tool = name;
      check.addEventListener('change', () => void change(check, () => client.rpc('set_account_tool', {p_account:account.key, p_tool:name, p_on:check.checked})));
      held.append(check);
      return [el('td', title), el('td', needs), held];
    }));
  }
  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(document.body.dataset.url + '/functions/v1/mcp');
      notice.ok('MCP 주소를 복사했어요.');
    } catch { notice.bad('복사하지 못했어요. 다시 눌러 주세요.'); }
  }
  // 계정 목록과, 고칠 수 있으면 켜 둔 도구까지 다시 읽는다
  async function read() {
    const [list, on] = await Promise.all([client.rpc('account_list'), manage ? client.from('account_tool').select('account,tool') : {data:[]}]);
    if (list.error || !list.data?.length || on.error) throw Error();
    accounts = list.data;
    turned = on.data;
  }
  // 하나를 바꾸면 저장하고 목록을 다시 읽는다. 안 되면 다시 읽은 값으로 되돌린다.
  async function change(control, save) {
    const where = control.closest('.accounts-detail, .ui-popup');
    for (const node of where.querySelectorAll('select, input[type=checkbox], button.accounts-do')) node.disabled = true;
    notice.busy('저장 중…');
    const spot = control.dataset.area ?? control.dataset.tool;
    let failed = false;
    try {
      failed = Boolean((await save()).error);
      await read();
    } catch { failed = true; }
    if (disposed) return;
    draw();
    if (sheet.isOpen && shown) paintSheet();
    if (failed) notice.bad('저장하지 못했어요. 다시 골라 주세요.');
    else notice.ok('저장했어요.');
    if (spot) (sheet.isOpen ? sheet.body : side).querySelector(`[data-area="${spot}"], [data-tool="${spot}"]`)?.focus({preventScroll:true});
  }
  const sheet = popup({wide:true});
  function choose(account) {
    picked = account;
    for (const node of list.querySelectorAll('button')) node.setAttribute('aria-pressed', String(node.dataset.key === account.key));
    side.replaceChildren(...detail(account));
  }
  function paintSheet() {
    const account = accounts.find(({key}) => key === shown);
    if (!account) return;
    sheet.heading.textContent = account.name;
    sheet.body.replaceChildren(...detail(account, sheet.close));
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
        shown = account.key;
        paintSheet();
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
      const response = await ask('account-password', {account:target.key, password:word.value});
      if (!response.ok) failed = passwordProblem(await response.json().catch(() => ({})));
    } catch { failed = passwordProblem({}); }
    if (disposed) return;
    passwordBox.setBusy(false);
    if (failed) { notice.bad(failed); return; }
    word.value = '';
    passwordBox.close();
    notice.ok('비밀번호를 정했어요.');
  }

  // ---- 계정 추가: 로그인을 만들고 권한과 도구가 꺼진 에이전트 계정을 더한다
  const newName = el('input', null, 'control'), newEmail = el('input', null, 'control');
  Object.assign(newName, {name:'agent-name', required:true, maxLength:40, autocomplete:'off'});
  Object.assign(newEmail, {type:'email', name:'agent-email', required:true, autocomplete:'off', autocapitalize:'none', spellcheck:false});
  const newBox = popup({title:'계정 추가', changed:() => Boolean(newName.value || newEmail.value), onSubmit:() => void addAccount(), onClose() { newName.value = newEmail.value = ''; notice.clear('bad'); }});
  newBox.body.append(field('이름', newName), field('이메일', newEmail));
  newBox.foot.append(button('취소', {onClick:newBox.requestClose}), button('추가', {primary:true, submit:true}));
  function openNew() {
    newName.value = newEmail.value = '';
    newBox.open(newName);
  }
  async function addAccount() {
    const name = newName.value.trim(), email = newEmail.value.trim();
    if (!name) { newName.focus(); return; }
    if (!email || !newEmail.checkValidity()) { newEmail.focus(); return; }
    newBox.setBusy(true);
    notice.busy('저장 중…');
    let failed = '', made = null;
    try {
      const response = await ask('account-create', {name, email});
      if (response.ok) made = (await response.json()).account;
      else failed = addProblem(await response.json().catch(() => ({})));
    } catch { failed = addProblem({}); }
    if (made) await read().catch(() => {});
    if (disposed) return;
    newBox.setBusy(false);
    if (failed) { notice.bad(failed); return; }
    newName.value = newEmail.value = '';
    newBox.close();
    picked = accounts.find(({key}) => key === made) ?? picked;
    draw();
    notice.ok('계정을 더했어요.');
  }
  async function ask(name, body) {
    const {data} = await client.auth.getSession();
    return fetch(document.body.dataset.url + '/functions/v1/' + name, {method:'POST', cache:'no-store', signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer ' + data.session.access_token, 'Content-Type':'application/json'}, body:JSON.stringify(body)});
  }

  element.append(sheet.element, passwordBox.element, newBox.element);
  (async () => {
    loadNotice.busy('불러오는 중…');
    const [, rules, kinds] = await Promise.all([read(),
      manage ? client.from('account_area').select('key,available_to,top_access') : {data:[]},
      manage ? client.from('mcp_tool').select('name,title,area,needs').order('needs').order('area').order('title') : {data:[]}]);
    if (disposed) return;
    if (rules.error || kinds.error) throw Error();
    loadNotice.clear();
    areas = rules.data;
    tools = kinds.data;
    draw();
  })().catch(() => { if (!disposed) loadNotice.bad('계정을 불러오지 못했어요. 메뉴를 다시 눌러 주세요.'); });
  const closeAll = () => { sheet.close(); passwordBox.close(); newBox.close(); };
  return {element, leave:closeAll, dispose() { disposed = true; closeAll(); }};
}
