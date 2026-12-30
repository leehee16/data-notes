// 보관함 v1: 제로 지식 암호화(봉투 암호화)·bytea 변환·15분 세션·클립보드 자동 지우기·owner 전용 숨김.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { featureFolders } from '../scripts/workspace-features.mjs';
import { accessTo, canSeeFeature, isOwner } from '../admin/auth-session.js';
import {
  AES_GCM_IV_BYTES, DEK_BYTES, KDF_DEFAULTS,
  base64ToBytes, bytesToBase64, bytesToHex, createVaultEnvelope, decryptJson, deriveKekFromPassword,
  encryptJson, fromBytea, generateDek, generateSalt, hexToBytes, toBytea, unwrapDek, wrapDek,
} from '../admin/shared/vault/crypto.js';
import {
  CLIPBOARD_CLEAR_MS, TTL_MS, copySecret, getDek, isUnlocked, lock, remainingMs, subscribe, unlock,
} from '../admin/shared/vault/session.js';
import { entryPayload, entryUpdatePayload } from '../admin/shared/vault/vault-api.js';

// 테스트를 빠르게 하려고 반복 횟수만 낮춘다(하한 100000회).
const FAST_KDF = { alg: 'PBKDF2-SHA256', iterations: 100000 };

test('DEK·salt는 32바이트·16바이트 랜덤이고 매번 다르다', () => {
  assert.equal(DEK_BYTES, 32);
  const a = generateDek(), b = generateDek();
  assert.ok(a instanceof Uint8Array);
  assert.equal(a.length, 32);
  assert.notDeepEqual(a, b);
  const salt = generateSalt();
  assert.equal(salt.length, 16);
  assert.notDeepEqual(salt, generateSalt());
});

test('기본 KDF는 PBKDF2-SHA256 600000회다', async () => {
  assert.deepEqual(KDF_DEFAULTS, { alg: 'PBKDF2-SHA256', iterations: 600000 });
  await assert.rejects(() => deriveKekFromPassword('pw', generateSalt(), { alg: 'scrypt', iterations: 600000 }), /지원하지 않는 KDF/);
  const key = await deriveKekFromPassword('pw', generateSalt());
  assert.equal(key.algorithm.name, 'AES-GCM');
  assert.equal(key.algorithm.length, 256);
});

test('DEK 생성 → KEK 파생 → wrap/unwrap 왕복이 원래 DEK와 같다', async () => {
  const salt = generateSalt();
  const kek = await deriveKekFromPassword('correct horse battery staple', salt, FAST_KDF);
  const dek = generateDek();
  const { ct, iv } = await wrapDek(dek, kek);
  assert.equal(iv.length, AES_GCM_IV_BYTES);
  assert.notDeepEqual(ct, dek);
  const opened = await unwrapDek(ct, iv, kek);
  assert.deepEqual(opened, dek);
});

test('잘못된 마스터 비밀번호로는 unwrap이 실패한다', async () => {
  const salt = generateSalt();
  const right = await deriveKekFromPassword('right password', salt, FAST_KDF);
  const wrong = await deriveKekFromPassword('wrong password', salt, FAST_KDF);
  const dek = generateDek();
  const { ct, iv } = await wrapDek(dek, right);
  await assert.rejects(() => unwrapDek(ct, iv, wrong));
  await assert.rejects(() => unwrapDek(ct, new Uint8Array(12), right));
});

test('createVaultEnvelope 한 번에 salt·DEK·감싼 DEK를 만들고 비밀번호로 다시 연다', async () => {
  const env = await createVaultEnvelope('master password', FAST_KDF);
  assert.equal(env.salt.length, 16);
  assert.equal(env.dek.length, 32);
  assert.deepEqual(env.kdfParams, FAST_KDF);
  const kek = await deriveKekFromPassword('master password', env.salt, env.kdfParams);
  assert.deepEqual(await unwrapDek(env.wrapped.ct, env.wrapped.iv, kek), env.dek);
});

test('overview/detail JSON 암·복호화 왕복, 매번 다른 IV와 암호문', async () => {
  const dek = generateDek();
  const overview = { title: '네이버', site: 'naver.com', username: 'user@example.com' };
  const detail = { secret: 'p@ssw0rd!', url: 'https://naver.com', note: '메모' };
  const a = await encryptJson(overview, dek);
  const b = await encryptJson(overview, dek);
  assert.equal(a.iv.length, 12);
  assert.equal(b.iv.length, 12);
  assert.notDeepEqual(a.iv, b.iv);
  assert.notDeepEqual(a.ct, b.ct);
  assert.deepEqual(await decryptJson(a.ct, a.iv, dek), overview);
  const d = await encryptJson(detail, dek);
  assert.deepEqual(await decryptJson(d.ct, d.iv, dek), detail);
  // 다른 DEK로는 열리지 않는다.
  await assert.rejects(() => decryptJson(a.ct, a.iv, generateDek()));
  // 암호문에 평문이 그대로 남지 않는다.
  assert.equal(new TextDecoder().decode(a.ct).includes('naver'), false);
});

test('bytea hex(\\x…)·base64 변환 왕복과 PostgREST hex 입력 호환', () => {
  const bytes = new Uint8Array([0, 1, 2, 15, 16, 127, 128, 254, 255]);
  const hex = bytesToHex(bytes);
  assert.equal(hex, '0001020f107f80feff');
  assert.deepEqual(hexToBytes(hex), bytes);
  const bytea = toBytea(bytes);
  assert.equal(bytea, '\\x0001020f107f80feff');
  assert.deepEqual(fromBytea(bytea), bytes);
  assert.deepEqual(fromBytea('0x' + hex), bytes);
  const b64 = bytesToBase64(bytes);
  assert.deepEqual(base64ToBytes(b64), bytes);
  assert.deepEqual(fromBytea(b64), bytes);
  assert.deepEqual(fromBytea(bytes), bytes);
  assert.equal(fromBytea(null), null);
  // DB에서 읽은 \x 문자열을 그대로 암호화 함수에 넘겨도 된다.
  const salt = generateSalt();
  assert.equal(fromBytea(toBytea(salt)).length, salt.length);
});

test('15분 세션: 열기·복사본·수동 잠금·자동 만료·구독 알림', async () => {
  assert.equal(TTL_MS, 15 * 60 * 1000);
  lock();
  assert.equal(isUnlocked(), false);
  assert.equal(getDek(), null);
  const dek = generateDek();
  const events = [];
  const stop = subscribe(status => events.push(status.unlocked));
  unlock(dek, 60000);
  assert.equal(isUnlocked(), true);
  assert.ok(remainingMs() > 0 && remainingMs() <= 60000);
  const copy = getDek();
  assert.deepEqual(copy, dek);
  copy.fill(7);
  assert.deepEqual(getDek(), dek, 'getDek는 복사본을 돌려줘야 해요');
  assert.equal(lock(), true);
  assert.equal(isUnlocked(), false);
  assert.equal(getDek(), null);
  assert.deepEqual(events, [true, false]);
  // 자동 만료(짧은 TTL로 시험)
  unlock(dek, 25);
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(isUnlocked(), false);
  assert.equal(getDek(), null);
  assert.deepEqual(events, [true, false, true, false]);
  stop();
  unlock(dek, 60000);
  lock();
});

test('클립보드 복사는 30초 뒤 같은 값일 때만 지운다', async () => {
  assert.equal(CLIPBOARD_CLEAR_MS, 30000);
  let clipboard = { value: '', async writeText(text) { this.value = text; }, async readText() { return this.value; } };
  let pending = null;
  const schedule = (run, ms) => { pending = { run, ms }; };
  await copySecret('secret-1', { clipboard, clearAfterMs: 30000, schedule });
  assert.equal(clipboard.value, 'secret-1');
  assert.equal(pending.ms, 30000);
  await pending.run();
  assert.equal(clipboard.value, '');
  // 그사이 다른 값을 복사했으면 그대로 둔다
  await copySecret('secret-2', { clipboard, clearAfterMs: 30000, schedule });
  clipboard.value = '다른 값';
  await pending.run();
  assert.equal(clipboard.value, '다른 값');
  // 클립보드가 없으면 실패를 알린다
  await assert.rejects(() => copySecret('x', { clipboard: null, schedule }));
});

test('DB로 가는 항목 필드는 암호문과 IV뿐이고 평문 필드가 없다', async () => {
  const dek = generateDek();
  const overview = await encryptJson({ title: '제목', site: 'site', username: 'id' }, dek);
  const detail = await encryptJson({ secret: 'value', url: '', note: '' }, dek);
  const payload = entryPayload({ ownerId: 'me', kind: 'login', overview, detail });
  assert.deepEqual(Object.keys(payload).sort(), ['detail_ct', 'detail_iv', 'kind', 'overview_ct', 'overview_iv', 'owner_id'].sort());
  assert.match(payload.overview_ct, /^\\x[0-9a-f]+$/);
  assert.match(payload.detail_iv, /^\\x[0-9a-f]+$/);
  const update = entryUpdatePayload({ kind: 'token', overview, detail, updatedAt: '2026-12-30T14:00:00.000Z' });
  assert.equal(update.kind, 'token');
  assert.equal(update.updated_at, '2026-12-30T14:00:00.000Z');
  assert.equal('overview' in update, false);
  assert.equal('detail' in update, false);
  const source = await readFile(new URL('../admin/shared/vault/vault-api.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /overview\s*:\s*\{\s*title|detail\s*:\s*\{\s*secret/);
});

test('보관함은 사이드바 메시지 바로 아래, owner 계정에만 보인다', async () => {
  const features = await featureFolders();
  const top = features.filter(feature => feature.top && !feature.group).map(feature => feature.key);
  assert.equal(top[top.indexOf('messages') + 1], 'vault');
  const vault = features.find(feature => feature.key === 'vault');
  assert.equal(vault.ownerOnly, true);
  assert.equal(vault.popup, true);
  assert.equal(vault.accessArea, 'dashboard');

  const owner = { id: 'me', app_metadata: { blog_admin: true } };
  const agent = { id: 'ai', app_metadata: { reads_workspace: 'me', access: { dashboard: { owner: 'me', access: 'manage' } } } };
  const reader = { id: 'r', app_metadata: { reads_workspace: 'me', access: { dashboard: { owner: 'me', access: 'read' } } } };
  assert.equal(isOwner(owner), true);
  assert.equal(isOwner(agent), false);
  assert.equal(accessTo(agent, 'dashboard'), 'manage');
  assert.equal(canSeeFeature(owner, vault), true);
  assert.equal(canSeeFeature(agent, vault), false);
  assert.equal(canSeeFeature(reader, vault), false);
  // 다른 메뉴는 그대로 보인다.
  const messages = features.find(feature => feature.key === 'messages');
  assert.equal(canSeeFeature(agent, messages), true);

  // 대시보드 카드·팝업 화면도 owner가 아니면 렌더하지 않는다.
  const cardSource = await readFile(new URL('../admin/features/vault/card.js', import.meta.url), 'utf8');
  assert.match(cardSource, /export function vaultWidgets\(ctx\) \{\s*if \(!ctx\.isOwner\) return \{ widgets: \[\], dispose\(\) \{\} \};/);
  const viewSource = await readFile(new URL('../admin/features/vault/view.js', import.meta.url), 'utf8');
  assert.match(viewSource, /if \(!isOwner\) \{\s*element\.hidden = true;\s*return \{ element, dispose\(\) \{\} \};/);
  // 작업공간은 canSeeFeature로 거르고 ctx.isOwner를 넘긴다.
  const workspace = await readFile(new URL('../admin/workspace.js', import.meta.url), 'utf8');
  assert.match(workspace, /allFeatures\.filter\(feature => canSeeFeature\(auth\.user, feature\)\)/);
  assert.match(workspace, /isOwner:isOwner\(user\)/);
  assert.equal(typeof vault.mount, 'function');
  assert.equal(typeof vault.widgets, 'function');
});

test('마이그레이션: secret 스키마 두 표, owner 전용 RLS 네 동작, 노출 스키마와 대시보드 배치', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261230140000_secret_vault.sql', import.meta.url), 'utf8');
  assert.match(sql, /create schema if not exists secret;/);
  assert.match(sql, /create table secret\.vault_meta/);
  assert.match(sql, /create table secret\.vault_entry/);
  assert.match(sql, /kind text not null check \(kind in \('login','token','secret'\)\)/);
  assert.match(sql, /owner_id uuid not null references secret\.vault_meta\(owner_id\) on delete cascade/);
  assert.match(sql, /wrapped_dek_prf bytea/);
  assert.match(sql, /prf_credential_id text/);
  for (const table of ['secret\\.vault_meta', 'secret\\.vault_entry']) {
    assert.match(sql, new RegExp(`alter table ${table} enable row level security;`));
    for (const op of ['select', 'insert', 'update', 'delete']) {
      assert.match(sql, new RegExp(`create policy \\w+ on ${table} for ${op} to authenticated`));
    }
  }
  assert.ok((sql.match(/\(select auth\.uid\(\)\) = owner_id/g) ?? []).length >= 8);
  assert.match(sql, /revoke all on secret\.vault_meta, secret\.vault_entry from public, anon, authenticated;/);
  assert.match(sql, /grant select, insert, update, delete on secret\.vault_meta, secret\.vault_entry to authenticated;/);
  assert.match(sql, /purchase, life, work, secret'/);
  assert.match(sql, /\? 'vault'/);
});
