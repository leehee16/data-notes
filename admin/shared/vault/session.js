// 복호화한 DEK를 메모리에만 15분 유지하는 세션. 만료·수동 잠금 때 0으로 덮어 지운다.
// 팝업과 대시보드 카드는 subscribe 콜백으로 잠김·열림 상태를 맞춘다.
import { asBytes } from './crypto.js';

export const TTL_MS = 15 * 60 * 1000;
export const CLIPBOARD_CLEAR_MS = 30 * 1000;

let dek = null;
let expiresAt = 0;
let timer = null;
const listeners = new Set();

function snapshot() {
  return { unlocked: Boolean(dek) && Date.now() < expiresAt, expiresAt: dek ? expiresAt : 0 };
}

function tell() {
  const state = snapshot();
  for (const listener of [...listeners]) {
    try { listener(state); } catch {}
  }
}

function wipe() {
  if (dek) dek.fill(0);
  dek = null;
  expiresAt = 0;
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

function expire() {
  if (!dek) return;
  wipe();
  tell();
}

export function isUnlocked() {
  if (!dek) return false;
  if (Date.now() >= expiresAt) {
    expire();
    return false;
  }
  return true;
}

export function unlock(dekBytes, ttlMs = TTL_MS) {
  const bytes = asBytes(dekBytes);
  if (bytes.length !== 32) throw new Error('DEK는 32바이트여야 해요.');
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error('유지 시간이 올바르지 않아요.');
  wipe();
  dek = new Uint8Array(bytes);
  expiresAt = Date.now() + ttlMs;
  timer = setTimeout(() => {
    timer = null;
    if (dek) {
      wipe();
      tell();
    }
  }, ttlMs);
  timer?.unref?.();
  tell();
  return true;
}

export function lock() {
  if (!dek) return false;
  wipe();
  tell();
  return true;
}

export function getDek() {
  return isUnlocked() ? new Uint8Array(dek) : null;
}

export function remainingMs() {
  if (!dek) return 0;
  return Math.max(0, expiresAt - Date.now());
}

export function subscribe(listener) {
  if (typeof listener !== 'function') throw new Error('구독할 함수가 필요해요.');
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// 복사한 비밀값을 30초 뒤 현재 클립보드가 그대로일 때만 지운다(다른 값을 복사했으면 두고, 읽을 수 없으면 best-effort로 지운다).
export async function copySecret(text, {
  clipboard = globalThis.navigator?.clipboard,
  clearAfterMs = CLIPBOARD_CLEAR_MS,
  schedule = (run, ms) => setTimeout(run, ms),
} = {}) {
  const value = String(text ?? '');
  if (!clipboard || typeof clipboard.writeText !== 'function') throw new Error('클립보드를 쓸 수 없어요.');
  await clipboard.writeText(value);
  schedule(async () => {
    try {
      if (typeof clipboard.readText === 'function') {
        const current = await clipboard.readText();
        if (current !== value) return;
      }
      await clipboard.writeText('');
    } catch {
      try { await clipboard.writeText(''); } catch {}
    }
  }, clearAfterMs);
  return true;
}
