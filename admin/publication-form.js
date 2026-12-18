import {PUBLICATION_ERRORS, publicationMetadata, validatePublication} from './publication-check.mjs';

export function mountPublicationForm(panel, client, getCurrent, canPublish) {
  const at = id => panel.querySelector('#'+id);
  const button = at('publish');
  if (!button) return {loadDraft(){},dispose(){}};
  const output = at('publish-status');
  const region = at('publication-metadata');
  const kind = at('publication-kind');
  const date = at('publication-date');
  const sources = at('publication-sources');
  let mode = 'loading', draft, generation = 0, legacy = false, working = false, metadataReady = false, disposed = false;
  function showFields() {
    const dataPost = kind.value === 'data';
    at('publication-date-field').hidden = !dataPost;
    at('publication-sources-field').hidden = !dataPost;
    date.removeAttribute('aria-invalid');
    sources.removeAttribute('aria-invalid');
  }
  function validation(errors) {
    output.replaceChildren();
    errors.forEach((error,index) => {
      if (index) output.append(document.createElement('br'));
      output.append(error.message);
      const control = error.field === 'data_as_of' ? date : sources;
      control.setAttribute('aria-invalid','true');
      if (index === 0) control.focus();
    });
  }
  function fromRpc(error) {
    if (error?.message !== 'publication_validation' || error?.code !== '22023') return [];
    try {
      const codes = JSON.parse(error.details);
      return Array.isArray(codes) ? codes.map(code => PUBLICATION_ERRORS[code]).filter(e=>e?.field) : [];
    } catch { return []; }
  }
  function currentControl() {
    const row = getCurrent();
    return row?.id === draft?.id ? row : null;
  }
  function syncButton() {
    button.disabled = working || !draft || mode === 'loading' || mode === 'unavailable'
      || (mode === 'checked' && !metadataReady);
  }
  function clearValidation() {
    date.removeAttribute('aria-invalid');
    sources.removeAttribute('aria-invalid');
    output.replaceChildren();
  }
  kind.addEventListener('change', () => {showFields(); clearValidation();});
  for (const field of [date,sources]) field.addEventListener('input',clearValidation);

  async function loadDraft(row) {
    if (disposed) return;
    draft = row;
    const turn = ++generation;
    legacy = false;
    region.hidden = true;
    metadataReady = false;
    kind.value = 'data';
    date.value = '';
    sources.value = '';
    showFields();
    syncButton();
    if (mode !== 'checked' || !row) return;
    if (row.revision) {
      try {
        const {data,error} = await client.from('blog_publications')
          .select('publication_kind,data_as_of,sources').eq('draft_id',row.id).maybeSingle();
        if (error) throw error;
        if (disposed || turn !== generation) return;
        if (data) {
          legacy = data.publication_kind === null;
          kind.value = data.publication_kind ?? 'data';
          date.value = data.data_as_of ?? '';
          sources.value = (data.sources ?? []).join('\n');
        }
      } catch {
        if (!disposed && turn === generation) output.textContent='발행 정보를 읽지 못했습니다. 글을 다시 열어 주세요.';
        return;
      }
    }
    region.hidden = false;
    metadataReady = true;
    showFields();
    syncButton();
  }
  async function probe() {
    try {
      const {data,error} = await client.rpc('blog_publication_check_version');
      if (disposed) return;
      if (data === 1 && !error) mode = 'checked';
      else if (error?.code === 'PGRST202') mode = 'old';
      else throw Error('Unknown publication schema');
      await loadDraft(draft);
    } catch {
      if (disposed) return;
      mode = 'unavailable';
      syncButton();
      output.textContent = '발행 환경을 확인하지 못했습니다. 페이지를 다시 열어 주세요.';
    }
  }
  button.onclick = async () => {
    const row = currentControl();
    if (!row?.revision || !canPublish()) {
      output.textContent = '먼저 현재 내용을 임시저장해 주세요.';
      return;
    }
    if (mode !== 'old' && (mode !== 'checked' || !metadataReady)) return;
    clearValidation();
    const metadata = publicationMetadata({kind:kind.value,data_as_of:date.value,sources:sources.value.split('\n')});
    if (mode === 'checked') {
      const errors = validatePublication(metadata,{legacy});
      if (errors.length) {validation(errors); return;}
    }
    if (!confirm('저장한 버전을 공개 글로 발행할까요?')) return;
    working = true;
    syncButton();
    const turn = generation;
    try {
      const args = {draft:row.id,expected_revision:row.revision};
      const result = mode === 'checked'
        ? await client.rpc('publish_blog_draft_checked',{...args,
          post_kind:metadata.kind,post_data_as_of:metadata.data_as_of,post_sources:metadata.sources})
        : await client.rpc('publish_blog_draft',args);
      if (disposed || turn !== generation || getCurrent() !== row) return;
      if (result.error) {
        const errors = fromRpc(result.error);
        if (errors.length) { validation(errors); return; }
        throw result.error;
      }
      const link = document.createElement('a');
      link.href = new URL('/data-notes/notes/published-' + row.id + '/', location.origin);
      link.textContent = '발행한 글 보기';
      output.replaceChildren(link);
      if (mode === 'checked' && !validatePublication(metadata).length) legacy = false;
    } catch {
      if (!disposed && turn === generation && getCurrent() === row) output.textContent = '발행하지 못했습니다. 저장 버전을 확인해 주세요.';
    } finally {
      working = false;
      if (!disposed) syncButton();
    }
  };
  void probe();
  return {loadDraft,dispose(){disposed=true; generation++;}};
}
