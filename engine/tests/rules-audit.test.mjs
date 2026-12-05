// Rules audit against the published Splendor rules, checked by an independent reference in this file.
// Thousands of random positions: the engine must offer exactly the legal moves the rules allow (no more, no fewer),
// each move must have exactly the effect the rules describe, and games must end and be scored as the rules say.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,applyCommand,legalActions,viewFor,chooseAIAction,paymentOptions,score,total,bonuses,CARDS,NOBLES,COLORS,LEVELS} from '../dist/index.js';
const card=Object.fromEntries(CARDS.map(c=>[c.id,c])),noble=Object.fromEntries(NOBLES.map(n=>[n.id,n]));
const TOK=[...COLORS,'gold'];
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
const key=a=>JSON.stringify(a.type==='takeDifferent'?{...a,colors:[...a.colors].sort()}:a.type==='buy'?{type:'buy',cardId:a.cardId}:a);
function combos(xs,k){if(!k)return [[]];return xs.flatMap((x,i)=>combos(xs.slice(i+1),k-1).map(r=>[x,...r]))}
const market=s=>LEVELS.flatMap(l=>s.market[l]).filter(Boolean);
const need=(p,id)=>{const b=bonuses(p),c=card[id];return Object.fromEntries(COLORS.map(k=>[k,Math.max(0,c.cost[k]-b[k])]))};
const affordable=(p,id)=>{const n=need(p,id);return COLORS.reduce((g,k)=>g+Math.max(0,n[k]-p.tokens[k]),0)<=p.tokens.gold};
// Reference list of the actions the rules allow in the action phase.
function expected(s){const p=s.players[s.currentPlayer],out=new Set(),avail=COLORS.filter(c=>s.bank[c]>0);
 if(avail.length)for(const c of combos(avail,Math.min(3,avail.length)))out.add(key({type:'takeDifferent',colors:c}));
 for(const c of COLORS)if(s.bank[c]>=4)out.add(key({type:'takeDouble',color:c}));
 if(p.reserved.length<3){for(const id of market(s))out.add(key({type:'reserveMarket',cardId:id}));for(const l of LEVELS)if(s.decks[l].length)out.add(key({type:'reserveDeck',level:l}))}
 for(const id of [...market(s),...p.reserved.map(r=>r.cardId)])if(affordable(p,id))out.add(key({type:'buy',cardId:id}));
 if(!out.size)out.add(key({type:'pass'}));return out}
const eligible=(s,p)=>s.nobles.filter(n=>COLORS.every(k=>bonuses(p)[k]>=noble[n].requirements[k]));

test('setup follows the rules for 2, 3 and 4 players',()=>{
 for(const [n,gems] of [[2,4],[3,5],[4,7]]){const s=createGame(Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+i})),{random:rng(n)});
  for(const c of COLORS)assert.equal(s.bank[c],gems,`${n}p ${c}`);assert.equal(s.bank.gold,5);assert.equal(s.nobles.length,n+1);
  for(const l of LEVELS)assert.equal(s.market[l].filter(Boolean).length,4);
  assert.equal(LEVELS.reduce((a,l)=>a+s.decks[l].length,0)+12,90);for(const p of s.players){assert.equal(total(p.tokens),0);assert.equal(p.purchased.length,0)}}
});

test('every position offers exactly the moves the rules allow, and each move has the right effect',()=>{
 let positions=0,moves=0,games=0,seen={double:0,fewerThan3:0,reserveNoGold:0,deckReserve:0,returns:0,nobleChoice:0,goldPay:0,emptySlot:0,full3:0};
 for(let g=0;g<70;g++){const n=2+g%3,r=rng(9000+g);let s=createGame(Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+i})),{random:r,firstPlayer:g%n});const turns=Array(n).fill(0);
  for(let k=0;k<700&&s.phase!=='finished';k++){const p=s.players[s.currentPlayer],id=p.id,legal=legalActions(s);positions++;
   if(s.phase==='action'){const got=new Set(legal.map(key)),want=expected(s);assert.deepEqual([...got].sort(),[...want].sort(),`game ${g} move ${k}: legal moves differ from the rules`);
    if(p.reserved.length===3)seen.full3++;if(market(s).length<12)seen.emptySlot++;}
   if(s.phase==='returnTokens'){seen.returns++;const over=total(p.tokens)-10;assert.ok(over>0);for(const a of legal)assert.equal(total(a.tokens),over)}
   if(s.phase==='chooseNoble'){seen.nobleChoice++;assert.ok(eligible(s,p).length>=2);assert.deepEqual(legal.map(a=>a.nobleId).sort(),eligible(s,p).sort())}
   // choose: mostly the normal AI (realistic games), sometimes a random legal move (odd corners)
   let a=k%4===0||g%5===0?legal[Math.floor(r()*legal.length)]:chooseAIAction(viewFor(s,id),g%2?'normal':'easy',{random:r});
   if(a.type==='buy'){const opts=paymentOptions(p,a.cardId);if(opts.length>1)a={...a,payment:opts[Math.floor(r()*opts.length)]};if(a.payment.gold)seen.goldPay++}
   const before=s,res=applyCommand(s,id,{expectedVersion:s.version,action:a});assert.ok(res.ok,`game ${g} move ${k}: ${res.message}`);s=res.state;moves++;
   const p0=before.players[before.currentPlayer],p1=s.players[before.currentPlayer],d=c=>(p1.tokens[c]-p0.tokens[c])||0;
   switch(a.type){
    case 'takeDifferent':{if(a.colors.length<3)seen.fewerThan3++;for(const c of TOK){const want=a.colors.includes(c)?1:0;assert.equal(d(c)+(s.phase==='returnTokens'?0:0),want,'take three: +1 of each chosen colour');assert.equal(before.bank[c]-s.bank[c],want)}break}
    case 'takeDouble':{seen.double++;assert.ok(before.bank[a.color]>=4,'two of a kind needs 4 in the supply');assert.equal(d(a.color),2);for(const c of TOK)if(c!==a.color)assert.equal(d(c),0);break}
    case 'reserveMarket':case 'reserveDeck':{const gotGold=before.bank.gold>0?1:0;if(!gotGold)seen.reserveNoGold++;assert.equal(d('gold'),gotGold,'reserving gives one gold if any is left');assert.equal(p1.reserved.length,p0.reserved.length+1);for(const c of COLORS)assert.equal(d(c),0);
     if(a.type==='reserveDeck'){seen.deckReserve++;assert.equal(p1.reserved.at(-1).cardId,before.decks[a.level][0],'deck reservation takes the top card');assert.equal(viewFor(s,s.players[(before.currentPlayer+1)%n].id).players[before.currentPlayer].reserved.at(-1).cardId,null,'other players cannot see it')}
     else{const l=card[a.cardId].level,i=before.market[l].indexOf(a.cardId);assert.equal(s.market[l][i],before.decks[l][0]??null,'empty market slot refilled from the same level')}break}
    case 'buy':{const n0=need(p0,a.cardId);let goldNeed=0;for(const c of COLORS){const paid=0-d(c)+0;assert.ok(paid>=0&&paid<=n0[c]);goldNeed+=n0[c]-paid;assert.equal(s.bank[c]-before.bank[c],paid,'paid tokens return to the supply')}assert.equal(0-d('gold')+0,goldNeed,'gold covers exactly the rest');
     assert.ok(p1.purchased.includes(a.cardId));assert.ok(!p1.reserved.some(x=>x.cardId===a.cardId));const l=card[a.cardId].level,i=before.market[l].indexOf(a.cardId);if(i>=0)assert.equal(s.market[l][i],before.decks[l][0]??null);break}
    case 'returnTokens':assert.equal(total(p1.tokens),10,'return down to exactly 10');break;
   }
   // nobles: visit at the end of the turn, at most one per turn, never while tokens are still over 10
   const nob=p1.nobles.length-p0.nobles.length;assert.ok(nob===0||nob===1);if(nob)assert.ok(eligible(before,p1).includes(p1.nobles.at(-1)),'the visiting noble was eligible');
   if(s.phase==='action'&&(s.currentPlayer!==before.currentPlayer||s.completedTurns!==before.completedTurns)&&a.type!=='resign'){turns[before.currentPlayer]++;assert.ok(total(p1.tokens)<=10,'turn never ends with more than 10 tokens');
    if(!(before.phase==='chooseNoble'))assert.ok(eligible(s,p1).length===0||p1.nobles.length>p0.nobles.length,'an eligible noble is not skipped')}
   if(s.phase==='finished'&&s.winners.length){turns[before.currentPlayer]++}
  }
  assert.equal(s.phase,'finished',`game ${g} ended`);games++;
  const scores=s.players.map(score),max=Math.max(...scores);
  if(max>=15){assert.ok(turns.every(t=>t===turns[0]),`game ${g}: everyone gets the same number of turns ${turns}`)}
  const tied=s.players.filter(p=>score(p)===max),fewest=Math.min(...tied.map(p=>p.purchased.length));
  assert.deepEqual([...s.winners].sort(),tied.filter(p=>p.purchased.length===fewest).map(p=>p.id).sort(),'most prestige wins; ties go to fewer cards')}
 console.log(`rules audit: ${games} games, ${positions} positions, ${moves} moves; corners seen`,JSON.stringify(seen));
 for(const k of ['double','reserveNoGold','deckReserve','returns','goldPay','emptySlot','full3'])assert.ok(seen[k]>0,'covered: '+k);
});

test('gold is a wildcard but can only be gained by reserving; it never counts as a bonus',()=>{
 let s=createGame([{id:'a',name:'A'},{id:'b',name:'B'}],{random:rng(3)});
 assert.ok(legalActions(s).every(a=>!(a.type==='takeDifferent'&&a.colors.includes('gold'))&&!(a.type==='takeDouble'&&a.color==='gold')),'no take action includes gold');
 const res=applyCommand(s,'a',{expectedVersion:s.version,action:{type:'takeDifferent',colors:['gold','white','blue']}});assert.equal(res.ok,false);
 const p=s.players[0];assert.equal(bonuses(p).gold??0,0);
});

test('a longer game to 18, 19 or 20 points ends only when that target is reached, and never gets stuck',()=>{
 assert.throws(()=>createGame([{id:'a',name:'A'},{id:'b',name:'B'}],{target:17}));
 for(const target of [18,19,20])for(const n of [2,3,4]){for(let g=0;g<6;g++){const r=rng(target*97+n*13+g);let s=createGame(Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+i})),{random:r,target});
  assert.equal(viewFor(s,'p0').target,target);let first=null;
  for(let k=0;k<3000&&s.phase!=='finished';k++){const id=s.players[s.currentPlayer].id;s=applyCommand(s,id,{expectedVersion:s.version,action:chooseAIAction(viewFor(s,id),g%2?'normal':'hard',{random:r})}).state;if(first===null&&s.finalRound!==null)first=Math.max(...s.players.map(score))}
  assert.equal(s.phase,'finished',`${target} points, ${n} players, game ${g} finished`);assert.ok(first>=target,'the last round starts only at the target');assert.ok(Math.max(...s.players.map(score))>=target)}}
});

test('several nobles at once: choose one this turn; the rest come at the end of your later turns (one per turn)',()=>{
 let s=createGame([{id:'a',name:'A'},{id:'b',name:'B'}],{random:rng(7),firstPlayer:0});const [n1]=s.nobles;
 const need={};for(const k of COLORS)need[k]=Math.max(...s.nobles.slice(0,2).map(n=>noble[n].requirements[k]));
 for(const k of COLORS)for(let i=0;i<need[k];i++){const l=LEVELS.find(l=>s.decks[l].some(id=>card[id].bonus===k));const id=s.decks[l].find(id=>card[id].bonus===k);s.decks[l].splice(s.decks[l].indexOf(id),1);s.players[0].purchased.push(id)}
 const act=(id,a)=>{const r=applyCommand(s,id,{expectedVersion:s.version,action:a});assert.ok(r.ok,r.message);s=r.state};
 const take=()=>legalActions(s).find(x=>x.type==='takeDifferent');const ret=()=>{if(s.phase==='returnTokens')act(s.players[s.currentPlayer].id,legalActions(s)[0])};
 const eligibleNow=eligible(s,s.players[0]).length;assert.ok(eligibleNow>=2);
 act('a',take());assert.equal(s.phase,'chooseNoble');act('a',{type:'chooseNoble',nobleId:n1});
 assert.equal(s.players[0].nobles.length,1,'only one noble this turn');assert.equal(s.players[s.currentPlayer].id,'b');
 let got=1;while(s.nobles.some(n=>eligible(s,s.players[0]).includes(n))){act('b',take());ret();act('a',take());ret();
  if(s.phase==='chooseNoble')act('a',{type:'chooseNoble',nobleId:legalActions(s)[0].nobleId});got++;assert.equal(s.players[0].nobles.length,got,'exactly one more noble at the end of each later turn')}
 assert.equal(s.players[0].nobles.length,eligibleNow);
});
