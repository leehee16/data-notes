const codePattern = /^[a-z][a-z0-9_-]{0,39}$/;
const stages = new Map(Object.entries({
  unknown: '상태 미확인', accepted: '접수', picked_up: '집화 완료',
  at_origin_terminal: '출발지 터미널', linehaul: '간선 이동 중',
  at_destination_terminal: '도착지 터미널', out_for_delivery: '배달 중',
  delivered: '배송 완료', returned: '반송', cancelled: '취소', exception: '배송 이상',
}));
const normalized = (number) => typeof number === 'string' && /^[A-Z0-9]{8,20}$/.test(number) && /[0-9]/.test(number) && !/^P[0-9]+$/.test(number);
const instant = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(value)
  && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const dateOnly = (value) => {
  const date = typeof value === 'string' ? /^\d{4}-\d{2}-\d{2}(?=$|[ T])/.exec(value)?.[0] : null;
  if (!date) return null;
  const parsed = new Date(date);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date ? date : null;
};
const waiting = { status: 'incomplete' };
const absent = { status: 'none' };
const unsupported = { status: 'unsupported' };

// Only carry provider identity, observation time, and normalized shipment stages.
// Buyer names, delivery locations, phone and raw upstream messages never enter the DB.
function mapMatch(data, number, requestedCarrier) {
  const carrier = data?.carrier?.code;
  if (data?.tracking_number !== number || typeof carrier !== 'string' || !codePattern.test(carrier)
    || (requestedCarrier && carrier !== requestedCarrier) || !stages.has(data?.status?.code)) return null;
  const observedAt = instant(data.as_of);
  if (!observedAt || data.stale === true || !Array.isArray(data.events)) return null;
  const label = typeof data.carrier.name === 'string' && /^[\p{L}\p{N} .()&+/-]{1,70}$/u.test(data.carrier.name)
    ? data.carrier.name : carrier;
  const events = [...new Map(data.events.slice(-100).flatMap((item) => {
    const status = stages.get(item?.stage);
    if (!status) return [];
    const at = item.time_precision === 'exact' ? instant(item.occurred_at) :
      item.time_precision === 'date_only' ? dateOnly(item.occurred_at_raw) : null;
    const event = { at, status };
    return [[JSON.stringify(event), event]];
  })).values()].reverse().slice(0, 30);
  if (!events.length) return null;
  const status = data.status.code;
  return { key: 'taekbae:' + carrier, label, status, observedAt, delivered: status === 'delivered', events };
}

export function createTaekbae({ apiKey, fetcher = fetch } = {}) {
  if (!apiKey?.trim()) throw new Error('Missing Taekbae API key');
  const headers = { authorization: 'Bearer ' + apiKey.trim(), accept: 'application/json' };

  async function lookup(number, carrier) {
    if (!normalized(number)) return unsupported;
    try {
      const url = new URL('https://taekbae.net/v1/tracking/' + encodeURIComponent(number));
      if (carrier) url.searchParams.set('carrier', carrier);
      const response = await fetcher(url, { headers, redirect: 'error', signal: AbortSignal.timeout(18000) });
      const data = await response.json();
      if (response.ok) {
        const match = mapMatch(data, number, carrier);
        return match ? { status: 'match', match } : waiting;
      }
      if (response.status === 404 && data?.code === 'tracking_number_not_found') return absent;
      if (!carrier && response.status === 422 && data?.code === 'carrier_not_detected') {
        const codes = [...new Set((Array.isArray(data.candidates) ? data.candidates : [])
          .map(choice => choice?.code).filter(code => typeof code === 'string' && codePattern.test(code)))];
        return codes.length && codes.length <= 30 ? { status: 'candidates', codes } : waiting;
      }
      return waiting;
    } catch { return waiting; }
  }

  return {
    async discover(number, carrier) {
      if (carrier != null && (typeof carrier !== 'string' || !codePattern.test(carrier))) return unsupported;
      const result = await lookup(number, carrier);
      if (result.status === 'match') return { status: 'match', matches: [result.match] };
      if (result.status !== 'candidates') return result;
      // Only probe provider-supplied candidates after auto-detect needs a fallback.
      // A bounded batch avoids re-running a hard-coded list on normal registrations.
      try {
        const response = await fetcher('https://taekbae.net/v1/tracking:batch', {
          method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
          redirect: 'error', signal: AbortSignal.timeout(35000),
          body: JSON.stringify({ items: result.codes.map(carrier => ({ tracking_number: number, carrier })) }),
        });
        if (!response.ok) return waiting;
        const body = await response.json();
        if (!Array.isArray(body.results) || body.results.length !== result.codes.length) return waiting;
        const matches = [];
        let incomplete = false;
        for (const [i, item] of body.results.entries()) {
          const carrier = result.codes[i];
          if (item?.status && typeof item.status === 'object') {
            const hit = mapMatch(item, number, carrier);
            if (hit) matches.push(hit);
            else incomplete = true;
          } else if (!(item?.status === 404 && item.code === 'tracking_number_not_found')) {
            incomplete = true;
          }
        }
        if (matches.length > 1 || (!incomplete && matches.length)) return { status: 'match', matches: matches.map(hit=>({...hit,events:hit.events.slice(0,12)})) };
        return incomplete ? waiting : absent;
      } catch { return waiting; }
    },
    track(number, selected) {
      const carrier = selected.key.startsWith('taekbae:') ? selected.key.slice(8) : '';
      return codePattern.test(carrier) ? lookup(number, carrier) : waiting;
    },
  };
}

