export function GET(){return new Response(`<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin-assets/editor.css"><link rel="stylesheet" href="/admin-assets/workspace.css"><body><main class="wrap" id="m"></main><script type="module">
import {mountHomeManager} from '/admin-assets/features/home/home-manager.js';
const db={home_post_pins:[{slug:'published-00000000-0000-4000-8000-000000000000'}],home_pins:[{tile_key:'notes'}]};window.log=[];
const client={from:t=>({select:async()=>({data:db[t],error:null}),insert:async r=>{log.push(['insert',t,r]);return {error:null}},delete:()=>({eq:async(c,v)=>{log.push(['delete',t,c,v]);document.title=JSON.stringify(log);return {error:t==='home_pins'?{message:'x'}:null}}})})};
document.getElementById('m').append(mountHomeManager(client).element);
</script>`,{headers:{'content-type':'text/html; charset=utf-8'}});}
