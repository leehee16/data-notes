import { autocompletion, closeCompletion } from '@codemirror/autocomplete';
import { basicSetup } from 'codemirror';
import { syntaxTree } from '@codemirror/language';
import { Compartment, EditorState, Prec, StateEffect } from '@codemirror/state';
import { Decoration, EditorView, keymap, MatchDecorator, ViewPlugin, WidgetType } from '@codemirror/view';
import { imagesIn } from './images.js';
import { undo, redo } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import { markdown } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import { GFM } from '@lezer/markdown';
import { popup } from '../app/design/popup.js';
import { blockList, insertion, placeFor } from './features/editor/block-list.js';
import { lineBreak } from './features/editor/line-breaks.js';
import { linkPattern, linkText, titlePattern } from './shared/post/post-link.js';
import { entityKindName, entityRef, entityRefPattern } from './shared/post/entity-ref.js';

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// 쓰는 칸 속의 글 링크와 엔티티 참조: [[글 번호 제목]]과 ((ref:번호))를 지금 이름이 적힌 칩 하나로 보인다. 통째로 지워지고, 커서가 안으로 들어가지 않는다.
const titlesRead = StateEffect.define();
const entitiesRead = StateEffect.define();
class Chip extends WidgetType {
  constructor(text) { super(); this.text = text; }
  eq(other) { return other.text === this.text; }
  toDOM() { return make('span', 'cm-post-link', this.text); }
}
// 코드 안의 글자는 링크도 참조도 아니다(```math 같은 상자도 코드 상자다).
const inCode = (state, pos) => {
  for (let node = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) if (/^(FencedCode|CodeBlock|InlineCode)$/.test(node.name)) return true;
  return false;
};
// reread: 이름을 새로 읽었다는 알림
function chips(match, reread) {
  return ViewPlugin.fromClass(class {
    constructor(view) { this.chips = match.createDeco(view); }
    update(update) {
      const again = update.transactions.some(({effects}) => effects.some(effect => effect.is(reread))) || syntaxTree(update.startState) !== syntaxTree(update.state);
      this.chips = again ? match.createDeco(update.view) : match.updateDeco(update, this.chips);
    }
  }, {decorations:plugin => plugin.chips, provide:plugin => EditorView.atomicRanges.of(view => view.plugin(plugin)?.chips ?? Decoration.none)});
}
const linkChips = titles => chips(new MatchDecorator({regexp:linkPattern('g'),
  decoration:([, id, title]) => Decoration.replace({widget:new Chip(titles.get(id)?.title ?? title)})}), titlesRead);
const refChips = entities => chips(new MatchDecorator({regexp:entityRefPattern('g'),
  decorate:(add, from, to, [, id], view) => { if (!inCode(view.state, from)) add(from, to, Decoration.replace({widget:new Chip(entities.nameOf(id))})); }}), entitiesRead);
// [[ 뒤에 치면 엔티티, 문서, 새 엔티티 등록이 차례로 뜬다. 고르면 [[부터 저절로 닫힌 ]]까지 그것으로 바뀐다. 코드 안에서는 뜨지 않는다.
// register(view, from, to, 적은 글자): 새 엔티티 창을 열고, 만들거나 고른 것을 그 자리에 넣는다
const ENTITY = {name:'엔티티', rank:0}, POST = {name:'문서', rank:1};
const ADD = {name:'등록', rank:2, header:() => make('li', 'cm-completion-divider')}; // 이름 없이 선 하나
const linkList = (titles, entities, register) => context => {
  const typed = context.matchBefore(/\[\[[^\][\n]*$/);
  if (!typed || inCode(context.state, typed.from)) return null;
  const query = typed.text.slice(2);
  const closing = (view, to) => to + /^\]{0,2}/.exec(view.state.sliceDoc(to, to + 2))[0].length;
  const put = insert => (view, _, from, to) => {
    const end = closing(view, to);
    view.dispatch({changes:{from:from - 2, to:end, insert}, selection:{anchor:from - 2 + insert.length}, userEvent:'input.complete'});
  };
  return {from:typed.from + 2, filter:false, options:[
    ...entities.find(query).slice(0, 20).map(entity => ({section:ENTITY, label:entity.name, detail:entityKindName(entity.kind), sub:entities.about(entity, query), apply:put(entityRef(entity.id))})),
    ...titles.find(query).slice(0, 50).map(post => ({section:POST, label:post.title, sub:titles.about(post), apply:put(linkText(post))})),
    ...(query.trim() ? [{section:ADD, label:'+ 새 엔티티 등록: ' + query.trim(), apply:(view, _, from, to) => register(view, from - 2, closing(view, to), query.trim())}] : []),
  ]};
};
const listLook = autocompletion({icons:false, optionClass:option => option.section === ENTITY ? 'cm-entity-option' : '',
  addToOptions:[{position:100, render:option => option.sub ? make('span', 'cm-completion-sub', option.sub) : null}]});
// 제목을 끝까지 적거나 붙여 넣은 [[제목]]은, 커서가 떠나면 그 글의 링크로 바꾼다.
function titlesToLinks(view, titles) {
  const {main} = view.state.selection, changes = [];
  for (const found of view.state.sliceDoc().matchAll(titlePattern('g'))) {
    const from = found.index, to = from + found[0].length, posts = titles.named(found[1]);
    if (posts.length === 1 && (main.to <= from || main.from >= to)) changes.push({from, to, insert:linkText(posts[0])});
  }
  if (changes.length) view.dispatch({changes, userEvent:'input'});
}

// Enter는 새 문단, Shift+Enter는 문단 안 줄바꿈. 나누는 규칙은 features/editor/line-breaks.js.
const breakLine = soft => view => {
  const {state} = view, {main} = state.selection;
  if (view.composing || state.selection.ranges.length > 1) return false;
  const change = lineBreak(state.doc.toString(), main.from, main.to, {soft});
  if (!change) return false;
  view.dispatch({changes:change, selection:{anchor:change.from + change.insert.length}, scrollIntoView:true, userEvent:'input'});
  return true;
};

// images: 글에 넣을 이미지를 고르거나(choose) 올리는(add) 함수. 둘 다 이미지 번호들을 돌려준다.
// titles: 이을 수 있는 글들(features/editor/post-titles.js). entities: 엔티티(features/editor/post-entities.js)
export function mountMarkdownEditor(form, images, titles, entities) {
  const textarea = form.elements.body;
  const label = textarea.closest('label');
  const article = form.querySelector('#preview');
  const heading = article.previousElementSibling;
  const originalPreviewParent = article.parentNode;
  const shell = make('div', 'markdown-compose');
  shell.dataset.mode = 'write';
  const tabs = make('div', 'markdown-compose-tabs');
  const panes = make('div', 'markdown-compose-panes');
  const source = make('section', 'markdown-compose-source');
  const preview = make('section', 'markdown-compose-preview');
  const tools = make('div', 'markdown-compose-tools');
  const host = make('div', 'markdown-compose-editor');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', '글 편집 화면');
  tools.setAttribute('role', 'group');
  tools.setAttribute('aria-label', '마크다운 도구');
  source.setAttribute('aria-label', '마크다운 작성');
  preview.setAttribute('aria-label', '미리보기');

  const button = (parent, text, handler, name) => {
    const result = make('button', 'button', text);
    result.type = 'button';
    if (name) result.setAttribute('aria-label', name);
    result.addEventListener('click', handler);
    parent.append(result);
    return result;
  };
  const open = mode => {
    shell.dataset.mode = mode;
    writeTab.setAttribute('aria-pressed', String(mode === 'write'));
    previewTab.setAttribute('aria-pressed', String(mode === 'preview'));
    if (mode === 'write') view.requestMeasure();
  };
  const writeTab = button(tabs, '작성', () => open('write'));
  const previewTab = button(tabs, '미리보기', () => open('preview'));
  // 밝은 화면에서는 편집기 기본 색(밝은 바탕용)을 그대로 쓴다.
  const theme = new Compartment();
  const themeNow = () => document.documentElement.dataset.theme === 'light' ? [] : oneDark;
  // 이미지는 문장을 가르지 않게 그 줄 바로 아래에 넣는다. 올리는 동안 글을 더 써도 처음 자리를 따라간다.
  const places = new Set();
  async function putImages(at, getting) {
    const place = {at};
    places.add(place);
    const ids = await getting;
    places.delete(place);
    if (!view.dom.isConnected || !ids.length) return;
    const doc = view.state.sliceDoc(), end = view.state.doc.lineAt(Math.min(place.at, doc.length)).to, {from, to} = placeFor(doc, end, end);
    let insert = '';
    for (const id of ids) insert += insertion({kind:'image', text:id}, {before:doc.slice(0, from) + insert, after:id === ids.at(-1) ? doc.slice(to) : ''}).insert;
    view.dispatch({changes:{from, to, insert}, selection:{anchor:from + insert.length}, scrollIntoView:true, userEvent:'input'});
    view.focus();
  }
  function takeImages(event, data, at) {
    const files = imagesIn(data);
    if (!files.length || view.composing) return false;
    event.preventDefault();
    void putImages(at, images.add(files));
    return true;
  }
  // 새 엔티티 창이 열린 동안에는 글을 그대로 둔다. 그만두면 적은 글자와 커서가 남는다.
  const spots = new Set();
  async function register(view, from, to, name) {
    const spot = {from, to};
    spots.add(spot);
    closeCompletion(view);
    const entity = await entities.register(name);
    spots.delete(spot);
    if (!view.dom.isConnected) return;
    view.focus();
    if (!entity || view.state.sliceDoc(spot.from, spot.from + 2) !== '[[') return;
    const insert = entityRef(entity.id);
    view.dispatch({changes:{from:spot.from, to:spot.to, insert}, selection:{anchor:spot.from + insert.length}, userEvent:'input.complete'});
  }
  const lists = [{autocomplete:linkList(titles, entities, register)}]; // 편집기는 목록을 주는 함수가 같은 것인지로 찾으므로 한 번만 만든다
  const extensions = [
    basicSetup, markdown({extensions: GFM}), theme.of(themeNow()), EditorView.lineWrapping,
    EditorView.contentAttributes.of({'aria-label':'마크다운 본문',autocapitalize:'sentences',spellcheck:'true'}),
    keymap.of([{key:'Mod-s',run:view => { if (!view.composing) form.requestSubmit(); return true; },preventDefault:true}]),
    // 마크다운의 Enter(목록 이어 쓰기)보다 먼저 보고, 해당 없으면 넘긴다. 글 링크 목록의 Enter는 basicSetup이 앞에 있어 그대로 먼저다.
    Prec.highest(keymap.of([{key:'Enter',run:breakLine(false),shift:breakLine(true)}])),
    EditorView.domEventHandlers({
      paste:event => takeImages(event, event.clipboardData, view.state.selection.main.to),
      drop:event => takeImages(event, event.dataTransfer, view.posAtCoords({x:event.clientX, y:event.clientY}) ?? view.state.selection.main.to),
    }),
    linkChips(titles), refChips(entities), listLook, EditorState.languageData.of(() => lists),
    EditorView.updateListener.of(update => {
      if (update.docChanged || update.selectionSet) queueMicrotask(() => { if (view.dom.isConnected && !view.composing) titlesToLinks(view, titles); });
      if (!update.docChanged) return;
      for (const place of places) place.at = update.changes.mapPos(place.at, 1);
      for (const spot of spots) { spot.from = update.changes.mapPos(spot.from, -1); spot.to = update.changes.mapPos(spot.to, 1); }
      textarea.value = update.state.sliceDoc();
      textarea.dispatchEvent(new Event('input', {bubbles:true}));
    })
  ];
  const view = new EditorView({parent:host, state:EditorState.create({doc:textarea.value,extensions})});
  const onTheme = () => view.dispatch({effects:theme.reconfigure(themeNow())});
  addEventListener('themechange', onTheme);
  const wrap = (before, after, fallback) => {
    if (view.composing) return;
    const {from,to} = view.state.selection.main;
    const selected = view.state.sliceDoc(from,to) || fallback;
    view.dispatch({changes:{from,to,insert:before+selected+after},selection:{anchor:from+before.length,head:from+before.length+selected.length},userEvent:'input'});
    view.focus();
  };
  const prefixLines = prefix => {
    if (view.composing) return;
    const {from,to} = view.state.selection.main;
    const start = view.state.doc.lineAt(from);
    const end = view.state.doc.lineAt(from === to ? to : to-1);
    const changes=[];
    for(let i=start.number;i<=end.number;i++) changes.push({from:view.state.doc.line(i).from,insert:prefix});
    view.dispatch({changes,userEvent:'input'});
    view.focus();
  };
  button(tools,'H2',() => prefixLines('## '),'제목 2');
  button(tools,'굵게',() => wrap('**','**','강조'));
  button(tools,'기울임',() => wrap('*','*','강조'));
  button(tools,'링크',() => wrap('[','](https://)','링크 이름'));
  button(tools,'글 링크',async () => {
    if (view.composing) return;
    const post = await titles.choose();
    if (!post || !view.dom.isConnected) return;
    const {from, to} = view.state.selection.main, insert = linkText(post);
    view.dispatch({changes:{from, to, insert}, selection:{anchor:from + insert.length}, scrollIntoView:true, userEvent:'input'});
    view.focus();
  });
  button(tools,'이미지',() => { if (!view.composing) void putImages(view.state.selection.main.to, images.choose()); });
  button(tools,'목록',() => prefixLines('- '));
  button(tools,'코드',() => wrap('\n```\n','\n```\n','코드'));
  // 글에 넣는 요소: 모양을 보고 고르면 예시가 든 상자가 들어간다. 글을 골라 두었으면 콜아웃과 질문 칸은 그 글을 담는다.
  button(tools,'요소',() => {
    if (view.composing) return;
    const box = popup({title:'요소', className:'block-picker', onClose:() => box.element.remove()});
    const list = make('div','block-list');
    for (const block of blockList) {
      const pick = make('button','block-pick');
      pick.type = 'button';
      pick.innerHTML = `<svg viewBox="0 0 100 54" aria-hidden="true">${block.art}</svg><b>${block.name}</b><small>${block.when}</small>`;
      pick.addEventListener('click',() => {
        const doc = view.state.sliceDoc(), {from,to} = placeFor(doc,view.state.selection.main.from,view.state.selection.main.to);
        const added = insertion(block,{before:doc.slice(0,from),after:doc.slice(to),selected:doc.slice(from,to)});
        box.close();
        view.dispatch({changes:{from,to,insert:added.insert},selection:{anchor:from+added.from,head:from+added.to},scrollIntoView:true,userEvent:'input'});
        view.focus();
      });
      list.append(pick);
    }
    box.body.append(list);
    box.open();
  });
  button(tools,'찾기',() => { view.focus(); openSearchPanel(view); });
  button(tools,'실행 취소',() => { if (!view.composing) { undo(view); view.focus(); } });
  button(tools,'다시 실행',() => { if (!view.composing) { redo(view); view.focus(); } });
  source.append(tools,host);
  preview.append(heading,article);
  panes.append(source,preview);
  shell.append(tabs,panes);
  label.after(shell);
  label.hidden = true;
  open('write');
  return {
    titlesRead() { view.dispatch({effects:titlesRead.of(null)}); titlesToLinks(view, titles); },
    entitiesRead() { view.dispatch({effects:entitiesRead.of(null)}); },
    setBody(body) {
      view.setState(EditorState.create({doc:body,extensions}));
      onTheme();
      open('write');
    },
    destroy() {
      entities.cancel();
      removeEventListener('themechange', onTheme);
      view.destroy();
      originalPreviewParent.append(heading,article);
      shell.remove();
      label.hidden=false;
    }
  };
}
