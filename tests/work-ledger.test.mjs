import test from 'node:test';
import assert from 'node:assert/strict';
import { readWorkLedger } from '../lib/work-ledger.mjs';

const owner='12345678-aaaa-4bbb-8ccc-123456789abc';
const other='12345678-aaaa-4bbb-8ccc-123456789abe';
const source='abcd1234-aaaa-4bbb-8ccc-123456789abc';
const settings=async () => ({url:'https://test.supabase.co',publishable_key:'sb_publishable_example'});
const env={WORK_LEDGER_OWNER_ID:owner,WORK_LEDGER_NOTION_DATA_SOURCE_ID:source,WORK_LEDGER_NOTION_TOKEN:'example-server-only'};
const request=token => new Request('https://dashboard.example/api/work-ledger/', token ? {headers:{Authorization:'Bearer '+token}} : {});
const page=(stage,assignee,verified) => {
  const rich = plain_text => [{plain_text}];
  return {object:'page',url:'https://www.notion.so/work-row',properties:{
    '이름':{title:rich('작업 기록')},'작업 ID':{rich_text:rich('WORK-101')},
    '단계':{select:{name:stage}},'다음 담당':{select:{name:assignee}},
    '단계 변경 시각':{date:{start:'2026-12-18T10:00:00+09:00'}},
    '검증 시각':{date:verified?{start:'2026-12-18T11:00:00+09:00'}:null},
    '리뷰 링크':{url:'https://review.example/one'},
    '운영 링크':{url:'https://production.example/one'},
    '검증 링크':{url:'javascript:invalid'},
    '원장 비공개 메모':{rich_text:rich('not for the client')},
  }};
};
test('does no upstream work for an anonymous request',async () => {
  const r=await readWorkLedger(request(),{settings,env,fetcher:()=>assert.fail('upstream called')});
  assert.equal(r.status,401);
  assert.match(r.headers.get('cache-control'),/private, no-store/);
});
test('does not call Notion for invalid tokens, non-admins, other admins, or absent owner config',async () => {
  for (const [payload,config,status] of [
    [null,env,401],
    [{id:owner,user_metadata:{blog_admin:true}},env,403],
    [{id:other,app_metadata:{blog_admin:true}},env,403],
    [{id:owner,app_metadata:{blog_admin:true}},{...env,WORK_LEDGER_OWNER_ID:undefined},503],
  ]) {
    const seen=[];
    const r=await readWorkLedger(request('example.jwt.token'),{settings,env:config,fetcher:async url=>{
      seen.push(url.hostname);
      return payload ? Response.json(payload) : new Response(null,{status:401});
    }});
    assert.equal(r.status,status);
    assert.deepEqual(seen,['test.supabase.co']);
  }
});
test('queries two restricted groups, verifies owner upstream, and projects only safe row fields',async () => {
  const calls=[];
  const r=await readWorkLedger(request('example.jwt.token'),{settings,env,fetcher:async (url,init)=>{
    calls.push(url.hostname);
    if (url.hostname === 'test.supabase.co') {
      assert.equal(url.pathname,'/auth/v1/user');
      assert.equal(init.headers.Authorization,'Bearer example.jwt.token');
      return Response.json({id:owner,app_metadata:{blog_admin:true}});
    }
    assert.equal(url.hostname,'api.notion.com');
    assert.equal(url.pathname,'/v1/data_sources/'+source+'/query');
    assert.equal(init.headers.Authorization,'Bearer example-server-only');
    assert(!init.headers.Authorization.includes('example.jwt.token'));
    assert.equal(init.headers['Notion-Version'],'2026-12-01');
    assert.equal(init.cache,'no-store');
    assert.equal(init.redirect,'error');
    const query=JSON.parse(init.body);
    assert.equal(query.page_size,5);
    if (query.sorts[0].property === '단계 변경 시각') {
      assert.deepEqual(query.filter.and[0],{property:'다음 담당',select:{equals:'호진'}});
      return Response.json({results:[page('리뷰 확인','호진',true),page('제외','호진',true),page('작업 중','닷',false)]});
    }
    assert.equal(query.sorts[0].property,'검증 시각');
    assert.deepEqual(query.filter.and[0],{property:'검증 시각',date:{is_not_empty:true}});
    return Response.json({results:[page('완료','닷',true),page('완료','닷',false)]});
  }});
  assert.equal(r.status,200);
  assert.match(r.headers.get('cache-control'),/no-store/);
  assert.deepEqual(calls,['test.supabase.co','api.notion.com','api.notion.com']);
  const raw=await r.text();
  assert.doesNotMatch(raw,/example-server-only|example\.jwt\.token|not for the client|javascript:/);
  const payload=JSON.parse(raw);
  assert.equal(payload.needsReview.length,1);
  assert.equal(payload.recentlyVerified.length,1);
  assert.equal(payload.needsReview[0].ledgerUrl,'https://www.notion.so/work-row');
  assert.equal(payload.recentlyVerified[0].stage,'완료');
});
test('upstream failure does not disclose its response body',async () => {
  const r=await readWorkLedger(request('example.jwt.token'),{settings,env,fetcher:async url=>
    url.hostname === 'test.supabase.co' ? Response.json({id:owner,app_metadata:{blog_admin:true}})
      : new Response('internal response detail',{status:403})
  });
  assert.equal(r.status,503);
  assert.deepEqual(await r.json(),{error:'ledger_unavailable'});
});
