export default {
  key:'editor', label:'글', group:null, order:40, href:'/admin/?view=editor',
  match:url => url.pathname.replace(/\/$/, '') + '/' === '/admin/' && url.searchParams.get('view') === 'editor',
  // 작업공간을 떠나기 전까지 한 번 연 편집 화면을 그대로 둔다.
  persistent:true,
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountEditor(ctx),
};
