import assert from 'node:assert/strict';
import test from 'node:test';
import {listMessages, sendMessage, messageRecipients} from '../supabase/functions/mcp/messages.ts';
import {Refusal} from '../supabase/functions/mcp/posts.ts';

test('발신자와 작업공간은 받지 않고 같은 요청 번호를 그대로 전달한다', async () => {
  const calls = [];
  const db = {rpc(name, args) { calls.push([name,args]); return {data:'id'}; }};
  const input = {recipient:'b',body:'답장',request_id:crypto.randomUUID(),sender:'c',owner:'c'};
  for (let n=0; n<2; n++) assert.equal(await sendMessage(db,input),'id');
  assert.deepEqual(calls[0],['send_message',{p_recipient:'b',p_body:'답장',p_request_id:input.request_id}]);
  assert.deepEqual(calls[0],calls[1]);
});

test('목록은 커서와 원문 번호만 넘기고 읽음을 변경하지 않는다', async () => {
  const calls = [];
  const db = {rpc(name,args) { calls.push([name,args]); return {data:[]}; }};
  await messageRecipients(db);
  await listMessages(db,{box:'received',limit:10,before:'cursor',recipient:'other'});
  await listMessages(db,{box:'sent',limit:1,id:'id'});
  assert.deepEqual(calls,[
    ['message_recipients',{}],
    ['list_messages',{p_box:'received',p_limit:10,p_before:'cursor',p_id:null}],
    ['list_messages',{p_box:'sent',p_limit:1,p_before:null,p_id:'id'}],
  ]);
});

test('권한 거부와 요청 충돌에서 SQL 상세를 노출하지 않는다', async () => {
  for (const code of ['42501','22023']) {
    const db = {rpc:() => ({error:{code,message:'private'}})};
    await assert.rejects(sendMessage(db,{}), e => e instanceof Refusal && !e.message.includes('private'));
  }
});
