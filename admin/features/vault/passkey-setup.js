// 열린 화면의 '패스키로 잠금 해제 설정' 버튼. 아직 연결하지 않았을 때만 보인다.
import { button } from '../../design/ui.js';
import { getDek } from '../../shared/vault/session.js';
import {
  announcePasskeyConnected, createPasskeyEnvelope, hasPasskeyUnlock, passkeySupported,
} from '../../shared/vault/passkey.js';
import { savePasskeyEnvelope } from '../../shared/vault/vault-api.js';

export function createPasskeySetup({ client, owner, getMeta, notice }) {
  let busy = false;
  const element = button('패스키로 잠금 해제 설정', { small: true, className: 'vault-passkey-setup', onClick: () => void connect() });

  function sync() {
    element.hidden = !passkeySupported() || hasPasskeyUnlock(getMeta());
  }

  async function connect() {
    const dek = getDek();
    if (busy || !dek) return;
    busy = true;
    element.disabled = true;
    try {
      const envelope = await createPasskeyEnvelope(dek);
      const { data, error } = await savePasskeyEnvelope(client, owner, envelope);
      if (error || !data) throw error ?? new Error('save');
      announcePasskeyConnected(data);
      sync();
      notice.ok('다음부터 패스키로 열 수 있어요.');
    } catch (error) {
      if (error?.name === 'NotAllowedError' || error?.name === 'AbortError') notice.bad('패스키를 확인하지 못했어요.');
      else if (error?.name === 'PrfUnsupportedError') notice.bad('이 패스키로는 열 수 없어요. 마스터 비밀번호를 써 주세요.');
      else notice.bad('설정하지 못했어요. 다시 눌러 주세요.');
    } finally {
      dek.fill(0);
      busy = false;
      element.disabled = false;
    }
  }

  sync();
  return { element, sync };
}
