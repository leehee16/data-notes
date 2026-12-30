// '아이폰 알림' 카드의 계산. 화면 없이 Node에서 시험한다.
// 창구가 준 알림에서 누른 것을 빼고 새로 온 것부터 늘어놓는다. views: blog.inbox_views의 줄, pressed: 이 탭에서 누른 번호
export function unpressed(notifications, views, pressed) {
  const seen = new Set(views.map(view => view.item_id));
  return notifications.filter(one => !seen.has(one.id) && !pressed.has(one.id))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
