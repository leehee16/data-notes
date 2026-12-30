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
  const inbox = createInbox(ctx), search = createSearch(ctx);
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
    .map(widget => [widget.key, {name:widget.name, element:widget.tile ? tile(widget.element) : widget.element, wide:widget.wide}]);
  // 공통 화면 틀: 다른 화면과 같은 폭(메뉴 줄과 같은 폭)
  const element = page({className:'dashboard-view'});
  // 맨 위 카드가 나중에 끼어들며 다른 카드를 밀지 않게 먼저 읽는다. 늦으면 기다리지 않는다.
  await Promise.race([inbox.load(), new Promise(resolve => setTimeout(resolve, 1000))]);
  element.append(search.element, inbox.element, mountDashboardLayout({client:ctx.client, owner:ctx.owner, trackerUrl:ctx.hrefOf('tracker'), signal:request.signal, widgets, access:ctx.access, trackerAccess}));
  // 글을 읽고 돌아오면 그 글이 빠진다
  return {element, show:() => { void inbox.load(); void phone?.load(); search.reset(); }, dispose};
}
