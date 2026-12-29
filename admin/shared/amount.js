// 금액 글자: 원화는 '12,900원', 다른 돈은 '12 USD'. 없거나 0이면 빈 글자.
export function amountLabel(amount, currency) {
  const n = Number(amount);
  if (amount == null || !Number.isFinite(n) || n === 0) return '';
  if (!currency || currency === 'KRW') return n.toLocaleString('ko-KR') + '원';
  return n.toLocaleString('ko-KR') + ' ' + currency;
}
