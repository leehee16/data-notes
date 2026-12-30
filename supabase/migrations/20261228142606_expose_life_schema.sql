-- Data API 가 읽는 스키마에 life 를 더함. 앞의 일곱은 있던 그대로. 되돌리기: 이 줄에서 life 를 빼고 다시 실행
do $$ begin
  if not exists (select from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator' and 'pgrst.db_schemas=public, graphql_public, home, tracker, clipboard, blog, purchase' = any (s.setconfig)) then
    raise exception 'pgrst.db_schemas 가 그사이 바뀜';
  end if;
end $$;
alter role authenticator set pgrst.db_schemas = 'public, graphql_public, home, tracker, clipboard, blog, purchase, life';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
