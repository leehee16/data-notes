# 코멘트

원본은 blog.comments다. 코멘트에 해결·미해결 상태를 두지 않는다. 글 읽기 화면과 MCP에는 해결·다시 열기가 없다.

- 글쓴이와 다른 계정이 쓴 일반 루트 코멘트는 작성 경로와 무관하게 INSERT 후 comment.created를 같은 트랜잭션에서 발행한다. 질문 칸 답변, 자기 코멘트, 답글은 알리지 않는다.
- DB에는 예전 해결 칸과 함수(list_pending_comments, set_comment_resolved)가 남아 있다. 알림센터의 '미해결 코멘트'가 없어진 뒤에 지운다. `psql -X -v ON_ERROR_STOP=1 -f tests/sql/comment-threads.sql`은 그때까지 이 DB 동작을 확인한다.

## 글 읽기 화면

- `comment_sets`와 `comment_set_id`는 기존 데이터와 직접 SQL 호환을 위해 DB에만 남긴다. 글 읽기 화면에서는 판을 고르거나 새로 만들지 않으며, 새 코멘트 저장 때 트리거가 판과 `draft_version_id`를 자동 기록한다. 평소 구분은 작성자 배지와 날짜로 한다.
- 남길 때의 글 버전이 지금 버전보다 앞인 코멘트에만 `그때 글 보기`를 붙인다.
