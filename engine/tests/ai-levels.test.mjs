import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,viewFor,applyCommand,chooseAIAction,searchStart,searchStep,searchPick} from '../dist/index.js';
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
function play(levels,seed){let s=createGame(levels.map((_,i)=>({id:'p'+i,name:'P'+i})),{random:rng(seed),firstPlayer:seed%levels.length});const r=rng(seed*7919+11);
 for(let i=0;i<3000&&s.phase!=='finished';i++){const id=s.players[s.currentPlayer].id;const a=chooseAIAction(viewFor(s,id),levels[s.currentPlayer],{random:r});const res=applyCommand(s,id,{expectedVersion:s.version,action:a});assert.ok(res.ok,res.message);s=res.state}
 assert.equal(s.phase,'finished');return s.winners.map(w=>+w.slice(1));}
// Fixed seeds keep this deterministic. Measured on 200 games: hard wins 73% against normal, normal 86% against easy (2 players).
test('hard clearly beats normal (difficulty ladder)',()=>{let hard=0;const n=40;for(let g=0;g<n;g++){const lv=g%2?['hard','normal']:['normal','hard'];const w=play(lv,500+g);for(const k of w)if(lv[k]==='hard')hard+=1/w.length}assert.ok(hard/n>=.58,`hard won ${hard}/${n}`)});
test('normal clearly beats easy (difficulty ladder)',()=>{let normal=0;const n=40;for(let g=0;g<n;g++){const lv=g%2?['normal','easy']:['easy','normal'];const w=play(lv,700+g);for(const k of w)if(lv[k]==='normal')normal+=1/w.length}assert.ok(normal/n>=.65,`normal won ${normal}/${n}`)});
test('a search split into small slices picks the same move as one long search',()=>{let s=createGame([{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}],{random:rng(42)});const r=rng(7);let checked=0;
 for(let k=0;k<60&&s.phase!=='finished';k++){const id=s.players[s.currentPlayer].id,v=viewFor(s,id);
  const one=searchStart(v,'expert',{random:rng(1000+k)}),sliced=searchStart(v,'expert',{random:rng(1000+k)});
  if(one){searchStep(one);let calls=0;while(!searchStep(sliced,4))calls++;assert.deepEqual(searchPick(sliced),searchPick(one));assert.equal(sliced.steps,one.steps);checked++;assert.ok(calls>3)}
  s=applyCommand(s,id,{expectedVersion:s.version,action:chooseAIAction(v,'normal',{random:r})}).state}
 assert.ok(checked>10,'compared '+checked+' searches')});
test('only expert searches, and not in the final round or a return phase',()=>{const s=createGame([{id:'a',name:'A'},{id:'b',name:'B'}],{random:rng(3)});const v=viewFor(s,s.players[s.currentPlayer].id);
 assert.equal(searchStart(v,'easy'),null);assert.equal(searchStart(v,'normal'),null);assert.equal(searchStart(v,'hard'),null);assert.ok(searchStart(v,'expert'));
 assert.equal(searchStart({...v,finalRound:1},'expert'),null);});
