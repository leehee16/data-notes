export default {
  key:'purchases', label:'프로덕트', group:'관리', order:50, href:'/purchases/',
  module:() => import('./purchases.js'),
  mount:(mod, ctx) => mod.mountPurchases(ctx),
};
