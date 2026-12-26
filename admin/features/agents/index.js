export default {
  key:'agents', label:'에이전트', group:'관리', order:75, href:'/agents/',
  module:() => import('./agents.js'),
  mount:(mod, ctx) => mod.mountAgents(ctx),
};
