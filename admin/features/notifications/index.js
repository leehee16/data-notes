export default {
  key:'notifications', label:'알림센터', group:null, order:2.5, href:'/notifications/', accessArea:'dashboard',
  icon:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9z M10 20h4',
  module:() => import('./view.js'),
  mount:(mod,ctx) => mod.mountNotifications(ctx),
};
