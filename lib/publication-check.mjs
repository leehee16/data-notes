const NOTES = new Set(['note','essay','memo']);

export const PUBLICATION_ERRORS = {
  data_as_of_required: {field:'data_as_of', code:'data_as_of_required',
    message:'데이터 기준일(data_as_of)이 필요합니다. 예: 2026-12-18'},
  data_as_of_invalid: {field:'data_as_of', code:'data_as_of_invalid',
    message:'데이터 기준일(data_as_of)은 YYYY-MM-DD 형식의 실제 날짜여야 합니다.'},
  sources_required: {field:'sources', code:'sources_required',
    message:'출처(sources)가 필요합니다. 최소 1개를 적어 주세요.'},
};

export function publicationMetadata(input = {}) {
  const kind = String(input.kind ?? '').trim().toLowerCase();
  const rawSources = input.sources;
  const sources = (Array.isArray(rawSources) ? rawSources : [rawSources])
    .flatMap(s => typeof s === 'string' && s.trim() ? [s.trim()] : []);
  return {kind:NOTES.has(kind) ? kind : 'data', data_as_of:input.data_as_of, sources};
}

export function validatePublication(input, {legacy = false} = {}) {
  const meta = publicationMetadata(input);
  if (legacy || NOTES.has(meta.kind)) return [];
  const errors = [];
  if (meta.data_as_of == null || meta.data_as_of === '') errors.push(PUBLICATION_ERRORS.data_as_of_required);
  else if (typeof meta.data_as_of !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(meta.data_as_of)
    || !isCalendarDate(meta.data_as_of)) errors.push(PUBLICATION_ERRORS.data_as_of_invalid);
  if (!meta.sources.length) errors.push(PUBLICATION_ERRORS.sources_required);
  return errors;
}
function isCalendarDate(value) {
  const instant = new Date(value + 'T00:00:00Z');
  return Number.isFinite(instant.valueOf()) && instant.toISOString().slice(0,10) === value;
}
