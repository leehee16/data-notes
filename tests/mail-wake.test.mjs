import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261230130000_mail_wake.sql', import.meta.url), 'utf8');
const fn = readFileSync(new URL('../supabase/functions/notify-mail/index.ts', import.meta.url), 'utf8');
const config = readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8');

test('메일 대상 계정과 발송 기록 표가 있고 예정 줄은 계정마다 하나다', () => {
  assert.match(sql, /create table account_inbox\.mail_targets/);
  assert.match(sql, /create table account_inbox\.mail_wakes/);
  assert.match(sql, /create unique index mail_wakes_pending on account_inbox\.mail_wakes\(recipient\)\s+where sent_at is null and cancelled_at is null/);
  assert.match(sql, /'muse','muse@hojinlee\.com','hojinlee@muse\.ai'/);
});

test('0에서 1로 바뀐 경우와 직접 메시지만 예정하고 코멘트는 2분 기다린다', () => {
  assert.match(sql, /create trigger inbox_mail_wake after insert on account_inbox\.notifications/);
  assert.match(sql, /new\.kind <> 'message\.received'/);
  assert.match(sql, /n\.read_at is null and n\.id <> new\.id/);
  assert.match(sql, /if others > 0 then\s+return null;/);
  assert.match(sql, /interval '2 minutes'/);
  assert.match(sql, /on conflict \(recipient\) where sent_at is null and cancelled_at is null/);
});

test('보낼 때 읽음 처리가 됐으면 취소하고, 아니면 기록을 남기고 함수를 부른다', () => {
  assert.match(sql, /if unread = 0 then\s+update account_inbox\.mail_wakes set cancelled_at/);
  assert.match(sql, /set sent_at = clock_timestamp\(\), unread_count = unread, last_notification_id = last_id/);
  assert.match(sql, /functions\/v1\/notify-mail/);
  assert.match(sql, /cron\.schedule\('mail-wake-dispatch', '\* \* \* \* \*'/);
});

test('엣지 함수는 본문 없이 안 읽은 수만 Resend로 보낸다', () => {
  assert.match(fn, /Deno\.env\.get\("RESEND_API_KEY"\)/);
  assert.match(fn, /https:\/\/api\.resend\.com\/emails/);
  assert.match(fn, /안 읽은 알림 \$\{unread\}개/);
  assert.doesNotMatch(fn, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(config, /\[functions\.notify-mail\]\s+verify_jwt = false/);
});
