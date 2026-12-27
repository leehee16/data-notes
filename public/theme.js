// 밝은 화면·어두운 화면. 화면이 그려지기 전에 정해야 깜빡이지 않으므로 <head>에서 바로 읽는다(module·defer 아님).
// 처음은 기기의 설정을 따르고, 헤더의 해·달 버튼으로 바꾸면 이 브라우저에 기억한다. 색은 app/design/tokens.css의 [data-theme="light"].
(() => {
  const root = document.documentElement, key = 'theme', device = matchMedia('(prefers-color-scheme: light)');
  const show = theme => {
    if ((root.dataset.theme === 'light') === (theme === 'light')) return;
    if (theme === 'light') root.dataset.theme = 'light';
    else delete root.dataset.theme;
    dispatchEvent(new Event('themechange'));
  };
  const wanted = () => {
    let saved = null;
    try { saved = localStorage.getItem(key); } catch {}
    return saved ?? (device.matches ? 'light' : 'dark');
  };
  const follow = () => show(wanted());
  follow();
  // 기기 설정이 바뀌거나, 뒤로 가기로 되살아난 화면이거나, 다른 탭에서 바꿔도 맞춘다.
  device.addEventListener('change', follow);
  addEventListener('pageshow', event => { if (event.persisted) follow(); });
  addEventListener('storage', event => { if (event.key === key || event.key === null) follow(); });
  addEventListener('click', event => {
    if (!event.target.closest?.('[data-theme-switch]')) return;
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem(key, next); } catch {}
    show(next);
  });
})();
