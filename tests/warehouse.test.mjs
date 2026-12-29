import assert from 'node:assert/strict';
import {test} from 'node:test';
import {askFunction, functionUrl, readFunction} from '../admin/shared/warehouse.js';

const client = token => ({auth:{getSession:async () => ({data:{session:token ? {access_token:token} : null}})}});
const signal = () => new AbortController().signal;

test('hojin-dw 창구: 본문이 있을 때만 Content-Type을 보내고, 오류는 이름이나 까닭으로 알린다', async t => {
  const sent = [];
  let answer = () => Response.json({points:[1]});
  t.mock.method(globalThis, 'fetch', async (url, options) => { sent.push([url, options]); return answer(); });

  assert.deepEqual(await readFunction(client('t'), 'location-path', {signal}), {points:[1]});
  assert.equal(sent[0][0], 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/location-path');
  assert.deepEqual(sent[0][1].headers, {Authorization:'Bearer t'});
  assert.equal('body' in sent[0][1], false);

  await askFunction(client('t'), functionUrl('data-fill'), {signal, body:{op:'read'}});
  assert.equal(sent[1][1].headers['Content-Type'], 'application/json');
  assert.equal(sent[1][1].body, '{"op":"read"}');

  answer = () => Response.json({error:'changed', message:'글'}, {status:409});
  await assert.rejects(readFunction(client('t'), 'location-path', {signal}), {message:'location-path 409'});
  await assert.rejects(askFunction(client('t'), 'u', {signal, body:{}}), {message:'request 409', code:'changed'});
  await assert.rejects(askFunction(client('t'), 'u', {signal, body:{}, message:result => result.message}), {message:'글', code:'changed'});
  answer = () => new Response('x', {status:500});
  await assert.rejects(askFunction(client('t'), 'u', {signal, body:{}}), {message:'request 500', code:'query'});

  const before = sent.length;
  await assert.rejects(askFunction(client(), 'u', {signal, body:{}}), {code:'auth'});
  await assert.rejects(readFunction(client(), 'timeline', {signal, missing:'session'}), {message:'session'});
  assert.equal(sent.length, before);
});
