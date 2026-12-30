export default {
  key:'purchases', label:'프로덕트', icon:'M5 8h14l-1.2 12a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8', group:'관리', order:50, href:'/purchases/',
  module:() => import('./purchases.js'),
  mount:(mod, ctx) => mod.mountPurchases(ctx),
};
