import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bindClipboardComposer} from '../admin/clipboard-composer.js';

function fixture() {
  const el=()=>({events:new Map(),addEventListener(type,listen){this.events.set(type,listen)}});
  const form=el(), field=el(), send=el(), retry=el(), message={dataset:{}};
  let refreshed=0;
  const writes=[];
  field.value='';
  field.setRangeText=(text,start,end)=>{
    field.value=field.value.slice(0,start)+text+field.value.slice(end);
    field.selectionStart=field.selectionEnd=start+text.length;
  };
  function event(extra={}){return {preventDefault(){},...extra}}
  const enter=()=>field.events.get('keydown')(event({key:'Enter',isComposing:false,shiftKey:false}));
  form.requestSubmit=()=>form.events.get('submit')(event());
  const paste=text=>{
    field.selectionStart=field.selectionEnd=field.value.length;
    field.events.get('paste')(event({clipboardData:{getData:()=>text}}));
  };
  const binding=bindClipboardComposer({form,field,send,retry,message,onSaved(){refreshed++},
    insert(content,signal){return new Promise((resolve,reject)=>writes.push({content,signal,resolve,reject}))}
  });
  const wait=()=>new Promise(resolve=>setImmediate(resolve));
  return {field,send,retry,message,writes,paste,enter,wait,binding,
    retryPrevious:()=>retry.events.get('click')(),
    values:()=>writes.map(x=>x.content), refreshed:()=>refreshed};
}

test('a second paste during save remains separate and Enter sends only that draft',async()=>{
  const f=fixture();
  f.paste('AAA');
  f.paste('BBB');
  assert.deepEqual(f.values(),['AAA']);
  assert.equal(f.field.value,'BBB');
  f.writes[0].resolve();
  await f.wait();
  assert.equal(f.field.value,'BBB');
  f.enter();
  assert.deepEqual(f.values(),['AAA','BBB']);
  f.writes[1].resolve();
  await f.wait();
  assert.equal(f.field.value,'');
  assert.equal(f.refreshed(),2);
});

test('an earlier failure can be retried without modifying or sending the newer draft',async()=>{
  const f=fixture();
  f.paste('AAA');f.paste('BBB');
  f.writes[0].reject(Error('offline'));await f.wait();
  assert.equal(f.field.value,'BBB');
  assert.equal(f.send.disabled,true);
  assert.equal(f.retry.hidden,false);
  f.enter();assert.deepEqual(f.values(),['AAA']);
  f.retryPrevious();assert.deepEqual(f.values(),['AAA','AAA']);
  f.writes[1].reject(Error('still offline'));await f.wait();
  assert.equal(f.retry.hidden,false);
  assert.equal(f.field.value,'BBB');
  f.retryPrevious();f.writes[2].resolve();await f.wait();
  assert.equal(f.retry.hidden,true);
  assert.equal(f.field.value,'BBB');
  f.enter();
  assert.deepEqual(f.values(),['AAA','AAA','AAA','BBB']);
  f.writes[3].resolve();await f.wait();
  assert.equal(f.refreshed(),2);
});

test('a failed submission is restored when there is no newer input',async()=>{
  const f=fixture();
  f.paste('AAA');f.writes[0].reject(Error('offline'));await f.wait();
  assert.equal(f.field.value,'AAA');
  assert.equal(f.send.disabled,false);
  assert.equal(f.retry.hidden,true);
});

test('identical consecutive inputs are still separate user submissions',async()=>{
  const f=fixture();
  f.paste('AAA');f.paste('AAA');
  f.writes[0].resolve();await f.wait();
  f.enter();assert.deepEqual(f.values(),['AAA','AAA']);
});

test('oversize input stays editable and disposing aborts an active write',()=>{
  const f=fixture();
  f.paste('가'.repeat(12000));
  assert.equal(f.writes.length,0);
  assert.equal(f.field.value.length,12000);
  f.field.value='';f.paste('AAA');
  const signal=f.writes[0].signal;
  f.binding.dispose();
  assert.equal(signal.aborted,true);
});
