// Reads pipeline jobs of every source for the collection list.
// Inventory, each job's newest run and each source's last report. The newest run is
// read per job so a frequent job cannot push a daily one out of a shared page.
export async function readPipelineStatus(client, owner, signal) {
  const [inventory, sources] = await Promise.all([
    client.from('pipeline_inventory').select('source_id,workflow_id,name,active,expected_every_minutes')
      .eq('owner_id',owner).eq('present',true).order('name').order('source_id').order('workflow_id').limit(100).abortSignal(signal),
    client.from('pipeline_sync_sources').select('source_id,last_seen_at').eq('owner_id',owner).limit(100).abortSignal(signal),
  ]);
  if (inventory.error) throw inventory.error;
  if (sources.error) throw sources.error;
  const rows = inventory.data ?? [];
  const history = row => client.from('pipeline_run_history')
    .select('status,started_at,stopped_at').eq('owner_id',owner).eq('source_id',row.source_id).eq('workflow_id',row.workflow_id);
  // 작업마다 최근 실행 하나와 마지막 성공 하나를 함께 읽는다.
  const runs = await Promise.all(rows.map(row => Promise.all([
    history(row).order('started_at',{ascending:false,nullsFirst:false}).limit(1).abortSignal(signal),
    history(row).eq('status','success').order('started_at',{ascending:false,nullsFirst:false}).limit(1).abortSignal(signal),
  ])));
  const latest = new Map(), lastSuccess = new Map();
  runs.forEach(([result, success], index) => {
    if (result.error) throw result.error;
    if (success.error) throw success.error;
    const key = rows[index].source_id + '\u0000' + rows[index].workflow_id;
    if (result.data?.[0]) latest.set(key, result.data[0]);
    if (success.data?.[0]) lastSuccess.set(key, success.data[0]);
  });
  return {inventory:rows, latest, lastSuccess, syncSources:sources.data ?? []};
}
