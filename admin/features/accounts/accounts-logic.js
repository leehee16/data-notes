// 계정 관리의 셈. 화면 없이 Node 테스트로 확인한다. 표에는 영어로 적힌 값을 화면의 말로 바꾼다.
const kinds = {person:'사람', agent:'에이전트'};
export const levels = {read:'보기', write:'쓰기', manage:'관리'};
export const kindName = kind => kinds[kind] ?? '';
// 권한 줄들을 메뉴 순서대로 [메뉴 이름, 누구 자료, 권한]
export function accessRows(access, features) {
  const byArea = new Map(access.map(row => [row.area, row]));
  return features.filter(({key}) => byArea.has(key)).map(({key, label}) => [label, byArea.get(key).owner, levels[byArea.get(key).access] ?? '']);
}
export function passwordProblem({error, least}) {
  if (error === 'weak') return least ? `${least}자 이상으로 적어 주세요.` : '더 길고 어려운 비밀번호로 적어 주세요.';
  if (error === 'auth') return '로그인이 풀렸어요. 다시 로그인해 주세요.';
  if (error === 'not allowed') return '이 계정의 비밀번호는 여기서 정할 수 없어요.';
  return '저장하지 못했어요. 다시 눌러 주세요.';
}
