import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const src = await readFile(new URL('../admin/face-login.js',import.meta.url),'utf8');
const session = await readFile(new URL('../admin/auth-session.js',import.meta.url),'utf8');

function fakeStore() { const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}; }

test('one-time clients share only tab storage; ordinary clients retain the existing key', () => {
 const sessionStorage=fakeStore(),localStorage=fakeStore();
 const api=runInNewContext(session.replaceAll('export ','')+'\n({authOptions,setOneTime,isOneTime,discardLocalAuth})',{sessionStorage,localStorage});
 assert.equal(api.authOptions().storage,localStorage);
 assert.equal(api.authOptions().storageKey,'data-notes-admin');
 api.setOneTime(true);
 assert.equal(api.authOptions().storage,sessionStorage);
 sessionStorage.setItem('data-notes-admin','temp');
 localStorage.setItem('data-notes-admin','regular');
 api.discardLocalAuth(true);
 assert.equal(localStorage.getItem('data-notes-admin'),'regular');
 assert.equal(sessionStorage.getItem('data-notes-admin'),null);
});

function run({owner=true, google=false, oneTime=false, fail=false}={}) {
 const listeners={},blinks=[],dest=[],modes=[],note={},opts=[];
 const mode=fakeStore();
 const eye=i=>({animate:(_,options)=>{blinks.push([i,options.iterations]);return {playState:'running',cancel(){}}}});
 const action=k=>({addEventListener:(n,f)=>{listeners[k+n]=f},disabled:false});
 const left=action('left'),right=action('right'),button=action('google');
 const face={querySelectorAll:()=>[eye(0),eye(1)],querySelector:s=>s.includes('one-time')?left:right};
 const method={href:'',textContent:''};
 const document={body:{dataset:{url:'https://project.supabase.co',key:'sb_publishable_test',callback:'https://hojinlee.com/admin/google/callback/',oneTime:String(oneTime)}},
 querySelector:s=>s==='#login-note'?note:s==='#login-method-link'?method:s==='.login-face'?google?null:face:button,
 querySelectorAll:()=>[left,right,button]};
 const auth={signInWithPasskey:async()=>fail?{error:{name:'NotAllowedError'},data:{}}:({data:{session:{access_token:'sample',user:{id:'id'}}}}),
 getUser:async()=>({data:{user:{id:'id',app_metadata:{blog_admin:owner}}}}),signOut:async()=>({error:null}),
 signInWithOAuth:async args=>{assert.equal(args.options.redirectTo,'https://hojinlee.com/admin/google/callback/');return {data:{url:'https://project.supabase.co/auth/v1/authorize'}}}};
 runInNewContext(src.replace(/^import .*;$/gm,''),{document,matchMedia:()=>({matches:true,addEventListener(){}}),window:{PublicKeyCredential:true,addEventListener(){}},
 URL,URLSearchParams,location:{href:'https://hojinlee.com/admin/',origin:'https://hojinlee.com',hash:'',replace:x=>dest.push(x),assign:x=>dest.push(x)},
 sessionStorage:mode,localStorage:fakeStore(),authOptions:temp=>({temp,storageKey:'none'}),isOneTime:()=>false,workspaceOf:user=>user?.app_metadata?.blog_admin===true?user.id:null,setOneTime:x=>modes.push(x),googleStartedKey:'started',discardLocalAuth:()=>{},
 createClient:(_u,_k,o)=>{opts.push(o.auth.temp);return {auth}}});
 return {listeners,blinks,dest,modes,note,opts,method};
}
test('left eye uses tab-only session; right eye uses persistent session; only the selected eye blinks',async()=>{
 const left=run();await left.listeners.leftclick();
 assert.deepEqual(left.blinks,[[0,1]]);
 assert.deepEqual(left.modes,[true]);assert.deepEqual(left.opts,[true]);assert.deepEqual(left.dest,['/workspace/']);
 const right=run();await right.listeners.rightclick();
 assert.deepEqual(right.blinks,[[1,1]]);
 assert.deepEqual(right.modes,[false]);assert.deepEqual(right.opts,[false]);assert.deepEqual(right.dest,['/workspace/']);
});
test('no admin claim means no workspace navigation; Google uses the matching tab mode',async()=>{
 const denied=run({owner:false});await denied.listeners.rightclick();assert.deepEqual(denied.dest,[]);
 assert.match(denied.note.textContent,/접근할 수 없는/);
 const google=run({google:true,oneTime:true});await google.listeners.googleclick();
 assert.deepEqual(google.modes,[true]);assert.deepEqual(google.opts,[true]);
 assert.deepEqual(google.dest,['https://project.supabase.co/auth/v1/authorize']);
});
test('one-time passkey failure says why and keeps one-time on the other sign-in methods',async()=>{
 const one=run({fail:true});await one.listeners.leftclick();
 assert.match(one.note.textContent,/창을 닫았거나 이 기기에 패스키가 없을 수 있어요/);
 assert.match(one.note.textContent,/일회용 로그인/);
 assert.equal(one.method.href,'/admin/?method=google&session=once');
 const usual=run({fail:true});await usual.listeners.rightclick();
 assert.equal(usual.method.href,'/admin/?method=google');
 assert.doesNotMatch(usual.note.textContent,/일회용/);
 const page=await readFile(new URL('../lib/face-login.js',import.meta.url),'utf8');
 assert.ok(page.includes("method=email${oneTime ? '&session=once' : ''}"));
});

const editor = await readFile(new URL('../admin/editor.js',import.meta.url),'utf8');
async function emailLogin(oneTime) {
 const sessionStorage=fakeStore(),localStorage=fakeStore(),elements={},used={},modes=[];
 const element=()=>({elements:{},dataset:{},hidden:false,replaceChildren(){},reset(){},setAttribute(){},removeAttribute(){},querySelectorAll:()=>[]});
 const get=id=>elements[id]??=element();
 get('login').email={value:'a@b.c'};get('login').password={value:'pw'};
 const auth={signInWithPassword:async()=>({error:null}),onAuthStateChange(){}};
 runInNewContext(editor.replace(/^import .*;$/gm,''),{sessionStorage,localStorage,URL,location:{href:'https://hojinlee.com/admin/'},
  window:{addEventListener(){}},document:{body:{dataset:{url:'https://project.supabase.co',key:'sb_publishable_test',app:'next',...oneTime&&{oneTime:'true'}}},getElementById:id=>id==='google-login'||id==='recover-request'?null:get(id)},
  MarkdownIt:class{disable(){}},setOneTime:value=>modes.push(value),workspaceOf:()=>null,
  createClient:(_u,_k,o)=>{used.storage=o.auth.storage;return {auth}}});
 await get('login').onsubmit({preventDefault(){}});
 return {store:used.storage===sessionStorage?'tab':used.storage===localStorage?'device':null,modes};
}
test('email sign-in reached from one-time login stays in this tab; otherwise it is kept on the device',async()=>{
 assert.deepEqual(await emailLogin(true),{store:'tab',modes:[true]});
 assert.deepEqual(await emailLogin(false),{store:'device',modes:[false]});
});
