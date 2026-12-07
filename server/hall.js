// Hall of Fame ("명예의 전당"): people who beat the expert AI. One global Durable Object with a small SQLite table.
// Online wins are added by the room server itself (trusted). Solo wins are submitted by the browser with the whole game,
// which is replayed move by move here; a game that breaks any rule, or that the submitter did not win, is refused.
import {DurableObject} from 'cloudflare:workers';
import {verifySoloRecord} from './hallcheck.js';
const json=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const KEEP=500;
export class Hall extends DurableObject{
 constructor(ctx,env){super(ctx,env);ctx.blockConcurrencyWhile(async()=>{ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS hall (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, mode TEXT NOT NULL, players INTEGER NOT NULL, target INTEGER NOT NULL, score INTEGER NOT NULL, rank INTEGER NOT NULL DEFAULT 1, rounds INTEGER NOT NULL, ms INTEGER NOT NULL, shared INTEGER NOT NULL, at INTEGER NOT NULL)')})}
 add(e){const sql=this.ctx.storage.sql;sql.exec('INSERT INTO hall (name,mode,players,target,score,rank,rounds,ms,shared,at) VALUES (?,?,?,?,?,?,?,?,?,?)',e.name,e.mode,e.players,e.target,e.score,e.rank||1,e.rounds,e.ms,e.shared?1:0,Date.now());const id=sql.exec('SELECT last_insert_rowid() AS id').one().id;sql.exec('DELETE FROM hall WHERE id<=?',id-KEEP);return id}
 async fetch(req){
  const url=new URL(req.url);
  if(url.pathname==='/list'){const rows=this.ctx.storage.sql.exec('SELECT id,name,mode,players,target,score,rank,rounds,ms,shared,at FROM hall ORDER BY id DESC LIMIT 100').toArray();return json({list:rows})}
  if(req.method!=='POST')return json({error:'not found'},404);
  let body;try{body=await req.json()}catch{return json({error:'요청 형식이 올바르지 않습니다.'},400)}
  if(url.pathname==='/add'){const id=this.add(body);return json({ok:true,id})}           // from a room (not reachable from outside)
  if(url.pathname==='/submit'){const r=verifySoloRecord(body);if(!r.ok)return json({error:r.error},422);const id=this.add(r.entry);return json({ok:true,id,entry:r.entry})}
  return json({error:'not found'},404);
 }
}
