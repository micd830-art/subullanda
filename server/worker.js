// Entry point: /api/... goes to a room (one Durable Object per room code); everything else is the static game page.
import {Room} from './room.js';
import {Hall} from './hall.js';
export {Room,Hall};
const ALPHA='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const json=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const newCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(5)),x=>ALPHA[x&31]).join('');
async function body(req,limit=4096){const t=await req.text();if(t.length>limit)throw new Error('too large');return t?JSON.parse(t):{}}
export default {
 async fetch(req,env){
  const url=new URL(req.url);
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(req);
  const origin=req.headers.get('Origin');
  if(origin&&origin!==url.origin)return json({error:'다른 사이트에서 온 요청은 받을 수 없습니다.'},403);
  if(url.pathname==='/api/ping')return json({ok:true});
  if(url.pathname==='/api/hall/rename'&&req.method==='POST'){let data;try{data=await body(req,2048)}catch{return json({error:'요청 형식이 올바르지 않습니다.'},400)}return env.HALL.get(env.HALL.idFromName('global')).fetch('https://hall/rename',{method:'POST',body:JSON.stringify(data)})}
  if(url.pathname==='/api/hall'){
   const hall=env.HALL.get(env.HALL.idFromName('global'));
   if(req.method==='GET')return hall.fetch('https://hall/list');
   if(req.method==='POST'){let data;try{data=await body(req,48000)}catch{return json({error:'기록이 너무 크거나 형식이 올바르지 않습니다.'},400)}return hall.fetch('https://hall/submit',{method:'POST',body:JSON.stringify(data)})}
  }
  if(url.pathname==='/api/rooms'&&req.method==='POST'){
   let data;try{data=await body(req)}catch{return json({error:'요청 형식이 올바르지 않습니다.'},400)}
   for(let k=0;k<6;k++){const code=newCode(),stub=env.ROOMS.get(env.ROOMS.idFromName(code));const res=await stub.fetch('https://room/create',{method:'POST',body:JSON.stringify({name:data.name,settings:data.settings,code})});if(res.status!==409)return res}
   return json({error:'방을 만들지 못했습니다. 잠시 뒤 다시 시도하세요.'},503);
  }
  const m=url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{5})\/(join|ws)$/);
  if(m){
   const stub=env.ROOMS.get(env.ROOMS.idFromName(m[1]));
   if(m[2]==='join'&&req.method==='POST'){let data;try{data=await body(req)}catch{return json({error:'요청 형식이 올바르지 않습니다.'},400)}return stub.fetch('https://room/join',{method:'POST',body:JSON.stringify({name:data.name,token:data.token})})}
   if(m[2]==='ws'){if(req.headers.get('Upgrade')!=='websocket')return json({error:'WebSocket 연결이 필요합니다.'},426);return stub.fetch(new Request('https://room/ws'+url.search,req))}
  }
  return json({error:'찾을 수 없는 주소입니다.'},404);
 },
};
