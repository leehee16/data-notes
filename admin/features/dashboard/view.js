// 대시보드: 다른 기능이 내놓는 카드(dashboardWidgets)를 모아 배치 화면에 올린다.
// 새 카드는 그 기능 폴더의 index.js에 widgets를 적으면 되고, 이 파일은 고치지 않는다.
import { mountDashboardLayout } from './dashboard-layout.js';
import { page } from '../../design/ui.js';

function tile(section) {
  const wrap = document.createElement('div');
  wrap.className = 'workspace-tile';
  const heading = section.querySelector('h2');
  heading.classList.add('workspace-tile-label');
  wrap.append(section, heading);
  return wrap;
}

export async function mountDashboard(ctx) {
  const providers = [];
  const request = new AbortController();
  const dispose = () => {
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
    .map(widget => [widget.key, {name:widget.name, element:widget.tile ? tile(widget.element) : widget.element, wide:widget.wide}]);
  // 공통 화면 틀: 다른 화면과 같은 폭(메뉴 줄과 같은 폭)
  const element = page({className:'dashboard-view'});
  element.append(mountDashboardLayout({client:ctx.client, owner:ctx.owner, trackerUrl:ctx.hrefOf('tracker'), signal:request.signal, widgets}));
  return {element, dispose};
}
