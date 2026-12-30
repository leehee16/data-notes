export default {
  key:'home', label:'홈 관리', icon:'M3 10.5L12 3l9 7.5 M5 9.5V21h14V9.5 M9 21v-6h6v6', group:'관리', order:80, href:'/home-manage/',
  module:() => import('./home-manager.js'),
  mount:(mod, ctx) => mod.mountHomeManager(ctx.client),
};
