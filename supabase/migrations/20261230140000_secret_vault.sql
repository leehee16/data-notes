-- 개인 비밀번호·토큰·비밀값 보관함(클라이언트 제로 지식 암호화).
--   secret.vault_meta: 계정(owner)마다 하나. DEK를 마스터 비밀번호로 감싼 암호문과 salt·KDF 설정만 둔다.
--   secret.vault_entry: 항목마다 overview/detail을 각각 AES-256-GCM으로 암호화한 암호문과 IV만 둔다.
-- 평문 비밀번호·토큰·마스터 비밀번호·DEK는 DB로 보내지 않는다.
set local lock_timeout = '5s';

create schema if not exists secret;
comment on schema secret is '개인 비밀번호·토큰·비밀값 보관함(종단간 암호화)';
revoke all on schema secret from public, anon, authenticated;
grant usage on schema secret to authenticated;

create table secret.vault_meta (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  salt bytea not null,
  kdf_params jsonb not null default '{"alg":"PBKDF2-SHA256","iterations":600000}'::jsonb,
  wrapped_dek_pw bytea not null,
  wrapped_dek_pw_iv bytea not null,
  wrapped_dek_prf bytea,
  wrapped_dek_prf_iv bytea,
  prf_credential_id text,
  prf_salt bytea,
  updated_at timestamptz not null default now()
);
comment on table secret.vault_meta is '계정 하나의 보관함 열쇠 봉투. 마스터 비밀번호로 감싼 DEK와 KDF 설정';
comment on column secret.vault_meta.owner_id is '보관함 주인(auth.users.id). RLS는 이 값과 auth.uid()가 같은 행만 연다';
comment on column secret.vault_meta.salt is 'PBKDF2 salt (바이트)';
comment on column secret.vault_meta.kdf_params is 'KDF 설정. v1은 PBKDF2-SHA256 600000회, v2에서 Argon2id·WebAuthn PRF를 더할 수 있게 alg를 둔다';
comment on column secret.vault_meta.wrapped_dek_pw is '마스터 비밀번호 KEK로 감싼 DEK 암호문';
comment on column secret.vault_meta.wrapped_dek_pw_iv is 'wrapped_dek_pw의 AES-GCM IV(12바이트)';
comment on column secret.vault_meta.wrapped_dek_prf is 'WebAuthn PRF 키로 감싼 DEK 암호문(v2, 아직 비어 있음)';
comment on column secret.vault_meta.wrapped_dek_prf_iv is 'wrapped_dek_prf의 AES-GCM IV';
comment on column secret.vault_meta.prf_credential_id is 'WebAuthn PRF 자격 증명 id(v2)';
comment on column secret.vault_meta.prf_salt is 'WebAuthn PRF salt(v2)';

create table secret.vault_entry (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references secret.vault_meta(owner_id) on delete cascade,
  kind text not null check (kind in ('login','token','secret')),
  overview_ct bytea not null,
  overview_iv bytea not null,
  detail_ct bytea not null,
  detail_iv bytea not null,
  updated_at timestamptz not null default now()
);
create index vault_entry_owner_updated on secret.vault_entry (owner_id, updated_at desc, id desc);
comment on table secret.vault_entry is '보관함 항목. 목록용 overview와 값 detail을 따로 AES-256-GCM으로 암호화한다';
comment on column secret.vault_entry.owner_id is '보관함 주인(auth.users.id)';
comment on column secret.vault_entry.kind is 'login 로그인 / token 토큰 / secret 비밀값';
comment on column secret.vault_entry.overview_ct is '목록용 overview JSON의 암호문(title, site, username)';
comment on column secret.vault_entry.overview_iv is 'overview_ct의 AES-GCM IV(12바이트)';
comment on column secret.vault_entry.detail_ct is '값 detail JSON의 암호문(secret, url, note)';
comment on column secret.vault_entry.detail_iv is 'detail_ct의 AES-GCM IV(12바이트)';

alter table secret.vault_meta enable row level security;
alter table secret.vault_entry enable row level security;
revoke all on secret.vault_meta, secret.vault_entry from public, anon, authenticated;
grant select, insert, update, delete on secret.vault_meta, secret.vault_entry to authenticated;

-- 주인 계정만: 작업공간 주인(blog_admin)이어도 로그인 계정이 다르면 auth.uid()가 owner_id와 달라 아무 행도 보이지 않는다.
create policy vault_meta_select on secret.vault_meta for select to authenticated
using ((select auth.uid()) = owner_id);
create policy vault_meta_insert on secret.vault_meta for insert to authenticated
with check ((select auth.uid()) = owner_id);
create policy vault_meta_update on secret.vault_meta for update to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
create policy vault_meta_delete on secret.vault_meta for delete to authenticated
using ((select auth.uid()) = owner_id);

create policy vault_entry_select on secret.vault_entry for select to authenticated
using ((select auth.uid()) = owner_id);
create policy vault_entry_insert on secret.vault_entry for insert to authenticated
with check ((select auth.uid()) = owner_id);
create policy vault_entry_update on secret.vault_entry for update to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
create policy vault_entry_delete on secret.vault_entry for delete to authenticated
using ((select auth.uid()) = owner_id);

-- Data API가 secret 스키마를 읽도록 PostgREST 노출 목록에 더한다. 앞의 목록은 지금 값 그대로다.
do $$ begin
  if not exists (select from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator' and 'pgrst.db_schemas=public, graphql_public, home, tracker, clipboard, blog, purchase, life, work' = any (s.setconfig)) then
    raise exception 'pgrst.db_schemas 가 그사이 바뀜';
  end if;
end $$;
alter role authenticator set pgrst.db_schemas = 'public, graphql_public, home, tracker, clipboard, blog, purchase, life, work, secret';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';

-- 저장해 둔 대시보드 배치에는 새 카드가 저절로 안 뜨므로 주인의 배치 맨 뒤에 'vault' 카드를 더한다.
update public.workspace_dashboard_layouts l
set layout = jsonb_set(l.layout, '{items}', (l.layout -> 'items') || '"vault"'::jsonb)
where l.user_id in (select u.id from auth.users u where u.raw_app_meta_data -> 'blog_admin' = 'true'::jsonb)
  and jsonb_typeof(l.layout -> 'items') = 'array'
  and not (l.layout -> 'items') ? 'vault'
  and jsonb_array_length(l.layout -> 'items') < 24;
