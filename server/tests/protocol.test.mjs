import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,applyCommand,chooseAIAction,viewFor,LEVELS as DECKS} from '../../engine/dist/index.js';
import {snapshot,cleanAction,cleanSettings,publicAction} from '../protocol.js';
import {logEntryOf} from '../../src/record.js';
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
// Every message a seat could receive during many random games must not contain a hidden card id:
// cards still in a deck, or cards another seat holds in reserve.
test('room snapshots never leak deck order or other seats’ reserved cards',()=>{
 let views=0;
 for(let g=0;g<90;g++){
  const n=2+g%3,r=rng(1000+g),players=Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+i}));
  let s=createGame(players,{random:r,firstPlayer:g%n});
  const room={code:'ABCDE',status:'playing',host:0,settings:{size:n,ai:'normal',timer:30},reason:'',seats:players.map(p=>({name:p.name,ai:null,left:false})),g:s,log:[],last:null,startedAt:1,endedAt:0,deadline:5000};
  for(let k=0;k<400&&s.phase!=='finished';k++){
   const seat=s.currentPlayer,id=s.players[seat].id,lv=k%7===0?'easy':'normal';
   const a=g%11===5&&k===40?{type:'resign'}:chooseAIAction(viewFor(s,id),lv,{random:r});
   const res=applyCommand(s,id,{expectedVersion:s.version,action:a});assert.ok(res.ok,res.message);
   room.log.push(logEntryOf(s,res.state,a,seat,k*1000,500));s=res.state;room.g=s;room.last={seat,a,v:s.version,auto:null};
   if(s.phase==='finished')room.status='finished';
   for(let viewer=0;viewer<n;viewer++){
    const hidden=new Set([...DECKS.flatMap(l=>s.decks[l]),...s.players.filter((_,i)=>i!==viewer).flatMap(p=>p.reserved.map(x=>x.cardId))]);
    const text=JSON.stringify(snapshot(room,viewer,()=>true,2000));views++;
    for(const id of text.match(/"[^"]+"/g))assert.ok(!hidden.has(id.slice(1,-1)),`seat ${viewer} saw hidden card ${id} (game ${g}, move ${k})`);
   }
  }
  assert.equal(s.phase,'finished');
 }
 console.log('leak test: checked',views,'seat views');assert.ok(views>20000,'checked '+views+' views');
});
test('actions are whitelisted and coerced before the engine sees them',()=>{
 assert.deepEqual(cleanAction({type:'takeDifferent',colors:['white','blue','green','red'],extra:1}),{type:'takeDifferent',colors:['white','blue','green']});
 assert.deepEqual(cleanAction({type:'buy',cardId:'x'.repeat(40),payment:{white:'2',gold:1,hack:9},__proto__:{}}),{type:'buy',cardId:'x'.repeat(16),payment:{white:2,gold:1}});
 assert.deepEqual(cleanAction({type:'returnTokens',tokens:[1,2]}),{type:'returnTokens',tokens:{}});
 assert.equal(cleanAction({type:'resign'}),null);
 assert.equal(cleanAction('pass'),null);
 assert.deepEqual(publicAction({type:'reserveMarket',cardId:'1-01'},0,1),{type:'reserveMarket'});
 assert.deepEqual(publicAction({type:'reserveMarket',cardId:'1-01'},1,1),{type:'reserveMarket',cardId:'1-01'});
});
test('room settings are clamped to allowed values',()=>{
 assert.deepEqual(cleanSettings({size:9,ai:'god',timer:7,target:17},1),{size:4,ai:'normal',timer:0,target:15});
 assert.deepEqual(cleanSettings({size:2,ai:'expert',timer:60,target:20},3),{size:3,ai:'expert',timer:60,target:20});
 assert.deepEqual(cleanSettings(null,1),{size:4,ai:'normal',timer:0,target:15});
});
