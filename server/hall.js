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
const KEEP=500;
// 규탕: 4-player game (with an expert AI), 1st place, 2026-12-08 01:51 KST, before records were sent to the server.
const SEEDS=[{game:'seed:gyutang-20261208-0151',name:'규탕',players:4,rank:1,at:1796662260000}];
const hex=buf=>[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
export class Hall extends DurableObject{
 constructor(ctx,env){super(ctx,env);ctx.blockConcurrencyWhile(async()=>{const sql=ctx.storage.sql;
  sql.exec('CREATE TABLE IF NOT EXISTS hall (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, mode TEXT NOT NULL, players INTEGER NOT NULL, target INTEGER NOT NULL, score INTEGER NOT NULL, rank INTEGER NOT NULL DEFAULT 1, rounds INTEGER NOT NULL, ms INTEGER NOT NULL, shared INTEGER NOT NULL, at INTEGER NOT NULL)');
  // v6.1 columns: which AIs were at the table ('expert,normal,normal'), the rename token, and a hash of the game
  const cols=sql.exec('PRAGMA table_info(hall)').toArray().map(c=>c.name);
  for(const [c,t] of [['ais',"TEXT NOT NULL DEFAULT ''"],['token',"TEXT NOT NULL DEFAULT ''"],['game',"TEXT NOT NULL DEFAULT ''"]])if(!cols.includes(c))sql.exec(`ALTER TABLE hall ADD COLUMN ${c} ${t}`);
  sql.exec("CREATE INDEX IF NOT EXISTS hall_game ON hall(game)");
  // Entered by hand (the game itself stayed on the player's phone): only what is known; -1 / 0 means not known.
  for(const e of SEEDS)if(!sql.exec('SELECT 1 FROM hall WHERE game=?',e.game).toArray().length)sql.exec('INSERT INTO hall (name,mode,ais,players,target,score,rank,rounds,ms,shared,at,token,game) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',e.name,'solo','',e.players,-1,-1,e.rank,-1,0,0,e.at,'',e.game)})}
 add(e,token,game){const sql=this.ctx.storage.sql;sql.exec('INSERT INTO hall (name,mode,ais,players,target,score,rank,rounds,ms,shared,at,token,game) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',e.name,e.mode,e.ais||'',e.players,e.target,e.score,e.rank||1,e.rounds,e.ms,e.shared?1:0,Date.now(),token,game);const id=sql.exec('SELECT last_insert_rowid() AS id').one().id;sql.exec('DELETE FROM hall WHERE id<=?',id-KEEP);return id}
 async fetch(req){
  const url=new URL(req.url),sql=this.ctx.storage.sql;
  if(url.pathname==='/list'){const rows=sql.exec('SELECT id,name,mode,ais,players,target,score,rank,rounds,ms,shared,at FROM hall ORDER BY id DESC LIMIT 100').toArray();return json({list:rows})}
  if(req.method!=='POST')return json({error:'not found'},404);
  let body;try{body=await req.json()}catch{return json({error:'요청 형식이 올바르지 않습니다.'},400)}
  if(url.pathname==='/submit'){
   const game=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([body?.start??null,body?.moves??null]))));
   const old=sql.exec('SELECT id,token FROM hall WHERE game=? LIMIT 1',game).toArray()[0];if(old)return json({ok:true,id:old.id,token:old.token,again:true});
   const r=verifySoloRecord(body);if(!r.ok)return json({error:r.error},422);
   const token=crypto.randomUUID(),id=this.add(r.entry,token,game);
   sql.exec("DELETE FROM hall WHERE game LIKE 'seed:%' AND name=? AND players=? AND rank=?",r.entry.name,r.entry.players,r.entry.rank);
   return json({ok:true,id,token,entry:r.entry})}
  if(url.pathname==='/rename'){const id=Number(body?.id),token=String(body?.token??''),name=clip(body?.name,12);
   if(!Number.isInteger(id)||!token)return json({error:'요청 형식이 올바르지 않습니다.'},400);if(!name)return json({error:'이름을 입력하세요.'},400);
   const n=sql.exec('UPDATE hall SET name=? WHERE id=? AND token=?',name,id,token).rowsWritten;return n?json({ok:true,id,name}):json({error:'이 기기에서 올린 기록이 아닙니다.'},403)}
  return json({error:'not found'},404);
 }
}
