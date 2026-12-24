import { basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { undo, redo } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import { markdown } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import { GFM } from '@lezer/markdown';
import { newAskName } from './features/editor/comment-logic.js';

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function mountMarkdownEditor(form) {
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
  const extensions = [
    basicSetup, markdown({extensions: GFM}), oneDark, EditorView.lineWrapping,
    EditorView.contentAttributes.of({'aria-label':'마크다운 본문',autocapitalize:'sentences',spellcheck:'true'}),
    keymap.of([{key:'Mod-s',run:view => { if (!view.composing) form.requestSubmit(); return true; },preventDefault:true}]),
    EditorView.updateListener.of(update => {
      if (!update.docChanged) return;
      textarea.value = update.state.sliceDoc();
      textarea.dispatchEvent(new Event('input', {bubbles:true}));
    })
  ];
  const view = new EditorView({parent:host, state:EditorState.create({doc:textarea.value,extensions})});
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
  button(tools,'목록',() => prefixLines('- '));
  button(tools,'코드',() => wrap('\n```\n','\n```\n','코드'));
  // 질문 칸은 혼자 한 문단이어야 해서 앞뒤로 한 줄씩 비운다. 고른 글이 있으면 그 글이 질문이 된다.
  button(tools,'질문 칸',() => {
    const {from,to} = view.state.selection.main;
    const head = view.state.sliceDoc(0,from), tail = view.state.sliceDoc(to);
    wrap((!head.trim() || head.endsWith('\n\n') ? '' : head.endsWith('\n') ? '\n' : '\n\n')+'```ask '+newAskName()+'\n',
      '\n```'+(tail.startsWith('\n\n') ? '' : tail.startsWith('\n') ? '\n' : '\n\n'),'어떻게 생각하세요?');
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
    setBody(body) {
      view.setState(EditorState.create({doc:body,extensions}));
      open('write');
    },
    destroy() {
      view.destroy();
      originalPreviewParent.append(heading,article);
      shell.remove();
      label.hidden=false;
    }
  };
}
