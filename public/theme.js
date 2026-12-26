// 밝은 화면·어두운 화면. 화면이 그려지기 전에 정해야 깜빡이지 않으므로 <head>에서 바로 읽는다(module·defer 아님).
// 처음은 어두운 화면이고, 헤더의 해·달 버튼으로 바꾸면 이 브라우저에 기억한다. 색은 app/design/tokens.css의 [data-theme="light"].
(() => {
  const root = document.documentElement, key = 'theme';
  const show = theme => {
    if ((root.dataset.theme === 'light') === (theme === 'light')) return;
    if (theme === 'light') root.dataset.theme = 'light';
    else delete root.dataset.theme;
    dispatchEvent(new Event('themechange'));
  };
  const saved = () => { try { return localStorage.getItem(key); } catch { return null; } };
  show(saved());
  // 뒤로 가기로 되살아난 화면과 다른 탭도 고른 대로 맞춘다.
  addEventListener('pageshow', event => { if (event.persisted) show(saved()); });
  addEventListener('storage', event => { if (event.key === key) show(event.newValue); });
  addEventListener('click', event => {
    if (!event.target.closest?.('[data-theme-switch]')) return;
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem(key, next); } catch {}
    show(next);
  });
})();
