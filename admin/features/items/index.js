export default {
  key:'items', label:'물건', group:null, order:50, href:'/items/',
  module:() => import('./items.js'),
  mount:(mod, ctx) => mod.mountItems(ctx.client, ctx.owner),
};
