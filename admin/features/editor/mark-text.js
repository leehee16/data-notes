// 글 속 문구에 밑줄을 긋는다. 작업공간 글 읽기와 공개 글이 같이 쓴다.
// 글자 start~end를 <mark>로 감싼다. 굵은 글자·링크를 걸쳐도 글자마다 나눠 감싼다.
export function wrapText(root, start, end, make) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let node = walker.nextNode(), at = 0; node; node = walker.nextNode()) {
    const from = Math.max(start - at, 0), to = Math.min(end - at, node.length);
    if (from < to) nodes.push([node, from, to]);
    at += node.length;
  }
  for (const [node, from, to] of nodes) {
    if (!node.data.slice(from, to).trim()) continue;
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    range.surroundContents(make());
  }
}
