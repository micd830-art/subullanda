// Hall of Fame ("명예의 전당"): single-player wins in games with at least one expert AI. One global Durable Object with a
// small SQLite table, so a record made on any phone is seen by everyone. The browser sends the whole game by itself when
// the game ends; it is replayed move by move here, and a game that breaks any rule, or that the player did not place high
// enough in, is refused. Online rooms (multiplayer) are not recorded since v6.1; their earlier entries stay in the list.
// The same game is stored once (a retry after a lost answer gets the first entry back). Each entry has a secret token,
// kept by the browser that sent it, which lets that browser change the name later.
import {DurableObject} from 'cloudflare:workers';
import {verifySoloRecord} from './hallcheck.js';
import {clip} from './protocol.js';
const json=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
// At most 25 people. Order: place in the game (1st before 2nd before 3rd), then more expert AIs, then more AIs (players),
// then fewer rounds, then whoever got in first. When a new record comes in, everything past 25th leaves the hall.
// Unknown values (the hand-entered record) count as the least: 1 expert, rounds last.
const KEEP=25;
const experts=e=>e.ais?e.ais.split(',').filter(l=>l==='expert').length:1;
export const hallOrder=(a,b)=>(a.rank||1)-(b.rank||1)||experts(b)-experts(a)||b.players-a.players||(a.rounds>0?a.rounds:999)-(b.rounds>0?b.rounds:999)||a.at-b.at||a.id-b.id;
// Hand-entered once (the game itself stayed on the player's phone): 규탕, 4-player game with an expert AI, 1st place,
// 2026-12-08 01:51 KST, 18 points (target 15), 28 rounds, play time 3:17, three expert AIs (details from the player).
const SEED={game:'seed:gyutang-20261208-0151',name:'규탕',players:4,rank:1,score:18,target:15,rounds:28,ms:197000,ais:'expert,expert,expert',at:1796662260000};
const hex=buf=>[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
export class Hall extends DurableObject{
 constructor(ctx,env){super(ctx,env);ctx.blockConcurrencyWhile(async()=>{const sql=ctx.storage.sql;
  sql.exec('CREATE TABLE IF NOT EXISTS hall (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, mode TEXT NOT NULL, players INTEGER NOT NULL, target INTEGER NOT NULL, score INTEGER NOT NULL, rank INTEGER NOT NULL DEFAULT 1, rounds INTEGER NOT NULL, ms INTEGER NOT NULL, shared INTEGER NOT NULL, at INTEGER NOT NULL)');
  // v6.1 columns: which AIs were at the table ('expert,normal,normal'), the rename token, and a hash of the game
  const cols=sql.exec('PRAGMA table_info(hall)').toArray().map(c=>c.name);
  for(const [c,t] of [['ais',"TEXT NOT NULL DEFAULT ''"],['token',"TEXT NOT NULL DEFAULT ''"],['game',"TEXT NOT NULL DEFAULT ''"]])if(!cols.includes(c))sql.exec(`ALTER TABLE hall ADD COLUMN ${c} ${t}`);
  sql.exec("CREATE INDEX IF NOT EXISTS hall_game ON hall(game)");
  // One-time fixes, each run once (hall_meta). v6.1.1: v6.1 re-added the hand-entered record whenever the object restarted
  // after a real one had replaced it. Keep exactly one, as 제1호 (it is the earliest win), and keep every real record.
  sql.exec('CREATE TABLE IF NOT EXISTS hall_meta (key TEXT PRIMARY KEY)');
  if(!sql.exec("SELECT 1 FROM hall_meta WHERE key='seed-fix-1'").toArray().length){
   const seeds=sql.exec('SELECT id FROM hall WHERE game=? ORDER BY id',SEED.game).toArray().map(r=>r.id);
   for(const id of seeds.slice(1))sql.exec('DELETE FROM hall WHERE id=?',id);
   const free=!sql.exec('SELECT 1 FROM hall WHERE id=1').toArray().length;
   if(seeds.length&&seeds[0]!==1&&free)sql.exec('UPDATE hall SET id=1 WHERE id=?',seeds[0]);
   else if(!seeds.length)sql.exec('INSERT INTO hall (id,name,mode,ais,players,target,score,rank,rounds,ms,shared,at,token,game) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',free?1:null,SEED.name,'solo',SEED.ais,SEED.players,SEED.target,SEED.score,SEED.rank,SEED.rounds,SEED.ms,0,SEED.at,'',SEED.game);
   sql.exec('UPDATE hall SET score=? WHERE game=?',SEED.score,SEED.game);
   // the hall holds only the hand-entered record and games a person played and chose to send (they carry a game hash);
   // anything else (online-room entries of v6.0, entries sent before v6.1) leaves
   sql.exec("DELETE FROM hall WHERE game=''");
   sql.exec("INSERT INTO hall_meta (key) VALUES ('seed-fix-1')")}
  // v6.1.2: the player's details for the hand-entered game
  if(!sql.exec("SELECT 1 FROM hall_meta WHERE key='seed-fix-2'").toArray().length){sql.exec('UPDATE hall SET ais=?,target=?,rounds=?,ms=? WHERE game=?',SEED.ais,SEED.target,SEED.rounds,SEED.ms,SEED.game);sql.exec("INSERT INTO hall_meta (key) VALUES ('seed-fix-2')")}
  for(const r of this.ranked().slice(KEEP))sql.exec('DELETE FROM hall WHERE id=?',r.id)})}
 add(e,token,game){const sql=this.ctx.storage.sql,next=sql.exec('SELECT COALESCE(MAX(id),0)+1 AS n FROM hall').one().n;sql.exec('INSERT INTO hall (id,name,mode,ais,players,target,score,rank,rounds,ms,shared,at,token,game) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',next,e.name,e.mode,e.ais||'',e.players,e.target,e.score,e.rank||1,e.rounds,e.ms,e.shared?1:0,Date.now(),token,game);const id=next;const out=this.ranked().slice(KEEP);for(const r of out)sql.exec('DELETE FROM hall WHERE id=?',r.id);return {id,kept:!out.some(r=>r.id===id)}}
 ranked(){return this.ctx.storage.sql.exec('SELECT id,name,mode,ais,players,target,score,rank,rounds,ms,shared,at FROM hall').toArray().sort(hallOrder)}
 async fetch(req){
  const url=new URL(req.url),sql=this.ctx.storage.sql;
  if(url.pathname==='/list')return json({list:this.ranked().slice(0,KEEP),size:KEEP});
  if(req.method!=='POST')return json({error:'not found'},404);
  let body;try{body=await req.json()}catch{return json({error:'요청 형식이 올바르지 않습니다.'},400)}
  if(url.pathname==='/submit'){
   const game=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([body?.start??null,body?.moves??null]))));
   const old=sql.exec('SELECT id,token FROM hall WHERE game=? LIMIT 1',game).toArray()[0];if(old)return json({ok:true,id:old.id,token:old.token,again:true});
   const r=verifySoloRecord(body);if(!r.ok)return json({error:r.error},422);
   const token=crypto.randomUUID(),{id,kept}=this.add(r.entry,token,game);
   return json({ok:true,id,token,kept,entry:r.entry})}
  if(url.pathname==='/rename'){const id=Number(body?.id),token=String(body?.token??''),name=clip(body?.name,12);
   if(!Number.isInteger(id)||!token)return json({error:'요청 형식이 올바르지 않습니다.'},400);if(!name)return json({error:'이름을 입력하세요.'},400);
   const n=sql.exec('UPDATE hall SET name=? WHERE id=? AND token=?',name,id,token).rowsWritten;return n?json({ok:true,id,name}):json({error:'이 기기에서 올린 기록이 아닙니다.'},403)}
  return json({error:'not found'},404);
 }
}
