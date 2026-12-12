import { createClient } from './vendor/editor-deps.js';

export async function startRecovery(params) {
  const form = document.getElementById('recovery');
  const status = document.getElementById('status');
  const password = document.getElementById('new-password');
  const confirm = document.getElementById('confirm-password');
  const finish = message => {
    form.hidden = true;
    form.reset();
    form.onsubmit = null;
    status.textContent = message;
    document.getElementById('back').hidden = false;
  };
  const invalid = '복구 링크가 유효하지 않거나 만료되었습니다. 새 복구 링크를 요청해 주세요.';
  const single = key => params.getAll(key).length === 1 && params.get(key);
  if (single('type') !== 'recovery' || single('token_type') !== 'bearer' ||
      !single('access_token') || !single('refresh_token') ||
      ['error', 'error_code', 'error_description'].some(key => params.has(key))) {
    finish(invalid);
    return;
  }

  const { url, key } = document.body.dataset;
  const { auth } = createClient(url, key, { auth: {
    storageKey: 'data-notes-recovery', persistSession: false,
    detectSessionInUrl: false, autoRefreshToken: false
  } });
  const access = params.get('access_token');
  const refresh = params.get('refresh_token');
  params.delete('access_token');
  params.delete('refresh_token');
  try {
    const { data, error } = await auth.getUser(access);
    if (error || data.user?.app_metadata?.blog_admin !== true) throw new Error();
    const exchange = await auth.setSession({ access_token: access, refresh_token: refresh });
    if (exchange.error || exchange.data.session?.user.id !== data.user.id ||
        exchange.data.session.access_token !== access) throw new Error();
  } catch {
    finish(invalid);
    return;
  }
  form.hidden = false;
  password.focus();
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    if (password.value !== confirm.value) {
      status.textContent = '두 비밀번호가 다릅니다.';
      confirm.focus();
      return;
    }
    button.disabled = true;
    try {
      const check = await auth.getUser(access);
      if (check.error || check.data.user?.app_metadata?.blog_admin !== true) {
        finish(invalid);
        return;
      }
      const result = await auth.updateUser({ password: password.value });
      if (result.error) {
        if ([401, 403].includes(result.error.status)) finish(invalid);
        else status.textContent = '비밀번호를 변경하지 못했습니다. 비밀번호 조건과 연결 상태를 확인해 주세요.';
        return;
      }
      finish('비밀번호를 변경했습니다. 새 비밀번호로 로그인해 주세요.');
      const logout = await auth.signOut({ scope: 'local' });
      if (logout.error) status.textContent = '비밀번호를 변경했습니다. 서버 로그아웃을 확인하지 못했습니다. 창을 닫고 새 비밀번호로 로그인해 주세요.';
    } catch {
      if (form.hidden) status.textContent = '비밀번호를 변경했습니다. 창을 닫고 새 비밀번호로 로그인해 주세요.';
      else status.textContent = '연결을 확인한 뒤 다시 시도해 주세요.';
    } finally {
      button.disabled = false;
    }
  };
}
