#!/bin/bash
# PreToolUse(Edit|Write): 생성물·비밀·이미 적용된 마이그레이션 수정을 막는다.
INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | jq -er '.tool_input.file_path // ""') || { echo "Blocked: can't read hook input" >&2; exit 2; }
ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
REL="${FILE_PATH#"$ROOT"/}"

case "$REL" in
  .env|.env.*|*/.env|*/.env.*)
    echo "Blocked: $REL 은 비밀 값 파일입니다." >&2; exit 2 ;;
  public/admin-assets/*)
    echo "Blocked: $REL 은 scripts/admin-assets.mjs가 만드는 생성물입니다. admin/ 원본을 고치세요." >&2; exit 2 ;;
  admin/vendor/editor-deps.js)
    echo "Blocked: 커밋된 번들입니다. 버전을 바꿀 때만 npm run vendor:editor-deps로 다시 만듭니다." >&2; exit 2 ;;
  _supabase/migrations/*.sql|_supabase/hojin-dw/migrations/*.sql)
    if [ -e "$ROOT/$REL" ]; then
      echo "Blocked: $REL 은 DB에 기록된 마이그레이션입니다. 수정하지 말고 새 파일로 만드세요." >&2; exit 2
    fi ;;
esac
exit 0
