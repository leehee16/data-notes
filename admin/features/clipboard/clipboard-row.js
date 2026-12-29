// 목록의 한 줄: 누르면 복사, 마우스를 올리면 미리보기, 연필은 상세 창, 밀면 보관·휴지통.
import { fileSize, isImage, takeFile } from '../../shared/files/clipboard-files.js';
import { categoryOf } from './clipboard-data.js';
import { whereOf } from './browser-details.js';
import { relativeTime, time } from './clipboard-time.js';
import { createRowPreview } from './row-preview.js';
import { button, el, icon, iconButton } from '../../design/ui.js';
import { alignSwipe, swipeRow } from '../../design/swipe-row.js';

// 휴지통 항목은 옮긴 지 30일 뒤 DB 정리 작업이 지움
const trashDays = 30;
const archiveIcon = 'M4 7h16M6 7v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7M9 4h6l1 3H8z M10 12h4';

function copyFeedback(showIcon) {
  const feedback = el('span', null, 'clipboard-copy-feedback');
  feedback.setAttribute('aria-hidden', 'true');
  if (showIcon) feedback.append(icon('M8 8h12v12H8zM16 8V4H4v12h4', 'clipboard-copy-icon'));
  feedback.append(icon('check', 'clipboard-copy-check'));
  return feedback;
}

// list: 줄이 들어갈 요소, copyMessage: '복사했어요.'를 적을 요소, quick: 클립보드 화면(연필과 밀기가 있다)인지
// onOpen(row): 상세 창 열기, onMove(row, 'archive' | 'trash'): 밀어서 옮기기, isDisposed(): 화면을 떠났는지
export function createRows({list, copyMessage, notice, quick, onOpen, onMove, isDisposed}) {
  const copyTimers = new Map(); // 복사 버튼마다 '복사 완료'를 지우는 타이머
  const swipes = new Map(); // 줄마다 밀기를 멈추는 함수
  const preview = createRowPreview();
  function alignTracks() { for (const track of list.querySelectorAll('.ui-swipe-track')) alignSwipe(track); }
  const trackResize = quick && 'ResizeObserver' in window ? new ResizeObserver(alignTracks) : null;
  trackResize?.observe(list);
  function clearCopyTimers() {
    for (const timer of copyTimers.values()) clearTimeout(timer);
    copyTimers.clear();
  }
  function wrapSwipe(entry, row) {
    const {track, stop} = swipeRow(entry, [...entry.childNodes], {
      left:{op:'trash', label:'휴지통', icon:'trash', leaves:true},
      right:{op:'archive', label:row.archived ? '이미 보관됨' : '보관', icon:archiveIcon},
      onSwipe:op => onMove(row, op),
    });
    entry.append(track);
    swipes.set(entry, stop);
  }

  // view: 지금 보기, showCategory: 분류 이름을 시간 옆에 적을지
  function create(row, {view, categories, showCategory}) {
    const entry = el('li', null, 'clipboard-row');
    entry.dataset.rowId = row.id;
    const file = Boolean(row.file_path);
    const copyLabel = file && !isImage(row) ? '파일 받기' : '항목 복사';
    const text = el('span', row.content, 'clipboard-text');
    const itemTitle = row.insight?.title?.trim();
    const heading = itemTitle && itemTitle !== row.content.trim().replace(/\s+/g, ' ')
      ? el('span', itemTitle, 'clipboard-title') : null;
    const stamp = el('time', relativeTime(row.created_at), 'clipboard-date');
    stamp.title = time.format(new Date(row.created_at)) + ' KST';
    stamp.dataset.relative = row.created_at;
    stamp.dateTime = row.created_at;
    const copy = button(null, {className:'clipboard-copy', onClick:async () => {
      if (copy.hasAttribute('data-copy-pending')) return;
      copy.setAttribute('data-copy-pending', '');
      try {
        const done = file ? await takeFile(row) : await navigator.clipboard.writeText(row.content).then(() => '복사했어요.');
        if (isDisposed() || !copy.isConnected) return;
        clearTimeout(copyTimers.get(copy));
        copy.setAttribute('data-copied', '');
        copy.setAttribute('aria-label', '복사 완료');
        copyMessage.textContent = done;
        copyTimers.set(copy, setTimeout(() => {
          copy.removeAttribute('data-copied');
          copy.setAttribute('aria-label', copyLabel);
          copyTimers.delete(copy);
          if (!copyTimers.size) copyMessage.textContent = '';
        }, 1500));
      } catch {
        if (!isDisposed() && copy.isConnected) {
          notice.bad(file ? '파일을 가져오지 못했어요. 연필 버튼에서 받기를 눌러 주세요.' : '복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.');
        }
      } finally {
        copy.removeAttribute('data-copy-pending');
      }
    }});
    copy.setAttribute('aria-label', copyLabel);
    const body = el('span', null, 'clipboard-row-body');
    const meta = el('span', null, 'clipboard-row-meta');
    meta.append(stamp);
    if (showCategory) {
      const category = categoryOf(row, categories);
      if (category) meta.append(el('span', category.name, 'clipboard-source'));
    }
    const where = whereOf(row);
    if (where) meta.append(el('span', where, 'clipboard-source'));
    if (file) meta.append(el('span', fileSize(row.file_size), 'clipboard-source'));
    if (view === 'trash') {
      const left = Math.ceil((Date.parse(row.deleted_at) + trashDays * 864e5 - Date.now()) / 864e5);
      const removed = el('time', left > 0 ? left + '일 뒤 지워져요' : '곧 지워져요', 'clipboard-source');
      removed.dateTime = row.deleted_at;
      meta.append(removed);
    }
    if (file && row.url && isImage(row)) {
      const thumb = el('img', null, 'clipboard-thumb');
      thumb.src = row.url;
      thumb.alt = '';
      thumb.loading = 'lazy';
      thumb.draggable = false;
      body.append(thumb);
    }
    if (heading) body.append(heading);
    body.append(text, meta);
    copy.append(body, copyFeedback(quick));
    if (!file) preview.bind(copy, row.content);
    entry.append(copy);
    if (quick) {
      const editable = view === 'all';
      const expand = iconButton(editable ? '고치기' : '원문 보기', editable
        ? 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4' : 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4', {className:'ui-row-action', onClick:() => onOpen(row)});
      entry.append(expand);
      if (view === 'all') wrapSwipe(entry, row);
    }
    return entry;
  }

  return {
    create,
    align:alignTracks,
    // 미리보기와 '복사했어요' 표시를 지운다
    reset() {
      preview.reset();
      clearCopyTimers();
      copyMessage.textContent = '';
    },
    stopSwipes() {
      for (const stop of swipes.values()) stop();
      swipes.clear();
    },
    // 상대 시간("5분 전")을 다시 씀
    updateTimes() {
      const now = Date.now();
      for (const stamp of list.querySelectorAll('time[data-relative]')) stamp.textContent = relativeTime(stamp.dataset.relative, now);
    },
    dispose() {
      trackResize?.disconnect();
      preview.dispose();
      clearCopyTimers();
    },
  };
}
