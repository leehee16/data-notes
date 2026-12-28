// 카드에 보일 짧은 요약을 글에서 뽑는다. 저장하지 않고 읽을 때마다 정해서, 글을 고치면 요약도 같이 바뀐다.
// 요점(```key)이 있으면 그 첫 줄, 없으면 문장이 든 첫 문단. 제목·목록·표와 '쓴 사람', '언제 쓴 글' 줄은 건너뛴다.
import { plain } from './comment-logic.js';

export const summaryPart = 10; // 앞 문단 몇 개에서 찾는지
const isKey = text => /^\s*```key/.test(text);
const passed = /^\s*(#{1,6}\s|```|~~~|\||[-*+]\s|\d+\.\s|>|!\[|\**(쓴 사람|글쓴이)\**\s*:|\*\*(쓴 사람|글쓴이):|\d{4}년[^\n]{0,14} 쓴 글)/;
const hasSentence = /[.?!]["”’)\]*]*(\s|$)/;

// 글 관리의 글 한 줄 → 유리 카드(app/design/glass-card.js)에 넣을 것
export const cardOf = ({id, categories, cover_image_id, summary, writers, publications, created_at}) =>
  ({id, category:categories?.name ?? '', image:cover_image_id, summary, writer:writers?.name, badge:writers?.badge, at:publications?.published_at ?? created_at});

export function summaryOf(paragraphs) {
  const front = paragraphs.slice(0, summaryPart), words = front.filter(text => !passed.test(text));
  const line = front.find(isKey)?.split('\n').slice(1).find(text => text.trim() && !text.startsWith('```')) ?? words.find(text => hasSentence.test(text)) ?? words[0] ?? '';
  return plain(line.trim()).replace(/\\?\[\d+\\?\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
}
