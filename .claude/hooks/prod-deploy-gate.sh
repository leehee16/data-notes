#!/bin/bash
# PreToolUse(mcp__vercel__create_deployment|Bash): 운영 배포와 production 브랜치 push만 매번 호진에게 묻는다. 미리보기는 그냥 통과.
INPUT=$(cat)
TOOL=$(echo "$INPUT" | jq -r '.tool_name // ""')
ask() { jq -n --arg r "$1" '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"ask",permissionDecisionReason:$r}}'; exit 0; }
case "$TOOL" in
  mcp__vercel__create_deployment)
    TARGET=$(echo "$INPUT" | jq -r '.tool_input.requestBody.target // ""')
    [ "$TARGET" = "production" ] && ask "운영(hojinlee.com) 배포입니다. 호진 님 확인이 필요합니다." ;;
  Bash)
    CMD=$(echo "$INPUT" | jq -r '.tool_input.command // ""')
    if echo "$CMD" | grep -Eq 'git push.*(origin[ :]+)?(HEAD:)?production\b|gh pr merge|vercel .*--prod'; then
      ask "production에 직접 올리거나 합치는 명령입니다. 호진 님 확인이 필요합니다."
    fi ;;
esac
exit 0
