import './theme.css';
import CountVisit from './CountVisit';
export const metadata = {title:'홈',icons:{icon:{url:'/favicon.svg',type:'image/svg+xml',sizes:'any'}},description:'데이터 품질·SQL·실험을 다루는 작업 노트'};
export default function Layout({children}) {
  return <html lang="ko" suppressHydrationWarning><head><script src="/theme.js" /></head><body>{children}<CountVisit/><script type="module" src="/brand-gaze.js" /><script type="module" src="/auth-nav.js" /><script type="module" src="/greeting-menu.js" /><script type="module" src="/site-menu.js" /></body></html>;
}
