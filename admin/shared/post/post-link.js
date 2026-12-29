// 글 링크: 본문에는 [[글 번호 제목]]으로 적고, 화면에는 그 글의 지금 제목이 보인다. 번호로 잇기 때문에 제목을 바꿔도 끊기지 않는다.
// 안에 적힌 제목은 넣을 때의 것이라, 본문을 글자로 읽는 곳과 그 글을 볼 수 없는 방문자에게만 보인다.
// 같은 규칙: DB의 blog.draft_links(뷰), blog.link_titles, blog.plain.
const number = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const linkPattern = flags => new RegExp(`\\[\\[(${number}) ([^\\][\\n]+)\\]\\]`, flags);
// 제목만 적은 것: [[제목]]
export const titlePattern = flags => new RegExp(`\\[\\[(?!${number} )([^\\][\\n]+)\\]\\]`, flags);

// 제목의 대괄호와 |는 링크나 표를 끊으므로 빈칸으로 적는다
export const linkText = ({id, title}) => `[[${id} ${title.replace(/[\][|\s]+/g, ' ').trim() || '글'}]]`;
export const unlinked = text => text.replace(linkPattern('g'), '$2');
export const postAddress = id => '/admin/?view=editor&read=' + id;

// 이 글을 이은 문장. content: 링크가 든 문단. 표나 목록이면 그 줄, 아니면 그 문장만
export function linkingSentence(content, id) {
  const mark = `[[${id} `, line = content.split('\n').find(text => text.includes(mark)) ?? '';
  return (line.split(/(?<=[.?!]["'”’)\]*]*)\s+/).find(text => text.includes(mark)) ?? line).replace(/(?<!\\)\|/g, ' ').trim();
}

// 그린 글 속의 글 링크에 지금 제목과 주소를 단다. post(번호): {title, trashed} 또는 undefined(못 찾은 글은 적힌 제목 그대로)
// problem(제목): 제목만 적힌 곳에 달 말. 편집 미리보기에서만 넘긴다
export function drawLinks(root, post, problem) {
  for (const link of root.querySelectorAll('a[data-post]')) {
    const id = link.dataset.post;
    if (!id) { if (problem) link.dataset.tag = problem(link.textContent.slice(2, -2)); continue; }
    const found = post(id);
    if (!found) continue;
    link.textContent = found.title;
    if (found.trashed) link.dataset.tag = '휴지통'; else link.href = postAddress(id);
  }
}
