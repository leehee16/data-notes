// 계정이 바뀌거나 메뉴를 벗어나면 dispose. 재연결·변경 신호가 오면 refresh.
export function mountPendingComments(client, container) {
  let generation = 0, disposed = false;
  const list = document.createElement('ul');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const more = document.createElement('button');
  more.type = 'button';
  container.replaceChildren(list, status, more);

  async function load(cursor) {
    if (disposed) return;
    const token = ++generation;
    if (!cursor) list.replaceChildren();
    more.hidden = true;
    status.textContent = '불러오는 중…';
    try {
      const {data, error} = await client.schema('blog').rpc('list_pending_comments', {
        p_limit:31, p_before:cursor?.created_at ?? null, p_id:cursor?.id ?? null
      });
      if (token !== generation) return;
      if (error) throw error;
      for (const row of data.slice(0, 30)) {
        const item = document.createElement('li'), link = document.createElement('a');
        link.href = '/editor/?' + new URLSearchParams({read:row.draft_id, comment:row.id});
        link.textContent = [row.title || '제목 없는 글', row.writer, row.content.slice(0, 120)].join(' · ');
        link.style.overflowWrap = 'anywhere';
        item.append(link);
        list.append(item);
      }
      status.textContent = list.childElementCount ? '' : '미해결 코멘트가 없어요.';
      more.hidden = data.length <= 30;
      more.textContent = '더 보기';
      more.onclick = () => load(data[29]);
    } catch {
      if (token !== generation) return;
      list.replaceChildren();
      status.textContent = '코멘트를 불러오지 못했어요.';
      more.hidden = false;
      more.textContent = '다시 시도';
      more.onclick = () => load();
    }
  }
  const refresh = () => load();
  return {refresh, dispose() { disposed = true; generation++; container.replaceChildren(); }};
}
