// 보관함 DB 계층. secret 스키마의 vault_meta·vault_entry에 암호문·IV만 주고받는다.
// 평문 항목·마스터 비밀번호·DEK는 이 계층으로 들어오지 않는다.
import { toBytea } from './crypto.js';

const table = (client, name) => client.schema('secret').from(name);
const META_COLUMNS = 'owner_id,salt,kdf_params,wrapped_dek_pw,wrapped_dek_pw_iv,wrapped_dek_prf,wrapped_dek_prf_iv,prf_credential_id,prf_salt,updated_at';
const ENTRY_COLUMNS = 'id,kind,overview_ct,overview_iv,detail_ct,detail_iv,updated_at';

export async function readVaultMeta(client) {
  const { data, error } = await table(client, 'vault_meta').select(META_COLUMNS).maybeSingle();
  return { data, error };
}

export async function createVaultMeta(client, { ownerId, salt, kdfParams, wrappedDekPw }) {
  const { data, error } = await table(client, 'vault_meta').insert({
    owner_id: ownerId,
    salt: toBytea(salt),
    kdf_params: kdfParams,
    wrapped_dek_pw: toBytea(wrappedDekPw.ct),
    wrapped_dek_pw_iv: toBytea(wrappedDekPw.iv),
  }).select(META_COLUMNS).single();
  return { data, error };
}

// 패스키용 DEK 사본. 비밀번호 쪽 칸은 건드리지 않는다.
export async function savePasskeyEnvelope(client, ownerId, { salt, credentialId, wrapped }) {
  const { data, error } = await table(client, 'vault_meta').update({
    wrapped_dek_prf: toBytea(wrapped.ct),
    wrapped_dek_prf_iv: toBytea(wrapped.iv),
    prf_credential_id: credentialId,
    prf_salt: toBytea(salt),
    updated_at: new Date().toISOString(),
  }).eq('owner_id', ownerId).select(META_COLUMNS).single();
  return { data, error };
}

export async function listVaultEntries(client) {
  const { data, error } = await table(client, 'vault_entry')
    .select(ENTRY_COLUMNS)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false });
  return { data, error };
}

// DB로 나가는 필드는 owner_id·kind·암호문·IV뿐이다.
export function entryPayload({ ownerId, kind, overview, detail }) {
  return {
    owner_id: ownerId,
    kind,
    overview_ct: toBytea(overview.ct),
    overview_iv: toBytea(overview.iv),
    detail_ct: toBytea(detail.ct),
    detail_iv: toBytea(detail.iv),
  };
}

export function entryUpdatePayload({ kind, overview, detail, updatedAt = new Date().toISOString() }) {
  return {
    kind,
    overview_ct: toBytea(overview.ct),
    overview_iv: toBytea(overview.iv),
    detail_ct: toBytea(detail.ct),
    detail_iv: toBytea(detail.iv),
    updated_at: updatedAt,
  };
}

export async function createVaultEntry(client, fields) {
  const { data, error } = await table(client, 'vault_entry')
    .insert(entryPayload(fields))
    .select('id,kind,updated_at')
    .single();
  return { data, error };
}

export async function updateVaultEntry(client, id, fields) {
  const { data, error } = await table(client, 'vault_entry')
    .update(entryUpdatePayload(fields))
    .eq('id', id)
    .select('id,kind,updated_at')
    .single();
  return { data, error };
}

export async function deleteVaultEntry(client, id) {
  const { error } = await table(client, 'vault_entry').delete().eq('id', id);
  return { error };
}
