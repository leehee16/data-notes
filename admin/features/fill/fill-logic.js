// 화면에 보일 글과 고른 것의 계산. 무엇이 있는지는 모두 창구가 보낸 것(칸, 답, 점검)에서 온다.
const time = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', dateStyle:'medium', timeStyle:'short', hour12:false});
const day = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', dateStyle:'medium'});
export const dayText = at => at ? day.format(new Date(at)) : '';

export const blank = value => value === null || value === undefined || value === '';

export function valueText(value, type = '') {
  if (blank(value)) return '—';
  if (type.startsWith('timestamp')) return time.format(new Date(value));
  if (typeof value === 'number') return value.toLocaleString('ko-KR', {maximumFractionDigits:20});
  if (typeof value === 'boolean') return value ? '예' : '아니요';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

// 줄에 보일 칸. 답을 고르는 칸은 버튼으로 따로 보이고, 적은 때는 적었을 때만 보인다
export const facts = (columns, cells) => columns.filter(column => !column.ask && !(column.when && blank(cells[column.name])))
  .map(column => ({label:column.label, text:valueText(cells[column.name], column.type), blank:blank(cells[column.name]), by:column.by && cells[column.by]}));

// 이미 직접 고른 답을 다시 누르면 비운다. 남이 정한 답을 누르면 직접 정한 것이 된다
export const nextAnswer = (ask, picked) => ask.value === picked && ask.by === '직접' ? null : picked;

export const emptyChoice = () => ({ask:null, blank:null, check:null, values:{}});
const askKey = ({kind, by}) => JSON.stringify([kind, by]);
const valueKey = ({table, column}) => table + '.' + column;

export function request(choice) {
  return {
    ...(choice.ask ? {ask:choice.ask} : {}), ...(choice.blank ? {blank:choice.blank} : {}), ...(choice.check ? {check:choice.check} : {}),
    ...(Object.keys(choice.values).length ? {values:Object.values(choice.values)} : {}),
  };
}

// 필터 판. 하나도 없는 것은 지금 고른 것이 아니면 보이지 않는다. change(다음 고른 것)
export function filterGroups(facets, choice, change) {
  const shown = (options, picked) => options.filter(option => option.count || option.value === picked)
    .map(option => ({value:option.value, label:`${option.label} ${option.count.toLocaleString('ko-KR')}`, pressed:option.value === picked}));
  const toggle = (picked, value) => picked === value ? null : value;
  const asked = facets.asked.map(item => ({value:askKey(item), label:`${item.kind} · ${item.by ?? '답할 것'}`, count:item.count}));
  const askPicked = choice.ask && askKey(choice.ask);
  return [
    {label:'검토', options:shown(asked, askPicked), active:choice.ask, onPick:value => {
      const next = toggle(askPicked, value);
      const [kind, by] = next ? JSON.parse(next) : [];
      change({...choice, ask:next && {kind, by}});
    }},
    {label:'빈 칸', options:shown(facets.blank.map(item => ({value:item.column, label:item.label, count:item.count})), choice.blank), active:choice.blank,
      onPick:value => change({...choice, blank:toggle(choice.blank, value)})},
    {label:'걸린 점검', options:shown(facets.checks.map(item => ({value:item.check, label:item.check, count:item.count})), choice.check), active:choice.check,
      onPick:value => change({...choice, check:toggle(choice.check, value)})},
    ...facets.values.map(group => {
      const key = valueKey(group), picked = choice.values[key]?.value;
      return {label:group.label, options:shown(group.options.map(option => ({...option, label:option.value})), picked), active:picked, onPick:value => {
        const {[key]:_, ...rest} = choice.values;
        change({...choice, values:picked === value ? rest : {...rest, [key]:{table:group.table, column:group.column, value}}});
      }};
    }),
  ].filter(group => group.options.length);
}

// 점검 이름마다 묶기. 온 순서를 지킨다
export function byCheck(problems) {
  const groups = new Map();
  for (const problem of problems) groups.set(problem.check, [...groups.get(problem.check) ?? [], problem]);
  return [...groups];
}
