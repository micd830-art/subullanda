import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,viewFor,applyCommand,chooseAIAction,standings} from '../../engine/dist/index.js';
import {verifySoloRecord} from '../hallcheck.js';
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
// Play a whole solo game: seat 0 is the "person" (here a hard AI), the others are expert AIs. Returns the record a browser would send.
function game(seed,n=2){const r=rng(seed);let s=createGame(Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+i})),{random:r});const start=structuredClone(s),moves=[];
 while(s.phase!=='finished'){const k=s.currentPlayer,id=s.players[k].id;const a=chooseAIAction(viewFor(s,id),k===0?'expert':'expert',{random:r});moves.push({p:k,a});s=applyCommand(s,id,{expectedVersion:s.version,action:a}).state}
 return {rec:{name:'홍길동',levels:Array(n-1).fill('expert'),start,moves,seat:0,ms:600000},won:s.winners.includes('p0'),s};}
test('Hall of Fame: a real winning game is accepted, a losing or doctored one is refused',()=>{
 let win=null,lose=null;for(let g=1;g<40&&(!win||!lose);g++){const x=game(g);if(x.won&&!win)win=x.rec;if(!x.won&&!lose)lose=x.rec}
 const ok=verifySoloRecord(win);assert.ok(ok.ok,ok.error);assert.equal(ok.entry.name,'홍길동');assert.equal(ok.entry.mode,'solo');assert.ok(ok.entry.score>=15);
 assert.equal(verifySoloRecord(lose).ok,false,'losing game refused');
 assert.equal(verifySoloRecord({...win,levels:['hard']}).ok,false,'needs an expert AI');
 assert.equal(verifySoloRecord({...win,levels:['wizard']}).ok,false,'unknown level');
 assert.equal(verifySoloRecord({...win,moves:win.moves.slice(0,-3)}).ok,false,'unfinished game refused');
 const bad=structuredClone(win);bad.moves[5].a={type:'takeDouble',color:'gold'};assert.equal(verifySoloRecord(bad).ok,false,'illegal move refused');
 const rich=structuredClone(win);rich.start.players[0].tokens.gold=0;rich.start.bank.gold=4;rich.start.players[0].tokens.white=0;assert.equal(verifySoloRecord(rich).ok,false,'doctored start refused');
 const t0=performance.now();for(let i=0;i<20;i++)verifySoloRecord(win);const ms=(performance.now()-t0)/20;assert.ok(ms<10,`check takes ${ms.toFixed(1)} ms`);console.log(`hall check: ${win.moves.length} moves replayed in ${ms.toFixed(2)} ms; payload ${JSON.stringify(win).length} bytes`);
});
test('Hall of Fame: only 1st place counts, also with 4 players',async()=>{
 const {standings}=await import('../../engine/dist/index.js');
 let first=null,third=null;for(let g=1;g<80&&(!first||!third);g++){const x=game(100+g,4),st=standings(x.s),r=st.find(y=>y.id==='p0').rank;if(r===1&&st.filter(y=>y.rank===1).length===1&&!first)first=x.rec;if(r===3&&!third)third=x.rec}
 const ok=verifySoloRecord(first);assert.ok(ok.ok,ok.error);assert.equal(ok.entry.rank,1);
 assert.equal(verifySoloRecord(third).ok,false,'3rd of 4 is not enough any more');
 let second=null;for(let g=1;g<40&&!second;g++){const x=game(300+g,3);if(standings(x.s).find(y=>y.id==='p0').rank===2)second=x.rec}
 assert.equal(verifySoloRecord(second).ok,false,'2nd of 3 is not enough');
});
test('Hall of Fame: one expert AI among the opponents is enough; the AIs are stored with the entry',()=>{
 let rec=null;for(let g=1;g<60&&!rec;g++){const x=game(500+g,3);if(standings(x.s)[0].id==='p0'&&standings(x.s)[0].rank===1&&standings(x.s).filter(y=>y.rank===1).length===1)rec=x.rec}
 assert.ok(rec,'found a 3-player win');
 const mixed=verifySoloRecord({...rec,levels:['normal','expert']});assert.ok(mixed.ok,mixed.error);assert.equal(mixed.entry.ais,'normal,expert');
 assert.equal(verifySoloRecord({...rec,levels:['normal','hard']}).ok,false,'no expert AI');
 assert.equal(verifySoloRecord({...rec,levels:['expert']}).ok,false,'one level per AI seat');
});
