// 로그인에 쓰는 패스키(WebAuthn PRF)로 보관함 열쇠(DEK)를 푼다. 새 패스키는 만들지 않는다.
// 패스키가 salt에 대해 돌려주는 32바이트를 HKDF에 넣어 KEK를 만들고, DEK 사본을 감싸 vault_meta의 *_prf 칸에 둔다.
// 마스터 비밀번호로 감싼 원래 사본은 그대로라서 패스키가 안 되는 기기에서는 비밀번호로 연다.
import { bytesToBase64, base64ToBytes, fromBytea, randomBytes, unwrapDek, wrapDek } from './crypto.js';

const INFO = new TextEncoder().encode('vault-dek-v1');
const PRF_SALT_BYTES = 32;

export class PrfUnsupportedError extends Error {
  constructor() { super('이 패스키는 열쇠 만들기를 지원하지 않아요.'); this.name = 'PrfUnsupportedError'; }
}

export function passkeySupported(env = globalThis) {
  return Boolean(env.PublicKeyCredential && env.navigator?.credentials?.get);
}

export function hasPasskeyUnlock(meta) {
  return Boolean(meta?.wrapped_dek_prf && meta.wrapped_dek_prf_iv && meta.prf_credential_id && meta.prf_salt);
}

export const toBase64Url = bytes => bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromBase64Url = text => base64ToBytes(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4));

// 확인은 서버가 아니라 이 브라우저가 한다. 열쇠가 되는 것은 PRF 값이라 challenge는 아무 난수면 된다.
async function evaluatePrf(salt, credentialId, credentials) {
  const assertion = await credentials.get({ publicKey: {
    challenge: randomBytes(32),
    userVerification: 'required',
    timeout: 60000,
    allowCredentials: credentialId ? [{ type: 'public-key', id: fromBase64Url(credentialId) }] : [],
    extensions: { prf: { eval: { first: salt } } },
  } });
  const first = assertion?.getClientExtensionResults?.()?.prf?.results?.first;
  if (!first) throw new PrfUnsupportedError();
  return { secret: new Uint8Array(first), credentialId: toBase64Url(new Uint8Array(assertion.rawId)) };
}

async function kekFrom(secret) {
  const { subtle } = globalThis.crypto;
  const base = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: INFO },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

// 처음 연결: 사용자가 고른 패스키로 DEK 사본을 감싼다. 저장은 부르는 쪽이 한다.
export async function createPasskeyEnvelope(dek, { credentials = globalThis.navigator.credentials } = {}) {
  const salt = randomBytes(PRF_SALT_BYTES);
  const { secret, credentialId } = await evaluatePrf(salt, null, credentials);
  const wrapped = await wrapDek(dek, await kekFrom(secret));
  secret.fill(0);
  return { salt, credentialId, wrapped };
}

export async function unlockWithPasskey(meta, { credentials = globalThis.navigator.credentials } = {}) {
  const { secret } = await evaluatePrf(fromBytea(meta.prf_salt), meta.prf_credential_id, credentials);
  const kek = await kekFrom(secret);
  secret.fill(0);
  return unwrapDek(fromBytea(meta.wrapped_dek_prf), fromBytea(meta.wrapped_dek_prf_iv), kek);
}

// 카드와 팝업이 meta를 따로 들고 있어서, 한쪽에서 연결하면 다른 쪽에도 알린다.
const listeners = new Set();
export function onPasskeyConnected(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function announcePasskeyConnected(meta) {
  for (const listener of [...listeners]) {
    try { listener(meta); } catch {}
  }
}
