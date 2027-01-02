import { SpeedInsights } from '@vercel/speed-insights/next';
import './theme.css';
export const metadata = {title:'홈',icons:{icon:{url:'/favicon.svg',type:'image/svg+xml',sizes:'any'}},description:'데이터 품질·SQL·실험을 다루는 작업 노트'};
export default function Layout({children}) {
  return <html lang="ko" suppressHydrationWarning><head><script src="/theme.js" /><link rel="stylesheet" href="/admin-assets/vendor/pretendard-1.3.9/pretendard.css" /></head><body>{children}<script type="module" src="/visit-events.js" /><script type="module" src="/brand-gaze.js" /><script type="module" src="/auth-nav.js" /><script type="module" src="/greeting-menu.js" /><script type="module" src="/site-menu.js" /><script type="module" src="/admin-assets/design/fade.js" /><SpeedInsights /></body></html>;
}
