-- Data API 가 읽는 스키마. 앞의 둘은 원래 있던 것, 뒤의 다섯은 기능별 스키마.
-- 이 값이 있는 동안은 대시보드의 Exposed schemas 대신 이 목록을 쓴다. 되돌리기: alter role authenticator reset pgrst.db_schemas; notify pgrst, 'reload config';
alter role authenticator set pgrst.db_schemas = 'public, graphql_public, home, tracker, clipboard, blog, purchase';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';