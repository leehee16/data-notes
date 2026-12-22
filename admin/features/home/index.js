export default {
  key:'home', label:'홈 관리', group:'글', order:80, href:'/home-manage/',
  module:() => import('./home-manager.js'),
  mount:(mod, ctx) => mod.mountHomeManager(ctx.client),
};
