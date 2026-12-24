export default {
  key:'fill', label:'데이터 채우기', group:'관리', order:61, href:'/fill/',
  module:() => import('./fill.js'),
  mount:(mod, ctx) => mod.mountFill(ctx),
};
