export default {
  key:'items', label:'물건', group:'살림', order:50, href:'/items/',
  module:() => import('./items.js'),
  mount:(mod, ctx) => mod.mountItems(ctx.client),
};
