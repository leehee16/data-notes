// 대시보드: 다른 기능이 내놓는 카드(dashboardWidgets)를 모아 배치 화면에 올린다.
// 새 카드는 그 기능 폴더의 index.js에 widgets를 적으면 된다. 화면이 따로 없는 카드는 아래 dashboardWidgets에 둔다.
import { mountDashboardLayout } from './dashboard-layout.js';
import { createLocationCard } from './location-card.js';
import { createPhoneCard } from './phone-card.js';
import { createInbox } from './inbox-card.js';
import { createSearch } from './search-card.js';
import { createQuota } from './quota.js';
import { page } from '../../design/ui.js';
import { accessTo } from '../../auth-session.js';

function tile(section) {
  const wrap = document.createElement('div');
  wrap.className = 'workspace-tile';
  const heading = section.querySelector('h2');
  heading.classList.add('workspace-tile-label');
  wrap.append(section, heading);
  return wrap;
}

export function dashboardWidgets(ctx) {
  const quota = createQuota(ctx), location = createLocationCard(ctx);
  return {
    widgets:[
      {key:'quota', order:10, name:'Claude 사용량', element:quota.element, tile:true},
      {key:'location', order:40, name:'발자취', element:location.element, tile:true},
    ],
    dispose() { quota.dispose(); location.dispose(); },
  };
}

export async function mountDashboard(ctx) {
  const providers = [];
  const request = new AbortController();
  // 공통 화면 틀: 다른 화면과 같은 폭(메뉴 줄과 같은 폭)
  const element = page({className:'dashboard-view'});
  // 수신함 카드를 배치에서 숨겨도 메뉴의 점은 맞아야 해서, 카드가 아니라 화면이 떠 있는지를 본다
  const inbox = createInbox(ctx, {visible:() => element.isConnected}), search = createSearch(ctx);
  providers.push({widgets:[
    {key:'search', order:1, name:'통합 검색', element:search.element, tile:true, full:true},
    {key:'inbox', order:2, name:'수신함', element:inbox.element, tile:true},
  ]});
  // 트래커 권한은 대시보드 권한(ctx.access)과 따로다. '오늘 체크' 카드는 트래커 권한을 본다.
  const { data: authData } = await ctx.client.auth.getSession();
  const trackerAccess = accessTo(authData?.session?.user, 'tracker');
  // 아이폰 알림은 주인의 로그인에만 올린다
  const phone = authData?.session?.user?.id === ctx.owner ? createPhoneCard(ctx) : null;
  if (phone) providers.push({widgets:[{key:'iphone', order:50, name:'아이폰 알림', element:phone.element, tile:true}], dispose:phone.dispose});
  const dispose = () => {
    request.abort();
    search.dispose();
    inbox.dispose();
    for (const provider of providers) provider.dispose?.();
  };
  try {
    for (const feature of ctx.features) {
      if (!feature.widgets) continue;
      const mod = await feature.module();
      if (request.signal.aborted) break;
      providers.push(feature.widgets(mod, ctx));
    }
  } catch (error) { dispose(); throw error; }
  const widgets = providers.flatMap(provider => provider.widgets)
    .sort((a, b) => a.order - b.order)
    .map(widget => [widget.key, {name:widget.name, element:widget.tile ? tile(widget.element) : widget.element, wide:widget.wide, full:widget.full}]);
  // 카드는 크기가 정해져 있어 수신함을 기다리지 않고 바로 올린다
  void inbox.load();
  element.append(mountDashboardLayout({client:ctx.client, owner:ctx.owner, trackerUrl:ctx.hrefOf('tracker'), signal:request.signal, widgets, access:ctx.access, trackerAccess}));
  // 글을 읽고 돌아오면 그 글이 빠진다
  return {element, show:() => { void inbox.load(); void phone?.load(); search.reset(); }, dispose};
}
