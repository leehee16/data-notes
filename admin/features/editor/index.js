export default {
  key:'editor', label:'글', icon:'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z', group:null, order:40, href:'/admin/?view=editor',
  match:url => url.pathname.replace(/\/$/, '') + '/' === '/admin/' && url.searchParams.get('view') === 'editor',
  // 작업공간을 떠나기 전까지 한 번 연 편집 화면을 그대로 둔다.
  persistent:true,
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountEditor(ctx),
};
