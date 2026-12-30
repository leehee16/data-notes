// 보관함 클라이언트 암호화: 외부 라이브러리 없이 Web Crypto API(globalThis.crypto.subtle)만 쓴다.
// 봉투 암호화: 랜덤 256비트 DEK로 overview/detail을 AES-256-GCM으로 암호화하고,
// DEK는 마스터 비밀번호에서 파생한 KEK(PBKDF2-SHA256)로 감싼(wrapped_dek_pw) 것만 DB에 둔다.
// 평문·마스터 비밀번호·DEK는 DB로 보내지 않는다.

export const KDF_DEFAULTS = Object.freeze({ alg: 'PBKDF2-SHA256', iterations: 600000 });
export const AES_GCM_IV_BYTES = 12;
export const DEK_BYTES = 32;
export const SALT_BYTES = 16;
const MIN_ITERATIONS = 100000;

function subtle() {
  const value = globalThis.crypto?.subtle;
  if (!value) throw new Error('이 환경에서는 Web Crypto를 쓸 수 없어요.');
  return value;
}

export function randomBytes(length) {
  if (!Number.isInteger(length) || length <= 0) throw new Error('바이트 길이가 올바르지 않아요.');
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function generateSalt(length = SALT_BYTES) { return randomBytes(length); }
export function generateDek() { return randomBytes(DEK_BYTES); }

export function asBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (Array.isArray(value)) return Uint8Array.from(value);
  if (typeof value === 'string') return fromBytea(value);
  throw new Error('바이트 값이 아니에요.');
}

export function bytesToHex(bytes) {
  let out = '';
  for (const byte of asBytes(bytes)) out += byte.toString(16).padStart(2, '0');
  return out;
}

export function hexToBytes(hex) {
  if (typeof hex !== 'string') throw new Error('16진수 문자열이 아니에요.');
  const clean = hex.replace(/\s+/g, '');
  if (clean.length % 2 !== 0 || /[^0-9a-fA-F]/.test(clean)) throw new Error('16진수 문자열이 아니에요.');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToBase64(bytes) {
  const data = asBytes(bytes);
  if (typeof globalThis.Buffer !== 'undefined') return globalThis.Buffer.from(data).toString('base64');
  let binary = '';
  for (const byte of data) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64ToBytes(text) {
  if (typeof text !== 'string') throw new Error('문자열이 아니에요.');
  if (typeof globalThis.Buffer !== 'undefined') return new Uint8Array(globalThis.Buffer.from(text, 'base64'));
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

// Supabase PostgREST는 bytea를 '\x...' 16진수 문자열로 주고받는다.
export function toBytea(bytes) {
  return '\\x' + bytesToHex(bytes);
}

export function fromBytea(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (Array.isArray(value)) return Uint8Array.from(value);
  if (typeof value !== 'string') throw new Error('bytea 값을 읽을 수 없어요.');
  if (value.startsWith('\\x') || value.startsWith('\\X')) return hexToBytes(value.slice(2));
  if (value.startsWith('0x') || value.startsWith('0X')) return hexToBytes(value.slice(2));
  return base64ToBytes(value);
}

export function kdfParamsWithDefaults(overrides = {}) {
  return { ...KDF_DEFAULTS, ...overrides };
}

function normalizeKdf(kdfParams = KDF_DEFAULTS) {
  const alg = kdfParams?.alg ?? KDF_DEFAULTS.alg;
  if (alg !== 'PBKDF2-SHA256') throw new Error('지원하지 않는 KDF 방식이에요: ' + alg);
  const iterations = Number(kdfParams?.iterations ?? KDF_DEFAULTS.iterations);
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS) throw new Error('PBKDF2 반복 횟수가 너무 적어요.');
  return { alg, iterations };
}

export async function deriveKekFromPassword(password, salt, kdfParams = KDF_DEFAULTS) {
  if (typeof password !== 'string' || password.length === 0) throw new Error('마스터 비밀번호를 입력해 주세요.');
  const { iterations } = normalizeKdf(kdfParams);
  const saltBytes = asBytes(salt);
  if (!saltBytes.length) throw new Error('salt가 비어 있어요.');
  const baseKey = await subtle().importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function isAesKey(value) {
  return Boolean(value && typeof value === 'object' && value.type === 'secret' && value.algorithm?.name === 'AES-GCM');
}

async function aesKey(value) {
  if (isAesKey(value)) return value;
  const bytes = asBytes(value);
  if (bytes.length !== DEK_BYTES) throw new Error('DEK는 32바이트여야 해요.');
  return subtle().importKey('raw', bytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function wrapDek(dek, kek) {
  const bytes = asBytes(dek);
  if (bytes.length !== DEK_BYTES) throw new Error('DEK는 32바이트여야 해요.');
  const key = await aesKey(kek);
  const iv = randomBytes(AES_GCM_IV_BYTES);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return { ct, iv };
}

export async function unwrapDek(wrappedCt, iv, kek) {
  const key = await aesKey(kek);
  const ivBytes = asBytes(iv);
  const plain = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: ivBytes }, key, asBytes(wrappedCt)));
  if (plain.length !== DEK_BYTES) throw new Error('DEK 길이가 올바르지 않아요.');
  return plain;
}

export async function encryptJson(value, dek) {
  const key = await aesKey(dek);
  const iv = randomBytes(AES_GCM_IV_BYTES);
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { ct, iv };
}

export async function decryptJson(ct, iv, dek) {
  const key = await aesKey(dek);
  const plain = await subtle().decrypt({ name: 'AES-GCM', iv: asBytes(iv) }, key, asBytes(ct));
  return JSON.parse(new TextDecoder().decode(plain));
}

// 최초 설정 한 번에: salt 생성 → 비밀번호로 KEK 파생 → DEK 생성 → DEK 감싸기.
export async function createVaultEnvelope(password, kdfParams = KDF_DEFAULTS) {
  const params = normalizeKdf(kdfParams);
  const salt = generateSalt();
  const kek = await deriveKekFromPassword(password, salt, params);
  const dek = generateDek();
  const wrapped = await wrapDek(dek, kek);
  return { salt, kdfParams: params, dek, wrapped };
}
