// 글에 넣을 이미지 고르기: 새로 올리거나, 전에 넣은 것(물건 사진도)에서 고른다. 고른 이미지 번호들을 돌려준다.
import { button, el } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { filePick, imageProblem } from '../../images.js';

const PAGE = 30;

export function createImagePicker(images, notice) {
  // 여러 장이면 차례대로. 하나가 안 되면 거기까지 넣은 것만 돌려준다.
  async function add(files) {
    const ids = [];
    notice.busy(files.length > 1 ? `이미지 ${files.length}장을 올리는 중…` : '이미지를 올리는 중…');
    try {
      for (const file of files) ids.push((await images.add(file)).id);
      notice.clear();
    } catch (error) { notice.bad(imageProblem(error)); }
    return ids;
  }
  function choose() {
    return new Promise(resolve => {
      let ids = [], shown = 0;
      const box = popup({title:'이미지', wide:true, frameHeight:'34rem', onClose() { box.element.remove(); resolve(ids); }});
      const done = picked => { ids = picked; box.close(); };
      const list = el('div', null, 'image-list'), more = button('더 보기', {onClick:() => void load()});
      const upload = filePick('새 이미지', async files => {
        list.inert = true;
        const added = await add(files);
        list.inert = false;
        if (added.length) done(added);
      });
      list.append(upload);
      more.hidden = true;
      box.body.append(list);
      box.foot.append(more);
      async function load() {
        more.disabled = true;
        try {
          const rows = await images.list(shown, PAGE);
          shown += rows.length;
          list.append(...rows.map((row, i) => {
            const pick = el('button', null, 'image-pick'), picture = el('img');
            pick.type = 'button';
            pick.setAttribute('aria-label', `전에 넣은 이미지 ${shown - rows.length + i + 1}`);
            picture.dataset.image = row.id;
            picture.alt = '';
            pick.append(picture);
            pick.addEventListener('click', () => done([row.id]));
            return pick;
          }));
          more.hidden = rows.length < PAGE;
          void images.show(list, {small:true, onMissing:node => node.closest('.image-pick').remove()});
        } catch { notice.bad('전에 넣은 이미지를 불러오지 못했어요. 새 이미지는 넣을 수 있어요.'); }
        more.disabled = false;
      }
      box.open();
      void load();
    });
  }
  return {add, choose};
}
