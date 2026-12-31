// 보관함 #448: 패스키(WebAuthn PRF)로 DEK 사본을 감싸고 푼다. 패스키는 흉내 낸다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { generateDek, toBytea } from '../admin/shared/vault/crypto.js';
import {
  createPasskeyEnvelope, fromBase64Url, hasPasskeyUnlock, PrfUnsupportedError, toBase64Url, unlockWithPasskey,
} from '../admin/shared/vault/passkey.js';
import { savePasskeyEnvelope } from '../admin/shared/vault/vault-api.js';

// 같은 패스키와 같은 salt면 같은 32바이트를 돌려주는 흉내.
function fakeCredentials(secret, { prf = true, rawId = new Uint8Array([1, 2, 250, 251]) } = {}) {
  const calls = [];
  return {
    calls,
    async get({ publicKey }) {
      calls.push(publicKey);
      const first = new Uint8Array(createHmac('sha256', secret).update(publicKey.extensions.prf.eval.first).digest());
      return { rawId: rawId.buffer, getClientExtensionResults: () => prf ? { prf: { results: { first: first.buffer } } } : {} };
    },
  };
}

const metaFrom = ({ salt, credentialId, wrapped }) => ({
  prf_salt: toBytea(salt), prf_credential_id: credentialId,
  wrapped_dek_prf: toBytea(wrapped.ct), wrapped_dek_prf_iv: toBytea(wrapped.iv),
});

test('연결한 패스키로 같은 DEK를 푼다. 연결할 때는 고르게 두고, 풀 때는 그 패스키만 부른다', async () => {
  const dek = generateDek();
  const credentials = fakeCredentials('passkey-a');
  const envelope = await createPasskeyEnvelope(dek, { credentials });
  const meta = metaFrom(envelope);
  assert.equal(hasPasskeyUnlock(meta), true);
  assert.deepEqual(await unlockWithPasskey(meta, { credentials }), dek);
  const [create, unlock] = credentials.calls;
  assert.deepEqual(create.allowCredentials, []);
  assert.deepEqual(new Uint8Array(unlock.allowCredentials[0].id), new Uint8Array([1, 2, 250, 251]));
  assert.equal(unlock.userVerification, 'required');
});

test('다른 패스키로는 풀리지 않고, PRF가 없는 패스키는 따로 알린다', async () => {
  const meta = metaFrom(await createPasskeyEnvelope(generateDek(), { credentials: fakeCredentials('passkey-a') }));
  await assert.rejects(unlockWithPasskey(meta, { credentials: fakeCredentials('passkey-b') }));
  await assert.rejects(unlockWithPasskey(meta, { credentials: fakeCredentials('passkey-a', { prf: false }) }), PrfUnsupportedError);
});

test('연결 전 meta는 패스키를 쓰지 않는다', () => {
  assert.equal(hasPasskeyUnlock(null), false);
  assert.equal(hasPasskeyUnlock({ wrapped_dek_prf: null, prf_salt: null }), false);
  const bytes = new Uint8Array([251, 255, 0, 1, 2]);
  assert.deepEqual(fromBase64Url(toBase64Url(bytes)), bytes);
});

test('저장은 패스키 칸만 고치고 비밀번호 쪽 칸은 건드리지 않는다', async () => {
  let sent, filter;
  const chain = {
    update(row) { sent = row; return chain; },
    eq(column, value) { filter = [column, value]; return chain; },
    select() { return chain; },
    async single() { return { data: {}, error: null }; },
  };
  const client = { schema: () => ({ from: () => chain }) };
  await savePasskeyEnvelope(client, 'owner-1', { salt: new Uint8Array(32), credentialId: 'abc', wrapped: { ct: new Uint8Array(48), iv: new Uint8Array(12) } });
  assert.deepEqual(Object.keys(sent).sort(), ['prf_credential_id', 'prf_salt', 'updated_at', 'wrapped_dek_prf', 'wrapped_dek_prf_iv']);
  assert.deepEqual(filter, ['owner_id', 'owner-1']);
});
