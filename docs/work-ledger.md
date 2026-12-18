# Workspace Notion ledger

This card is read-only. It appears on the protected workspace dashboard, not the
public blog or the anonymous static review build. The server revalidates the current
user with the configured Supabase Auth project before it calls Notion. The account
must have server-managed `app_metadata.blog_admin` and match the exact configured
ledger owner. It is not enough to be another blog admin.

Set these server-only variables in the intended Vercel environment (do not prefix
them with `NEXT_PUBLIC_`):

- `WORK_LEDGER_OWNER_ID`: the existing Supabase Auth UUID for the dashboard owner.
- `WORK_LEDGER_NOTION_TOKEN`: a dedicated Notion integration with read content only,
  connected only to the ledger.
- `WORK_LEDGER_NOTION_DATA_SOURCE_ID`: the ledger **data-source** UUID (not database
  or page ID).

The ledger query uses Notion API 2026-12-01. The page reads up to five rows per group:
owner action (next assignee 호진 in an open stage; newest stage change first) and
verified work (리뷰 확인 / 운영 확인 / 완료 with an explicit 검증 시각; newest
verification first). Each row links to Notion and available review, production and
evidence URLs. 공개 가능 does not open ledger access; the card is always private.

No configuration is necessary for normal blog or workspace use. Without ledger
configuration, the card reports that its Notion connection is not ready. Neither
credential nor Notion response bodies are logged or stored, and API responses use
`private, no-store`.

For local request and permission checks:
```sh
node --test tests/work-ledger.test.mjs
```
