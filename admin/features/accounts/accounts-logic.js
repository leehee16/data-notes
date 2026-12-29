// 계정 관리의 셈. 화면 없이 Node 테스트로 확인한다. 표에는 영어로 적힌 값을 화면의 말로 바꾼다.
const kinds = {person:'사람', agent:'에이전트'};
export const levels = {read:'보기', write:'쓰기', manage:'관리'};
export const kindName = kind => kinds[kind] ?? '';
// 권한 줄들을 메뉴 순서대로 [메뉴 이름, 누구 자료, 권한]
export function accessRows(access, features) {
  const byArea = new Map(access.map(row => [row.area, row]));
  return features.filter(({key}) => byArea.has(key)).map(({key, label}) => [label, byArea.get(key).owner, levels[byArea.get(key).access] ?? '']);
}
// 에이전트에게 고를 수 있는 메뉴를 메뉴 순서대로. value는 지금 권한(꺼짐은 ''), choices는 [[값, 화면의 말]]
export function menuRows(access, areas, features) {
  const now = new Map(access.map(row => [row.area, row.access]));
  const rules = new Map(areas.map(rule => [rule.key, rule]));
  return features.filter(({key}) => rules.get(key)?.available_to === 'everyone').map(({key, label}) => ({area:key, label, value:now.get(key) ?? '',
    choices:[['', '꺼짐'], ['read', levels.read], ...rules.get(key).top_access === 'write' ? [['write', levels.write]] : []]}));
}
// MCP 도구를 줄로. needs는 '글 쓰기'처럼 메뉴 이름과 권한, on은 이 계정에 켜져 있는지
export function toolRows(tools, turned, account, features) {
  const labels = new Map(features.map(({key, label}) => [key, label]));
  const own = new Set(turned.filter(row => row.account === account).map(row => row.tool));
  return tools.map(({name, title, area, needs}) => ({name, title, needs:`${labels.get(area) ?? area} ${levels[needs] ?? ''}`, on:own.has(name)}));
}
export function addProblem({error}) {
  if (error === 'exists') return '이미 있는 이메일이에요.';
  if (error === 'input') return '이름과 이메일을 확인해 주세요.';
  if (error === 'auth') return '로그인이 풀렸어요. 다시 로그인해 주세요.';
  return '추가하지 못했어요. 다시 눌러 주세요.';
}
export function passwordProblem({error, least}) {
  if (error === 'weak') return least ? `${least}자 이상으로 적어 주세요.` : '더 길고 어려운 비밀번호로 적어 주세요.';
  if (error === 'auth') return '로그인이 풀렸어요. 다시 로그인해 주세요.';
  if (error === 'not allowed') return '이 계정의 비밀번호는 여기서 정할 수 없어요.';
  return '저장하지 못했어요. 다시 눌러 주세요.';
}
