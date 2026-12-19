// Adapters own discovery and provider-specific lookups. The queue never enumerates carriers.
export async function processParcel(job, adapters){
 const incomplete={p_kind:'incomplete',p_matches:[]};
 if(job.state==='tracking'){
  const selected=job.candidates.find(item=>item.key===job.selected_key);
  if(!selected||!adapters.track)return incomplete;
  try{
   const x=await adapters.track(job.number,selected);
   if(!x||x.status!=='match'||x.match?.key!==selected.key||!x.match.events?.length)return incomplete;
   if(x.match.observedAt && selected.observedAt && x.match.observedAt < selected.observedAt)return incomplete;
   const events=[...new Map([...(selected.events??[]),...x.match.events].map(event=>[JSON.stringify([event.at,event.status,event.detail]),event])).values()].sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,60);
   return {p_kind:x.match.delivered===true?'delivered':['returned','cancelled'].includes(x.match.status)?'closed':'tracking_update',p_matches:[{...x.match,events}]};
  }catch{return incomplete;}
 }
 try{
  const result=await adapters.discover(job.number,job.carrier_hint);
  if(result.status==='unsupported')return {p_kind:'unsupported',p_matches:[]};
  if(result.status==='none')return {p_kind:'round',p_matches:[]};
  if(result.status!=='match'||!result.matches?.length)return incomplete;
  const distinct=[...new Map(result.matches.filter(hit=>hit.key&&hit.label&&hit.events?.length).map(hit=>[hit.key,hit])).values()];
  return distinct.length===result.matches.length?{p_kind:'round',p_matches:distinct}:incomplete;
 }catch{return incomplete;}
}
export async function runParcelJob(db,adapters){
 const {data,error}=await db.rpc('parcel_claim');
 if(error)throw error;
 const job=data?.[0];if(!job)return false;
 const result=await processParcel(job,adapters);
 const finish=await db.rpc('parcel_finish',{p_id:job.id,p_lease:job.lease,...result});
 if(finish.error)throw finish.error;
 return finish.data===true;
}
