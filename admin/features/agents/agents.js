// 작업공간에 들어올 수 있는 에이전트와, 에이전트에게 줄 일회용 로그인 코드. 권한은 표 agent_permissions에 있다.
import { button, card, el, empty, page, pageHead } from '../../design/ui.js';
import { createNotice } from '../../design/notice.js';
import { popup } from '../../design/popup.js';

export function mountAgents({client, owner}) {
  let disposed = false;
  const root = page({className:'agents'}), box = card(null), list = el('ul', null, 'agents-list');
  root.append(pageHead('에이전트').element, box);
  box.append(list);
  const notice = createNotice(root);
  let open = null;

  function showCode(name, code) {
    const input = el('input', null, 'control agents-code');
    input.readOnly = true;
    input.value = code;
    input.setAttribute('aria-label', '코드');
    input.addEventListener('focus', () => input.select());
    const dialog = open = popup({title:name + ' 로그인 코드', onClose() { dialog.element.remove(); open = null; }});
    dialog.body.append(input);
    dialog.foot.append(button('복사', {primary:true, onClick:async () => {
      try { await navigator.clipboard.writeText(code); notice.ok('코드를 복사했어요.'); }
      catch { input.focus(); notice.bad('복사하지 못했어요. 코드를 골라 직접 복사해 주세요.'); }
    }}));
    dialog.open(input);
  }
  function row({key, name}) {
    const line = el('li'), make = button('코드 만들기', {onClick:async () => {
      make.disabled = true;
      const {data, error} = await client.rpc('issue_login_code', {p_writer:key});
      make.disabled = false;
      if (disposed) return;
      if (error) notice.bad('코드를 만들지 못했어요. 다시 눌러 주세요.');
      else showCode(name, data);
    }});
    make.setAttribute('aria-label', name + ' 코드 만들기');
    line.append(el('span', name), make);
    return line;
  }
  notice.busy('불러오는 중…');
  client.from('blog_writers').select('key,name').not('login_id', 'is', null).neq('login_id', owner).order('name').then(({data, error}) => {
    if (disposed) return;
    notice.clear();
    if (error) notice.bad('에이전트를 불러오지 못했어요. 메뉴를 다시 눌러 주세요.');
    else if (data.length) list.replaceChildren(...data.map(row));
    else list.replaceWith(empty('아직 에이전트가 없어요.'));
  });
  return {element:root, dispose() { disposed = true; open?.close(); }};
}
