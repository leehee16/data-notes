'use client';
import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {authStorageKey} from '../admin/auth-session.js';

const visitorKey = 'data-notes-visitor';
let last = null, first = true; // last: 마지막으로 보낸 주소. first: 이 창에서 처음 연 페이지인지

function send(path) {
  if (path === last) return;
  last = path;
  const referrer = first ? document.referrer : '';
  first = false;
  try {
    // 작업공간에 로그인한 브라우저(호진 본인)는 세지 않는다.
    if ([localStorage, sessionStorage].some(store => store.getItem(authStorageKey))) return;
    let visitor = localStorage.getItem(visitorKey);
    if (!visitor) localStorage.setItem(visitorKey, visitor = crypto.randomUUID());
    navigator.sendBeacon('/visit/', JSON.stringify({visitor, path, referrer}));
  } catch {} // 저장을 막은 브라우저는 누구인지 알 수 없어 적지 않는다.
}

// 공개 페이지를 열 때마다 한 번 알린다. 화면에는 아무것도 그리지 않는다.
export default function CountVisit() {
  const path = usePathname();
  useEffect(() => {
    if (navigator.webdriver) return;
    // 뒤에서 미리 연 탭은 실제로 볼 때 센다.
    const count = () => { if (document.visibilityState === 'visible') { document.removeEventListener('visibilitychange', count); send(location.pathname); } };
    document.addEventListener('visibilitychange', count);
    count();
    return () => document.removeEventListener('visibilitychange', count);
  }, [path]);
  return null;
}
