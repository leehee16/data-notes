// 대시보드: 다른 기능이 내놓는 카드(dashboardWidgets)를 모아 배치 화면에 올린다.
// 새 카드는 그 기능 폴더의 index.js에 widgets를 적으면 된다. 화면이 따로 없는 카드는 아래 dashboardWidgets에 둔다.
import { mountDashboardLayout } from './dashboard-layout.js';
import { createLocationCard } from './location-card.js';
import { createQuota } from './quota.js';
import { watchFades } from './fade.js';
import { icon, page } from '../../design/ui.js';
import { accessTo } from '../../auth-session.js';

// 팝업이 있는 카드의 '전체 보기': 오른쪽 아래 모서리를 따라 휜 선. 카드 안이 아니라 틀에 두어 스크롤해도 제자리에 있다.
function cornerMore(href, name) {
  const link = document.createElement('a');
  link.className = 'workspace-tile-corner';
  link.href = href;
  link.title = '전체 보기';
  link.setAttribute('aria-label', name + ' 전체 보기');
  const curve = icon('M25 2V12A13 13 0 0 1 12 25H2');
  curve.setAttribute('viewBox', '0 0 32 32');
  link.append(curve);
  return link;
}

function tile(section, {name, moreHref}) {
  const wrap = document.createElement('div');
  wrap.className = 'workspace-tile';
  const heading = section.querySelector('h2');
  heading.classList.add('workspace-tile-label');
  wrap.append(section, heading);
  if (moreHref) {
    wrap.classList.add('workspace-tile-more');
    wrap.append(cornerMore(moreHref, name));
  }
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
  // 트래커 권한은 대시보드 권한(ctx.access)과 따로다. '오늘 체크' 카드는 트래커 권한을 본다.
  const { data: authData } = await ctx.client.auth.getSession();
  const trackerAccess = accessTo(authData?.session?.user, 'tracker');
  const stopFades = watchFades(element);
  const dispose = () => {
    stopFades();
    request.abort();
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
    .map(widget => [widget.key, {name:widget.name, element:widget.tile ? tile(widget.element, widget) : widget.element, wide:widget.wide}]);
  element.append(mountDashboardLayout({client:ctx.client, owner:ctx.owner, trackerUrl:ctx.hrefOf('tracker'), signal:request.signal, widgets, access:ctx.access, trackerAccess}));
  // 글을 읽고 돌아오면 그 글이 빠진다
  return {element, show:() => { for (const provider of providers) provider.show?.(); }, dispose};
}
