// 항목에 하는 저장 요청 모음. 모두 Supabase 요청을 그대로 돌려준다({data, error}). 결과 안내와 다시 읽기는 부르는 쪽이 한다.
// 이미지·파일 올리기는 clipboard-files.js의 uploadFile.
import { browserDetails } from '../../shared/browser-details.js';

const bytes = new TextEncoder();
const maxSize = 32 * 1024;
export const tooLong = text => bytes.encode(text).length > maxSize;

export function createWrites(client, owner) {
  const db = () => client.schema('clipboard');
  const update = (id, values) => db().from('items').update(values).eq('user_id', owner).eq('id', id);
  const withSignal = (query, signal) => signal ? query.abortSignal(signal) : query;
  return {
    addText:(content, signal) => db().from('items').insert({content, ...browserDetails()}).abortSignal(signal),
    // 다른 기기에서 이미 옮긴 항목이면 data가 빈 배열
    trash:id => update(id, {deleted_at:new Date().toISOString()}).is('deleted_at', null).select('id'),
    restore:(id, signal) => update(id, {deleted_at:null}).not('deleted_at', 'is', null).select('id').abortSignal(signal),
    // 보관할 항목이 없으면 data가 true가 아니다
    archive:(id, signal) => withSignal(db().rpc('archive_item', {item_id:id}), signal),
    setArchiveTrashed:(archiveId, trashed, signal) =>
      db().rpc('archive_set_trashed', {p_archive_id:archiveId, p_trashed:trashed}).abortSignal(signal),
    // updated_at이 그사이 바뀌었으면 data가 false
    save:(row, {title, category, content}, signal) => db().rpc('save_item', {
      p_item_id:row.id, p_title:title, p_category:category, p_content:content, p_updated_at:row.updated_at,
    }).abortSignal(signal),
  };
}
