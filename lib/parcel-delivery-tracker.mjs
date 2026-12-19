const ids = new Map(Object.entries({
  '04': 'kr.cjlogistics', '05': 'kr.hanjin', '08': 'kr.lotte',
  '06': 'kr.logen', '01': 'kr.epost',
}));

const query = `query Parcel($carrierId: ID!, $trackingNumber: String!) {
  track(carrierId: $carrierId, trackingNumber: $trackingNumber) {
    trackingNumber
    lastEvent { time status { code name } }
    events(last: 10) { edges { node { time status { code name } } } }
  }
}`;

export function createDeliveryTracker({ clientId, clientSecret, fetcher = fetch } = {}) {
  if (!clientId?.trim() || !clientSecret?.trim()) throw new Error('Missing Delivery Tracker credentials');
  const authorization = `TRACKQL-API-KEY ${clientId.trim()}:${clientSecret.trim()}`;
  async function lookup(number, id, label) {
    const response = await fetcher('https://apis.tracker.delivery/graphql', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables: { carrierId: id, trackingNumber: number } }),
    });
    if (!response.ok) return { status: 'incomplete' };
    const payload = await response.json();
    if (payload?.errors?.length) {
      const [error] = payload.errors;
      return { status: payload.errors.length === 1 && payload.data?.track === null &&
        error?.extensions?.code === 'NOT_FOUND' && error.path?.[0] === 'track' ? 'none' : 'incomplete' };
    }
    if (payload?.data?.track === null) return { status: 'none' };
    const track = payload?.data?.track;
    if (track?.trackingNumber !== number) return { status: 'incomplete' };
    const nodes = [...(track.events?.edges ?? []).map(edge => edge?.node), track.lastEvent];
    const events = nodes.flatMap(node => {
      const at = Date.parse(node?.time);
      if (!Number.isFinite(at) || typeof node?.status?.code !== 'string' || !node.status.code) return [];
      const status = typeof node.status.name === 'string' && node.status.name.trim() ?
        node.status.name.trim().slice(0, 80) : node.status.code.slice(0, 80);
      return [{ at: new Date(at).toISOString(), status }];
    });
    if (!events.length) return { status: 'incomplete' };
    return { status: 'match', matches: [{
      key: id, label, delivered: track.lastEvent?.status?.code === 'DELIVERED',
      events: [...new Map(events.map(event => [JSON.stringify(event), event])).values()],
    }] };
  }
  return {
    domestic(number, carrier) {
      const id = ids.get(carrier.code);
      return id ? lookup(number, id, carrier.name) : { status: 'incomplete' };
    },
    async track(number, selected) {
      if (![...ids.values()].includes(selected.key)) return { status: 'incomplete' };
      const result = await lookup(number, selected.key, selected.label);
      return result.status === 'match' ? { status: 'match', match: result.matches[0] } : result;
    },
  };
}
