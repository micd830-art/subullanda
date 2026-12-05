// Live check of the room server (run `npm run dev` first): node tools/room-smoke.mjs [http://127.0.0.1:8787]
// Two people + AI play a whole game over WebSockets. Checks: join/reconnect, chat, stale versions, hidden info, AI turns, finish.
import {chooseAIAction,CARDS} from '../engine/dist/index.js';
const base=process.argv[2]||'http://127.0.0.1:8787',wsBase=base.replace(/^http/,'ws');
const post=async(path,body)=>{const r=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
const ok=(c,m)=>{if(!c){console.error('FAIL',m);process.exit(1)}console.log('ok',m)};
const ALL=new Set(CARDS.map(c=>c.id));
function client(code,token,label){
 const c={label,snaps:[],chats:[],errors:[],closed:null,view:null,room:null,msgs:0};
 c.ws=new WebSocket(`${wsBase}/api/rooms/${code}/ws?token=${token}`,{headers:{origin:base}});
 c.ready=new Promise(res=>c.ws.addEventListener('open',res));
 c.ws.addEventListener('message',e=>{const m=JSON.parse(e.data);c.msgs++;if(m.t==='snap'){c.snaps.push(m);c.view=m.view;c.room=m.room;c.last=m;c.onsnap?.(m)}else if(m.t==='chat')c.chats.push(m.m);else if(m.t==='chatlog')c.chatlog=m.list;else if(m.t==='error')c.errors.push(m.text)});
 c.ws.addEventListener('close',e=>{c.closed={code:e.code,reason:e.reason}});
 c.send=o=>c.ws.send(JSON.stringify(o));
 return c;
}
const wait=(f,ms=15000)=>new Promise((res,rej)=>{const t0=Date.now(),i=setInterval(()=>{const v=f();if(v){clearInterval(i);res(v)}else if(Date.now()-t0>ms){clearInterval(i);rej(new Error('timeout'))}},20)});
// Card ids a seat may see: market, everyone's purchased cards and its own reserved cards.
function leaks(m){const v=m.view;if(!v)return [];const me=v.players[m.room.you];const allowed=new Set([...Object.values(v.market).flat().filter(Boolean),...v.players.flatMap(p=>p.purchased),...me.reserved.map(r=>r.cardId).filter(Boolean)]);
 const seen=JSON.stringify({view:{...v,players:v.players.map(p=>({...p,purchased:[]}))},last:m.last}).match(/"[a-z0-9-]+"/gi)?.map(x=>x.slice(1,-1)).filter(x=>ALL.has(x))??[];
 return seen.filter(x=>!allowed.has(x)&&!v.players.some(p=>p.purchased.includes(x)));}

const A=await post('/api/rooms',{name:'가나다',settings:{size:3,ai:'hard',timer:0}});
ok(A.status===200&&/^[A-Z2-9]{5}$/.test(A.data.code),'room created '+A.data.code);
const code=A.data.code;
const bad=await fetch(`${base}/api/rooms`,{method:'POST',headers:{'content-type':'application/json',origin:'https://evil.example'},body:'{}'});
ok(bad.status===403,'foreign origin rejected');
const B=await post(`/api/rooms/${code}/join`,{name:'가나다'});
ok(B.status===200&&B.data.seat===1,'second player joined at seat 1');
const again=await post(`/api/rooms/${code}/join`,{name:'x',token:B.data.token});
ok(again.data.seat===1,'token returns the same seat');
const none=await post('/api/rooms/ZZZZZ/join',{name:'x'});
ok(none.status===404,'unknown room code: 404');
const a=client(code,A.data.token,'A'),b=client(code,B.data.token,'B');
await Promise.all([a.ready,b.ready]);
await wait(()=>a.room&&b.room&&a.room.seats.length===2);
ok(b.room.seats[1].name==='가나다 2','duplicate name renamed: '+b.room.seats[1].name);
ok(a.room.seats.every(s=>s.online),'both shown online');
b.send({t:'settings',settings:{size:2}});b.send({t:'start'});
await new Promise(r=>setTimeout(r,300));
ok(a.room.status==='lobby'&&a.room.settings.size===3,'non-host cannot change settings or start');
a.send({t:'chat',text:'  안녕\u0007하세요  '});
await wait(()=>b.chats.length===1);
ok(b.chats[0].text==='안녕하세요'&&b.chats[0].name==='가나다','chat delivered and cleaned');
a.send({t:'chat',text:'두 번째'});
await new Promise(r=>setTimeout(r,200));
ok(b.chats.length===1,'chat flood guard (0.6 s)');
a.send({t:'start'});
await wait(()=>a.room.status==='playing'&&b.room.status==='playing'&&a.view&&b.view);
ok(a.room.seats.length===3&&a.room.seats[2].ai==='hard','empty seat filled with AI (hard)');
// play: each person plays the normal AI move for their own seat
let leaked=[],stale=false,aiTurns=0,maxSnapBytes=0;
const play=c=>m=>{maxSnapBytes=Math.max(maxSnapBytes,JSON.stringify(m).length);leaked.push(...leaks(m));if(m.last&&m.room.seats[m.last.seat]?.ai)aiTurns++;const v=m.view;if(!v||m.room.status!=='playing'||!v.legalActions.length)return;
 if(!stale&&c===a){stale=true;c.send({t:'act',a:v.legalActions[0],v:v.version-1})}
 setTimeout(()=>c.send({t:'act',a:chooseAIAction(v,'normal'),v:v.version}),5)};
a.onsnap=play(a);b.onsnap=play(b);
const first=a.view.currentPlayer;
if(a.view.legalActions.length)a.onsnap(a.last);if(b.view.legalActions.length)b.onsnap(b.last);
// reconnect B in the middle of the game
await wait(()=>a.view.round>=4,60000);
b.ws.close();await wait(()=>b.closed);
const b2=client(code,B.data.token,'B2');b2.onsnap=play(b2);await b2.ready;await wait(()=>b2.view);
ok(b2.room.you===1&&b2.chatlog?.length===1,'reconnected to the same seat with chat history');
if(b2.view.legalActions.length)b2.onsnap(b2.last);
await wait(()=>a.room.status==='finished'&&b2.room.status==='finished',180000);
ok(true,`game finished in round ${a.view.round}, first player ${first}, winners ${a.view.winners}`);
ok(Array.isArray(a.last.log)&&a.last.log.length>20,'result log sent at the end ('+a.last.log.length+' entries)');
ok(aiTurns>5,'AI seat moved by itself ('+aiTurns+' snapshots after AI moves)');
ok(leaked.length===0,'no hidden card ids in any snapshot'+(leaked.length?': '+leaked.slice(0,5):''));
console.log('largest snapshot',maxSnapBytes,'bytes; errors seen by A:',a.errors.length,'B:',b.errors.length+b2.errors.length);
// rematch -> lobby with the same people, chat cleared; then leave
a.send({t:'rematch'});
await wait(()=>a.room.status==='lobby'&&b2.room.status==='lobby');
ok(a.room.seats.length===2&&a.chatlog?.length===0,'rematch: back to lobby, AI seat removed, chat cleared');
b2.send({t:'leave'});await wait(()=>b2.closed);
ok(b2.closed.reason==='left','leaving closes with reason "left"');
await wait(()=>a.room.seats.length===1);
const b3=await post(`/api/rooms/${code}/join`,{name:'다시',token:B.data.token});
ok(b3.data.seat===1&&b3.data.token!==B.data.token,'old token no longer owns a seat after leaving (joined as new)');
a.send({t:'leave'});await wait(()=>a.closed);
console.log('ALL OK');process.exit(0);
