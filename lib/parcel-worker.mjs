export const domesticCarriers=Object.freeze([
 {code:'04',name:'CJ대한통운'},{code:'05',name:'한진'},{code:'08',name:'롯데글로벌로지스'},
 {code:'06',name:'로젠'},{code:'01',name:'우체국'},
]);
export function normalizeNumber(input){
 const value=input.trim().replace(/[ -]/g,'').toUpperCase();
 if(!/^[A-Z0-9]{6,36}$/.test(value)||/^P[0-9]+$/.test(value))throw new Error('Enter a tracking or cargo number');
 return value;
}
// Each configured adapter returns {status:'none'} OR {status:'match',matches:[...]}
// only when the provider authoritatively responded. Timeout/quota/pending => incomplete.
// A match needs an actual scan, not merely a registration response. Join providers only
// when an adapter returns a verified shared identifier as identity; labels are not identity.
export async function processParcel(job, adapters){
 const matches=new Map();
 const incomplete={p_kind:'incomplete',p_matches:[]};
 if(job.state==='tracking'){
  const selected=job.candidates.find(item=>item.key===job.selected_key);
  if(!selected||!adapters.track)return incomplete;
  try{
   const x=await adapters.track(job.number,selected);
   if(!x||x.status!=='match'||x.match?.key!==selected.key||!x.match.events?.length)return incomplete;
   const events=[...new Map([...(selected.events??[]),...x.match.events].map(event=>[JSON.stringify([event.at,event.status,event.detail]),event])).values()].sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,60);
   return {p_kind:x.match.delivered===true?'delivered':'tracking_update',p_matches:[{...x.match,events}]};
  }catch{return incomplete;}
 }
 const lane=domesticCarriers.map(carrier=>()=>adapters.domestic?.(job.number,carrier));
 if(adapters.customsEligible?.(job.number))lane.push(()=>adapters.customs?.(job.number));
 let complete=true;
 for(const lookup of lane){
  try{
   const result=await lookup();
   if(result?.status==='none')continue;
   if(result?.status!=='match'||!result.matches?.length){complete=false;continue;}
   for(const hit of result.matches){
    if(!hit.key||!hit.label||!hit.events?.length){complete=false;continue;}
    const key=hit.verifiedIdentity||hit.key, prior=matches.get(key);
    const events=[...new Map([...(prior?.events??[]),...hit.events].map(event=>[JSON.stringify([event.at,event.status,event.detail]),event])).values()];
    matches.set(key,{...hit,...prior,key,events});
   }
  }catch{complete=false;}
 }
 return complete?{p_kind:'round',p_matches:[...matches.values()]}:incomplete;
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
