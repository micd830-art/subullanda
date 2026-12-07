// One room = one Durable Object. It owns the real game state, seats, AI turns, the turn clock and the chat.
// Clients only ever receive viewFor(state, theirSeat): no deck order and no other player's reserved card ids.
import {DurableObject} from 'cloudflare:workers';
import {createGame,applyCommand,viewFor,assertInvariants,chooseAIAction,searchStart,searchStep,searchPick,score as scoreOf,standings} from '../engine/dist/index.js';
import {hallLimit} from './hallcheck.js';
import {cleanSettings,cleanAction,snapshot,clip} from './protocol.js';
import {logEntryOf} from '../src/record.js';

const GRACE=45000;            // a disconnected player keeps the seat this long on their turn, then the AI moves for them
const AI_PACE=[850,1300];      // AI waits like a person before moving (ms)
const SLICE=12;               // simulated moves per call (~2-3 ms CPU): stays well inside the free plan's 10 ms per call
const SEARCH_CAP=3000;        // after 3 s of slices, play the best move found so far
const IDLE=24*3600*1000;      // rooms nobody touches for a day are deleted
const json=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const newToken=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g,'-').replace(/\//g,'_');

export class Room extends DurableObject{
 constructor(ctx,env){
  super(ctx,env);this.room=null;this.search=null;this.lastChat=new Map();this.closing=null;
  ctx.blockConcurrencyWhile(async()=>{
   this.room=(await ctx.storage.get('room'))??null;
   ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, epoch INTEGER NOT NULL, seat INTEGER NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)');
  });
 }
 async fetch(req){
  const url=new URL(req.url);
  try{
   if(url.pathname==='/create')return await this.create(await req.json());
   if(!this.room||this.room.status==='closed')return json({error:'방을 찾을 수 없습니다. 코드를 확인하세요.'},404);
   if(url.pathname==='/join')return await this.join(await req.json());
   if(url.pathname==='/ws')return await this.connect(req,url);
  }catch(e){return json({error:'요청을 처리하지 못했습니다.'},400)}
  return json({error:'찾을 수 없는 주소입니다.'},404);
 }
 async save(){await this.ctx.storage.put('room',this.room)}
 sockets(){return this.ctx.getWebSockets().filter(w=>w!==this.closing&&w.readyState===1)}
 online(i){return this.sockets().some(w=>w.deserializeAttachment()?.seat===i)}
 uniqueName(name){const used=new Set(this.room.seats.map(s=>s.name));if(!used.has(name))return name;for(let k=2;;k++)if(!used.has(`${name} ${k}`))return `${name} ${k}`}

 async create(data){
  if(this.room&&this.room.status!=='closed')return json({error:'exists'},409);
  const now=Date.now(),token=newToken();
  this.ctx.storage.sql.exec('DELETE FROM chat');
  this.room={code:String(data.code),created:now,touched:now,host:0,status:'lobby',settings:cleanSettings(data.settings,1),
   seats:[{name:clip(data.name,12)||'방장',token,ai:null,left:false,offAt:0}],
   g:null,log:[],deadline:0,turnKey:'',turnAt:0,aiAt:0,last:null,startedAt:0,endedAt:0,chatEpoch:1,reason:''};
  await this.schedule();
  return json({code:this.room.code,seat:0,token});
 }
 async join(data){
  const r=this.room,token=typeof data.token==='string'?data.token:'';
  if(token){const i=r.seats.findIndex(s=>s.token&&s.token===token);if(i>=0)return json({code:r.code,seat:i,token})}
  if(r.status!=='lobby')return json({error:'이미 게임을 시작한 방입니다.'},409);
  if(r.seats.length>=r.settings.size)return json({error:'자리가 모두 찼습니다. 방장에게 인원을 늘려 달라고 하세요.'},409);
  const t=newToken();
  r.seats.push({name:this.uniqueName(clip(data.name,12)||'손님'),token:t,ai:null,left:false,offAt:0});
  r.touched=Date.now();await this.schedule();this.broadcast();
  return json({code:r.code,seat:r.seats.length-1,token:t});
 }
 async connect(req,url){
  if(req.headers.get('Upgrade')!=='websocket')return json({error:'WebSocket 연결이 필요합니다.'},426);
  const r=this.room,token=url.searchParams.get('token')||'',seat=r.seats.findIndex(s=>s.token&&s.token===token);
  const [client,server]=Object.values(new WebSocketPair());
  if(seat<0){server.accept();server.close(1008,'자리를 찾을 수 없습니다.');return new Response(null,{status:101,webSocket:client})}
  this.ctx.acceptWebSocket(server,[String(seat)]);server.serializeAttachment({seat,token});
  r.seats[seat].offAt=0;r.touched=Date.now();
  this.sendTo(server,seat);this.sendChatLog(server);
  await this.schedule();this.broadcast();
  return new Response(null,{status:101,webSocket:client});
 }

 send(ws,o){try{ws.send(typeof o==='string'?o:JSON.stringify(o))}catch{}}
 sendTo(ws,seat){this.send(ws,snapshot(this.room,seat,i=>this.online(i),Date.now()))}
 broadcast(){const r=this.room;if(!r)return;for(const w of this.sockets()){const at=w.deserializeAttachment();if(!at||r.seats[at.seat]?.token!==at.token){try{w.close(4000,'reseat')}catch{}continue}this.sendTo(w,at.seat)}}
 broadcastRaw(o){const s=JSON.stringify(o);for(const w of this.sockets())this.send(w,s)}
 error(ws,text){this.send(ws,{t:'error',text})}
 sendChatLog(ws){const ep=this.room.chatEpoch;const list=this.ctx.storage.sql.exec('SELECT seat,name,text,at FROM chat WHERE epoch=? ORDER BY id',ep).toArray();this.send(ws,{t:'chatlog',epoch:ep,list})}

 async webSocketMessage(ws,raw){
  if(typeof raw!=='string'||raw.length>4096)return;
  let m;try{m=JSON.parse(raw)}catch{return}
  const r=this.room,at=ws.deserializeAttachment();
  if(!r||!at)return;
  const seat=at.seat;
  if(r.seats[seat]?.token!==at.token){try{ws.close(4000,'reseat')}catch{}return}
  const host=seat===r.host;
  switch(m?.t){
   case 'ping':this.send(ws,'{"t":"pong"}');return;
   case 'sync':this.sendTo(ws,seat);return;
   // A client that has waited a while on an AI/away turn asks the room to re-arm its alarm (self-healing if an alarm was lost).
   case 'poke':{if(r.status!=='playing'||Date.now()-(this.poked||0)<2000)return;this.poked=Date.now();const cur=await this.ctx.storage.getAlarm();if(!cur||cur<Date.now()-1500){await this.schedule();try{await this.alarm()}catch{}}return}
   case 'chat':return this.chat(seat,m.text);
   case 'chatlog':return this.sendChatLog(ws);
   case 'settings':if(!host||r.status!=='lobby')return;r.settings=cleanSettings(m.settings,r.seats.length);r.touched=Date.now();await this.save();this.broadcast();return;
   case 'start':if(!host||r.status!=='lobby')return;return this.start();
   case 'rematch':if(!host||(r.status!=='finished'&&r.status!=='ended'))return;return this.rematch();
   case 'leave':return this.leave(seat,ws);
   case 'resign':{
    if(r.status!=='playing'||(r.g.resigned??[]).includes(r.g.players[seat].id))return;
    try{await this.apply(seat,{type:'resign'})}catch(e){this.error(ws,e.message)}return;
   }
   case 'act':{
    if(r.status!=='playing')return;
    const g=r.g;
    if(m.v!==g.version){this.sendTo(ws,seat);return}
    if(g.currentPlayer!==seat){this.error(ws,'지금은 내 차례가 아닙니다.');this.sendTo(ws,seat);return}
    const a=cleanAction(m.a);
    if(!a){this.error(ws,'알 수 없는 행동입니다.');return}
    try{await this.apply(seat,a)}catch(e){this.error(ws,e.message||'둘 수 없는 행동입니다.');this.sendTo(ws,seat)}
    return;
   }
  }
 }
 async webSocketClose(ws){this.closing=ws;try{this.broadcast();await this.schedule()}finally{this.closing=null}}
 async webSocketError(ws){return this.webSocketClose(ws)}

 async chat(seat,text){
  const r=this.room,t=clip(text,200),now=Date.now();
  if(!t||now-(this.lastChat.get(seat)||0)<600)return;
  this.lastChat.set(seat,now);
  const ep=r.chatEpoch,name=r.seats[seat].name,sql=this.ctx.storage.sql;
  sql.exec('INSERT INTO chat (epoch,seat,name,text,at) VALUES (?,?,?,?,?)',ep,seat,name,t,now);
  sql.exec('DELETE FROM chat WHERE epoch=? AND id<=(SELECT id FROM chat WHERE epoch=? ORDER BY id DESC LIMIT 1 OFFSET 1000)',ep,ep);
  this.broadcastRaw({t:'chat',epoch:ep,m:{seat,name,text:t,at:now}});
 }

 async start(){
  const r=this.room,now=Date.now(),humans=r.seats.length,n=Math.max(2,humans,r.settings.size);
  for(let i=humans,k=1;i<n;i++,k++)r.seats.push({name:this.uniqueName(`AI ${k}`),token:null,ai:r.settings.ai,left:false,offAt:0});
  const players=r.seats.map((s,i)=>({id:'p'+i,name:s.name}));
  r.g=createGame(players,{target:r.settings.target??15,firstPlayer:crypto.getRandomValues(new Uint32Array(1))[0]%players.length});
  assertInvariants(r.g);
  Object.assign(r,{status:'playing',startedAt:now,endedAt:0,log:[],last:null,turnKey:'',deadline:0,reason:'',hall:[],touched:now});
  for(const s of r.seats)s.offAt=0;
  this.search=null;await this.schedule();this.broadcast();
 }
 async rematch(){
  const r=this.room,keep=r.seats.map((s,i)=>({s,i})).filter(x=>!x.s.ai&&!x.s.left&&x.s.token);
  const moved=new Set(keep.filter((x,j)=>x.i!==j).map(x=>x.i));
  r.host=Math.max(0,keep.findIndex(x=>x.i===r.host));
  r.seats=keep.map(x=>({...x.s,offAt:0}));
  Object.assign(r,{status:'lobby',g:null,log:[],last:null,deadline:0,turnKey:'',startedAt:0,endedAt:0,reason:'',hall:[],touched:Date.now()});
  r.settings=cleanSettings(r.settings,r.seats.length);
  r.chatEpoch++;this.ctx.storage.sql.exec('DELETE FROM chat');
  for(const w of this.sockets()){const at=w.deserializeAttachment();if(at&&moved.has(at.seat))try{w.close(4000,'reseat')}catch{}}
  await this.schedule();this.broadcast();this.broadcastRaw({t:'chatlog',epoch:r.chatEpoch,list:[]});
 }
 async leave(seat,ws){
  const r=this.room,now=Date.now(),mine=this.sockets().filter(w=>w.deserializeAttachment()?.seat===seat);
  const bye=()=>{for(const w of mine)try{w.close(1000,'left')}catch{}};
  r.touched=now;
  if(r.status==='lobby'){
   r.seats.splice(seat,1);bye();
   if(!r.seats.length)return this.close();
   if(r.host===seat)r.host=0;else if(r.host>seat)r.host--;
   for(const w of this.sockets()){const at=w.deserializeAttachment();if(at&&at.seat>seat)try{w.close(4000,'reseat')}catch{}}
   await this.schedule();this.broadcast();return;
  }
  const s=r.seats[seat];s.left=true;s.token=null;s.offAt=0;bye();
  const humans=r.seats.map((x,i)=>i).filter(i=>!r.seats[i].ai&&!r.seats[i].left);
  if(!humans.length)return this.close();
  if(r.host===seat)r.host=humans[0];
  if(r.status==='playing'&&humans.length<=1){
   // Too few people left: rank everyone who quit last (as resigned) and show the result with the current scores.
   for(let i=0;i<r.seats.length&&r.g.phase!=='finished';i++){const id=r.g.players[i].id;if(r.seats[i].left&&!(r.g.resigned??[]).includes(id)){const g0=r.g,res=applyCommand(g0,id,{expectedVersion:g0.version,action:{type:'resign'}});if(res.ok){r.log.push(logEntryOf(g0,res.state,{type:'resign'},i,now-r.startedAt,0));r.g=res.state}}}
   r.status=r.g.phase==='finished'?'finished':'ended';r.endedAt=now;r.deadline=0;r.reason='함께하던 사람이 나가서 게임을 마쳤습니다.';
  }
  this.search=null;await this.schedule();this.broadcast();
 }
 async close(){this.room=null;this.search=null;await this.ctx.storage.deleteAll();for(const w of this.sockets())try{w.close(1000,'closed')}catch{}}

 // Accept a move for a seat (a person, the AI, or a stand-in after a timeout), then save, re-arm the alarm and send everyone their view.
 async apply(seat,a,auto=null){
  const r=this.room,g0=r.g,id=g0.players[seat].id,now=Date.now();
  const res=applyCommand(g0,id,{expectedVersion:g0.version,action:a});
  if(!res.ok)throw new Error(res.message);
  r.log.push(logEntryOf(g0,res.state,a,seat,now-r.startedAt,now-r.turnAt));
  r.g=res.state;r.last={seat,a,v:res.state.version,auto};r.touched=now;
  if(res.state.phase==='finished'){r.status='finished';r.endedAt=now;r.deadline=0;await this.recordHall()}
  this.search=null;await this.schedule();this.broadcast();
 }
 // Hall of Fame: in a finished game where every AI seat is expert, each person in 1st place (top three with 4 players) is recorded.
 async recordHall(){const r=this.room,g=r.g;r.hall=[];const ai=r.seats.filter(s=>s.ai);if(!ai.length||ai.some(s=>s.ai!=='expert')||!this.env.HALL)return;
  const st=standings(g),limit=hallLimit(g.players.length);
  for(const x of st){const i=+x.id.slice(1),s=r.seats[i];if(!s||s.ai||s.left||x.resigned||x.rank>limit)continue;const p=g.players[i];
   try{await this.env.HALL.get(this.env.HALL.idFromName('global')).fetch('https://hall/add',{method:'POST',body:JSON.stringify({name:s.name,mode:'online',players:g.players.length,target:g.target??15,score:scoreOf(p),rank:x.rank,rounds:g.round,ms:r.endedAt-r.startedAt,shared:st.filter(y=>y.rank===x.rank).length>1})});r.hall.push(i)}catch{}}}
 async schedule(){
  const r=this.room,now=Date.now();if(!r)return;
  if(r.status!=='playing'){this.search=null;await this.save();await this.ctx.storage.setAlarm((r.touched||now)+IDLE);return}
  const g=r.g,key=`${g.completedTurns}:${g.currentPlayer}`;
  if(key!==r.turnKey){r.turnKey=key;r.turnAt=now;r.deadline=r.settings.timer?now+r.settings.timer*1000:0;r.aiAt=now+AI_PACE[0]+Math.random()*(AI_PACE[1]-AI_PACE[0])}
  const s=r.seats[g.currentPlayer];let at;
  if(s.ai||s.left)at=now+20; // start thinking now; the move itself waits until aiAt
  else{
   const away=!this.online(g.currentPlayer);
   if(away&&!s.offAt)s.offAt=now;
   at=Math.min(r.deadline||Infinity,away?s.offAt+GRACE:Infinity);
   if(!Number.isFinite(at)){await this.save();await this.ctx.storage.deleteAlarm();return}
  }
  await this.save();await this.ctx.storage.setAlarm(Math.max(now+20,at));
 }
 async alarm(){
  const r=this.room,now=Date.now();if(!r)return;
  if(r.status!=='playing'){if(now-(r.touched||0)>=IDLE-1000)await this.close();else await this.ctx.storage.setAlarm(r.touched+IDLE);return}
  const g=r.g,seat=g.currentPlayer,s=r.seats[seat],id=g.players[seat].id;
  if(s.ai||s.left){
   const level=s.ai||'normal';
   if(!this.search||this.search.version!==g.version){let q=null;try{q=searchStart(viewFor(g,id),level)}catch{}this.search={version:g.version,q,from:now,done:!q}}
   const sr=this.search;
   if(!sr.done){
    try{sr.done=searchStep(sr.q,SLICE)}catch{sr.q=null;sr.done=true}
    if(!sr.done&&now-sr.from<SEARCH_CAP){await this.ctx.storage.setAlarm(now+5);return}
   }
   if(now<r.aiAt){await this.ctx.storage.setAlarm(r.aiAt);return}
   this.search=null;
   let a;try{a=sr.q?searchPick(sr.q):chooseAIAction(viewFor(g,id),level)}catch{a=chooseAIAction(viewFor(g,id),'normal')}
   try{await this.apply(seat,a,s.left?'left':null)}catch{await this.apply(seat,chooseAIAction(viewFor(g,id),'normal'),s.left?'left':null)}
   return;
  }
  const away=!this.online(seat),timeUp=!!r.deadline&&now>=r.deadline-50,graceUp=away&&!!s.offAt&&now>=s.offAt+GRACE-50;
  if(!timeUp&&!graceUp)return this.schedule();
  await this.apply(seat,chooseAIAction(viewFor(g,id),'normal'),timeUp?'timeout':'away');
 }
}
