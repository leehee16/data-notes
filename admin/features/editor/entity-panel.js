// 엔티티 패널: 은은한 밑줄이 있는 엔티티를 누르면 정의, 주제인 글, 출처별 언급 문장을 따로 보여 준다.
// 문장을 누르면 원문 자리로 이동하고, 그냥 닫으면 보던 자리와 초점으로 돌아간다.
import { el } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { entityKindName } from '../../shared/post/entity-ref.js';
import { loadEntityContext } from './entity-context.js';

// 공식 주소는 읽기 쉬운 글자로 보여 주되, 읽지 못할 주소면 적힌 그대로 둔다.
function addressText(url) {
  try { const at = new URL(url); return at.hostname + (at.pathname === '/' ? '' : at.pathname); }
  catch { return url; }
}

function drawInfo(body, entity) {
  const info = el('div', null, 'entity-info');
  const kind = entityKindName(entity.kind);
  if (kind) info.append(el('p', kind, 'entity-kind'));
  info.append(el('p', entity.description?.trim() || '설명이 아직 없어요.', 'entity-description'));
  if (entity.aliases?.length) info.append(el('p', '다른 이름: ' + entity.aliases.join(', '), 'entity-aliases'));
  if (entity.official_url) {
    const line = el('p', null, 'entity-url');
    const link = el('a', addressText(entity.official_url));
    link.href = entity.official_url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    line.append(link);
    info.append(line);
  }
  body.append(info);
}

// 주제인 글: 연결한 태그가 붙은 글. 본문 언급도 가진 글은 그렇게 표시하고, 누르면 첫 언급 문장으로 간다.
function drawTopics(body, context, jump) {
  const section = el('section', null, 'entity-topics');
  const tagName = context.tag?.name;
  section.append(el('h3', tagName ? `주제인 글 · 태그 ${tagName}` : '주제인 글', 'entity-mentions-title'));
  if (context.topics === null) {
    section.append(el('p', '주제인 글을 불러오지 못했어요.', 'entity-loading'));
  } else if (!context.topics.length) {
    section.append(el('p', context.tag ? '이 태그가 붙은 글이 아직 없어요.' : '연결한 태그가 없어요. 카테고리·태그 창의 태그 탭에서 연결할 수 있어요.', 'entity-loading'));
  } else {
    const list = el('ul', null, 'entity-sentences');
    for (const topic of context.topics) {
      const item = el('li');
      const row = el('button', null, 'entity-sentence');
      row.type = 'button';
      row.setAttribute('aria-label', `${topic.title || '제목 없는 글'} 열기${topic.mentioned ? ' (본문 언급도 있음)' : ''}`);
      row.append(el('span', topic.title || '제목 없는 글', 'entity-sentence-text'),
        el('span', topic.mentioned ? '언급도 있음' : '열기', 'entity-sentence-go'));
      row.addEventListener('click', () => {
        const source = topic.mentioned && context.sources.find(one => one.id === topic.id);
        const sentence = source?.sentences[0];
        jump(sentence
          ? {draftId: source.id, title: source.title, paragraphId: sentence.paragraphId,
             position: sentence.position, start: sentence.start, end: sentence.end, tokenIndex: sentence.tokenIndex}
          : {draftId: topic.id, title: topic.title});
      });
      item.append(row);
      list.append(item);
    }
    section.append(list);
  }
  body.append(section);
}

// 작업일지: 연결한 태그가 붙은 기록. 글과 구분해 따로 보여주고, 누르면 작업일지 화면에서 그 기록을 연다.
function drawWorklog(body, context, worklogHref) {
  const section = el('section', null, 'entity-worklog');
  section.append(el('h3', '작업일지', 'entity-mentions-title'));
  if (context.worklog === null) {
    section.append(el('p', '작업일지를 불러오지 못했어요.', 'entity-loading'));
  } else if (!context.worklog.length) {
    section.append(el('p', context.tag ? '이 태그가 붙은 작업일지가 없어요.' : '연결한 태그가 없어요.', 'entity-loading'));
  } else {
    const list = el('ul', null, 'entity-sentences');
    for (const task of context.worklog) {
      const item = el('li');
      const label = `${task.number ? `#${task.number} ` : ''}${task.title || '제목 없는 기록'}`;
      const meta = [task.lastDate, task.writer].filter(Boolean).join(' · ');
      const row = worklogHref && task.number
        ? el('a', null, 'entity-sentence') : el('div', null, 'entity-sentence');
      if (row.tagName === 'A') {
        row.href = `${worklogHref}?task=${task.number}`;
        row.setAttribute('aria-label', `${label} 작업일지에서 열기`);
      }
      row.append(el('span', label, 'entity-sentence-text'),
        el('span', meta || '작업일지', 'entity-sentence-go'));
      item.append(row);
      list.append(item);
    }
    section.append(list);
  }
  body.append(section);
}

function drawMentions(body, context, jump) {
  const section = el('section', null, 'entity-mentions');
  const title = el('h3', `언급 문장 ${context.total}개 · ${context.postCount}개 글`, 'entity-mentions-title');
  section.append(title);
  if (!context.total) {
    section.append(el('p', '아직 이 엔티티를 쓴 문장이 없어요.', 'entity-loading'));
    body.append(section);
    return;
  }
  for (const source of context.sources) {
    const block = el('section', null, 'entity-source');
    const heading = el('h4', null, 'entity-source-title');
    const alsoTopic = context.topics?.some(topic => topic.id === source.id);
    heading.append(el('span', source.title || '제목 없는 글', 'entity-source-name'),
      ...(alsoTopic ? [el('span', '주제 태그도 있음', 'entity-source-count')] : []),
      el('span', source.sentences.length + '개', 'entity-source-count'));
    const list = el('ul', null, 'entity-sentences');
    for (const sentence of source.sentences) {
      const item = el('li');
      const row = el('button', null, 'entity-sentence');
      row.type = 'button';
      row.setAttribute('aria-label', `${sentence.text} — ${source.title || '제목 없는 글'} 원문으로 이동`);
      row.append(el('span', sentence.text, 'entity-sentence-text'), el('span', '원문', 'entity-sentence-go'));
      row.addEventListener('click', () => jump({draftId: source.id, title: source.title, paragraphId: sentence.paragraphId,
        position: sentence.position, start: sentence.start, end: sentence.end, tokenIndex: sentence.tokenIndex}));
      item.append(row);
      list.append(item);
    }
    block.append(heading, list);
    section.append(block);
  }
  body.append(section);
}

// onJump({draftId, paragraphId, start, end, tokenIndex, entityId}): 문장을 골랐을 때.
// 패널은 다른 화면을 열기 전에 스스로 닫히고, 닫히면서 보던 자리로 돌아가는 일은 하지 않는다.
export function createEntityPanel({client, onJump, worklogHref = null}) {
  let box = null, seat = null, jump = null, token = 0;

  function finish(closed) {
    const current = box === closed;
    closed.element.remove();
    if (!current) return;
    box = null;
    const target = jump, saved = seat;
    jump = null;
    seat = null;
    if (target) { onJump?.(target); return; }
    if (!saved) return;
    if (Number.isFinite(saved.scrollY)) scrollTo({top: saved.scrollY, behavior: 'instant'});
    if (saved.trigger?.isConnected) saved.trigger.focus({preventScroll: true});
  }

  async function open(entity, {trigger} = {}) {
    if (!entity?.id) return;
    if (box) { // 열린 것이 있으면 조용히 닫고 새로 연다
      const old = box;
      box = null;
      old.close();
      old.element.remove();
    }
    const mine = ++token;
    seat = {scrollY: window.scrollY, trigger: trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)};
    jump = null;
    const panel = popup({title: entity.name, wide: true, frameHeight: '34rem', className: 'entity-panel', onClose: () => finish(panel)});
    box = panel;
    drawInfo(panel.body, entity);
    const loading = el('p', '주제인 글과 작업일지, 언급 문장을 불러오는 중…', 'entity-loading');
    loading.setAttribute('role', 'status');
    panel.body.append(loading);
    panel.open();
    const context = await loadEntityContext(client, entity.id, {name: entity.name});
    if (mine !== token || box !== panel) return;
    loading.remove();
    if (!context) {
      panel.body.append(el('p', '주제인 글과 작업일지, 언급 문장을 불러오지 못했어요. 다시 열어 주세요.', 'entity-loading'));
      return;
    }
    drawTopics(panel.body, context, target => {
      jump = {...target, entityId: entity.id};
      panel.close();
    });
    drawWorklog(panel.body, context, worklogHref);
    drawMentions(panel.body, context, target => {
      jump = {...target, entityId: entity.id};
      panel.close();
    });
  }

  // 보던 자리로 돌아가지 않고 조용히 닫는다(글이 바뀌거나 화면을 떠날 때).
  function close() {
    token++;
    jump = null;
    seat = null;
    if (box) box.close();
  }

  return {open, close};
}
