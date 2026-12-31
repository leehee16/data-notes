// 알림센터 신호가 알려 주는 '무엇이 바뀌었나'. DOM 없이 Node에서 시험한다.
// DB 신호(inbox:<계정>의 'changed')
//   {kind:'notification', ids:[번호]}  계정 알림이 생겼거나 읽혔다. 여러 건이 너무 많으면 ids가 없다.
//   {kind:'comment', ids:[번호]}       알림 없이 코멘트의 해결 상태만 바뀌었다.
// 모은 모양 {notification: false | '번호'(그 한 건) | true(알림 목록), comment, moves: Map(rowKey → {at, saved})}
// null은 '무엇인지 모름'이라 전부 다시 읽는다(옛 빈 신호, 접속, 화면 복귀).
export const emptyChange = () => ({notification:false, comment:false, moves:new Map()});

export function fromSignal(payload) {
  if (payload?.kind === 'comment') return {...emptyChange(), comment:true};
  if (payload?.kind !== 'notification') return null;
  const ids = Array.isArray(payload.ids) ? payload.ids : [];
  return {...emptyChange(), notification:ids.length === 1 && /^\d+$/.test(ids[0]) ? ids[0] : true};
}

// 잠깐 사이에 온 것들을 하나로. 서로 다른 알림이 둘 이상이면 알림 목록을 읽는다.
export function mergeChange(a, b) {
  if (a === null || b === null) return null;
  const notification = !a.notification ? b.notification
    : !b.notification || a.notification === b.notification ? a.notification : true;
  return {notification, comment:a.comment || b.comment, moves:new Map([...a.moves, ...b.moves])};
}

// 메뉴의 미읽음 점이 다시 세어야 하는 변화인가. 코멘트 해결만으로는 안 읽음 수가 그대로다.
export const changesUnread = change => !change || Boolean(change.notification) || change.moves.size > 0;

// 다시 읽은 알림 한 건을 펼친 목록에 넣는다. row가 null이면 이제 안 보이는 알림이라 뺀다.
// more: 아직 안 펼친 더 오래된 알림이 있다. 그 범위의 것은 '더 보기'에서 나온다.
export function mergeNotification(rows, id, row, more = false) {
  const rest = rows.filter(item => String(item.id) !== id);
  if (!row) return rest;
  const had = rest.length < rows.length;
  if (!had && more && rows.length && BigInt(row.id) < BigInt(rows.at(-1).id)) return rows;
  return [...rest, row].sort((a, b) => Number(BigInt(b.id) - BigInt(a.id)));
}
