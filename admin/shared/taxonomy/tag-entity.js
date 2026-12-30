// 태그와 엔티티 연결(#289). 태그 관리 창의 한 줄에서 대표 이름·별칭으로 엔티티를 찾아 연결하거나 해제한다.
// 이름이 같다는 이유로 자동 연결하지 않고, 이미 연결된 태그는 해제하기 전에는 다른 엔티티로 바꾸지 않는다(DB도 막는다).
import { button, el } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { entityKindName } from '../post/entity-ref.js';

const searchWait = 200;

// item: {id, name, entity:{id, name, kind} | null}. onChanged(entity 또는 null): 연결·해제가 저장된 뒤
export function tagEntityControl(client, {onChanged} = {}) {
  let item = {};
  const control = button('', {small: true, className: 'name-list-entity', onClick: () => open()});
  const sync = next => {
    item = next ?? {};
    control.disabled = Boolean(item.entityUnknown);
    control.textContent = item.entityUnknown ? '엔티티 확인 불가'
      : item.entity ? '엔티티 ' + (item.entity.name || '연결됨') : '엔티티 연결';
    control.setAttribute('aria-label', item.entity
      ? `${item.name} 태그에 연결된 엔티티 ${item.entity.name || ''} 바꾸기`
      : `${item.name} 태그에 엔티티 연결하기`);
  };

  function open() {
    const tag = item;
    const box = popup({title: `'${tag.name}' 태그와 엔티티`, className: 'tag-entity-popup',
      onClose: () => box.element.remove()});
    const status = el('p', '', 'tag-entity-status');
    status.setAttribute('role', 'status');
    const say = text => { status.textContent = text; };

    if (tag.entity) {
      const now = el('p', `지금은 엔티티 '${tag.entity.name || '이름을 볼 수 없어요'}'에 연결돼 있어요. 다른 엔티티로 바꾸려면 먼저 해제해 주세요.`, 'tag-entity-now');
      const unlink = button('연결 해제', {small: true, onClick: async () => {
        if (!await box.ask(`'${tag.name}' 태그와 엔티티의 연결을 해제할까요? 태그와 글, 작업일지는 그대로예요.`, '해제')) return;
        unlink.disabled = true;
        const {error} = await client.schema('blog').rpc('set_tag_entity', {p_tag_id: tag.id, p_entity_id: null})
          .abortSignal(AbortSignal.timeout(10000));
        if (error) { unlink.disabled = false; say(error.message || '해제하지 못했어요. 다시 해 주세요.'); return; }
        sync({...tag, entity: null});
        onChanged?.(tag.id, null);
        box.close();
      }});
      box.body.append(now, unlink);
    }

    const input = el('input', null, 'control');
    input.type = 'search';
    input.placeholder = '대표 이름이나 별칭으로 찾기';
    input.setAttribute('aria-label', '연결할 엔티티 찾기');
    const results = el('ul', null, 'tag-entity-results');
    box.body.append(input, status, results);

    let token = 0, timer = 0;
    async function search() {
      const mine = ++token;
      const query = input.value.trim();
      results.replaceChildren();
      if (!query) { say('대표 이름이나 별칭으로 찾아서 골라 주세요. 이름이 같아도 자동으로 연결하지 않아요.'); return; }
      say('찾는 중…');
      const {data, error} = await client.schema('blog').rpc('search_entities', {p_query: query})
        .abortSignal(AbortSignal.timeout(10000));
      if (mine !== token) return;
      if (error) { say('찾지 못했어요. 다시 해 주세요.'); return; }
      const found = data ?? [];
      say(found.length ? '' : '찾은 엔티티가 없어요.');
      for (const entity of found) {
        const row = el('li');
        const pick = button('', {className: 'tag-entity-pick', onClick: () => void link(entity)});
        const aliases = entity.aliases?.length ? ' · ' + entity.aliases.join(', ') : '';
        pick.append(el('span', entity.name, 'tag-entity-name'),
          el('span', entityKindName(entity.kind) + aliases, 'tag-entity-meta'));
        row.append(pick);
        results.append(row);
      }
    }
    async function link(entity) {
      if (tag.entity?.id === entity.id) { box.close(); return; }
      if (tag.entity) { say('이미 다른 엔티티에 연결된 태그예요. 먼저 연결을 해제해 주세요.'); return; }
      if (!await box.ask(`'${tag.name}' 태그를 엔티티 '${entity.name}'에 연결할까요? 이 태그가 붙은 글은 주제인 글로, 작업일지는 엔티티 상세에 따로 보여요.`, '연결')) return;
      const {error} = await client.schema('blog').rpc('set_tag_entity', {p_tag_id: tag.id, p_entity_id: entity.id})
        .abortSignal(AbortSignal.timeout(10000));
      if (error) { say(error.message || '연결하지 못했어요. 다시 해 주세요.'); return; }
      const linked = {id: entity.id, name: entity.name, kind: entity.kind};
      sync({...tag, entity: linked});
      onChanged?.(tag.id, linked);
      box.close();
    }
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => void search(), searchWait); });
    say('대표 이름이나 별칭으로 찾아서 골라 주세요. 이름이 같아도 자동으로 연결하지 않아요.');
    box.open(input);
  }

  return {element: control, sync};
}
