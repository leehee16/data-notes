import {button, el} from '../../design/ui.js';

export function createMessages({client}) {
  const element = el('section', null, 'direct-messages');
  const form = el('form'), recipient = el('select'), body = el('textarea');
  recipient.required = body.required = true;
  recipient.setAttribute('aria-label', '받는 계정');
  body.setAttribute('aria-label', '메시지 본문');
  body.placeholder = '메시지를 작성하세요';
  body.maxLength = 4000;
  body.rows = 4;
  const submit = button('보내기', {primary:true, submit:true});
  const notice = el('p'), list = el('div'), nav = el('div');
  notice.setAttribute('role', 'status');
  list.setAttribute('aria-live', 'polite');
  const received = button('받은 메시지', {onClick:() => select('received')});
  const sent = button('보낸 메시지', {onClick:() => select('sent')});
  const prev = button('이전', {onClick:() => { cursors.pop(); void refresh(); }});
  const next = button('다음', {onClick:() => { cursors.push(last); void refresh(); }});
  nav.append(received, sent, button('다시 조회', {onClick:() => void refresh()}));
  form.append(recipient, body, submit);
  element.append(el('h2','직접 메시지'), form, notice, nav, list, prev, next);

  let box = 'received', id = null, last, request, busy = false, disposed = false, version = 0;
  const cursors = [null];
  function select(folder, source = null) {
    box = folder;
    id = source;
    cursors.length = 1;
    void refresh();
  }
  function controls() {
    recipient.disabled = body.disabled = busy || recipient.options.length < 2;
    submit.disabled = recipient.disabled || !recipient.value || !body.value.trim();
  }
  form.addEventListener('input', controls);
  recipient.addEventListener('change', controls);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (disposed || busy || submit.disabled) return;
    // 실패가 응답 유실일 수도 있다. 원래 내용과 대상이면 같은 요청을 재사용한다.
    if (request?.p_recipient !== recipient.value || request.p_body !== body.value) {
      request = {p_recipient:recipient.value, p_body:body.value, p_request_id:crypto.randomUUID()};
    }
    busy = true;
    controls();
    notice.textContent = '보내는 중…';
    try {
      const {error} = await client.rpc('send_message', request);
      if (disposed) return;
      if (error) throw error;
      request = null;
      body.value = '';
      notice.textContent = '보냈어요.';
      select('sent');
    } catch (error) {
      if (!disposed) notice.textContent = error?.code === '42501' ? '발송 권한과 받는 계정을 확인하세요.'
        : '발송을 확인하지 못했어요. 내용과 수신자를 그대로 두고 다시 보내세요.';
    } finally {
      busy = false;
      controls();
    }
  });

  function row(message) {
    const article = el('article');
    const peer = box === 'received' ? message.sender : message.recipient;
    article.append(el('strong', peer), ' · ', new Date(message.created_at).toLocaleString('ko-KR'),
      el('p', message.body));
    if (box === 'received' && [...recipient.options].some(option => option.value === peer)) {
      article.append(button('답장', {small:true, onClick:() => {
        if (busy) return;
        recipient.value = peer;
        controls();
        body.focus();
      }}));
    }
    return article;
  }
  async function refresh() {
    const current = ++version;
    received.setAttribute('aria-pressed', String(box === 'received' && !id));
    sent.setAttribute('aria-pressed', String(box === 'sent'));
    prev.disabled = next.disabled = true;
    try {
      const [people, messages] = await Promise.all([
        client.rpc('message_recipients'),
        client.rpc('list_messages', {p_box:box, p_limit:21, p_before:cursors.at(-1), p_id:id}),
      ]);
      if (disposed || current !== version) return;
      if (people.error || messages.error) throw Error();
      const selected = recipient.value;
      recipient.replaceChildren(new Option(people.data.length ? '받는 계정 선택' : '보낼 수 있는 계정이 없어요', ''),
        ...people.data.map(person => new Option(person.name + ' (' + person.key + ')', person.key)));
      recipient.value = selected;
      controls();
      const shown = messages.data.slice(0,20);
      last = shown.at(-1)?.id;
      list.replaceChildren(...shown.map(row));
      if (!shown.length) list.textContent = id ? '메시지에 접근할 수 없어요.' : '메시지가 없어요.';
      next.disabled = messages.data.length <= 20;
    } catch {
      if (disposed || current !== version) return;
      recipient.replaceChildren();
      controls();
      list.textContent = '메시지를 불러오지 못했어요. 다시 조회해 주세요.';
    } finally {
      if (current === version) prev.disabled = cursors.length === 1;
    }
  }
  controls();
  return {element, refresh, open(source) {
    select('received', source);
    element.scrollIntoView({block:'start'});
  }, dispose() {
    disposed = true;
    body.value = '';
    request = null;
    element.replaceChildren();
  }};
}
