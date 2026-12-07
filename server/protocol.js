// Pure helpers of the room protocol (no Cloudflare APIs), shared by room.js and the Node tests.
import {viewFor,TOKEN_COLORS} from '../engine/dist/index.js';
export const LEVELS=['easy','normal','hard','expert'];
export const TIMERS=[0,30,60,90,120];
export const TARGETS=[15,18,19,20];
export const clip=(s,n)=>String(s??'').replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim().slice(0,n);
export function cleanSettings(raw,humans){
 const s=raw&&typeof raw==='object'?raw:{};
 const size=Math.max(2,humans,Math.min(4,Math.floor(Number(s.size))||4));
 return {size:Math.min(4,size),ai:LEVELS.includes(s.ai)?s.ai:'normal',timer:TIMERS.includes(Number(s.timer))?Number(s.timer):0,target:TARGETS.includes(Number(s.target))?Number(s.target):15};
}
// Whitelist the fields of each action and coerce types; the engine does the real rule check.
export function cleanAction(a){
 if(!a||typeof a!=='object')return null;
 const tok=x=>{if(!x||typeof x!=='object'||Array.isArray(x))return undefined;const o={};for(const k of TOKEN_COLORS)if(x[k]!=null)o[k]=Number(x[k]);return o};
 const id=x=>String(x??'').slice(0,16);
 switch(a.type){
  case 'takeDifferent':return Array.isArray(a.colors)?{type:a.type,colors:a.colors.slice(0,3).map(String)}:null;
  case 'takeDouble':return {type:a.type,color:String(a.color)};
  case 'reserveMarket':return {type:a.type,cardId:id(a.cardId)};
  case 'reserveDeck':return {type:a.type,level:Number(a.level)};
  case 'buy':{const o={type:a.type,cardId:id(a.cardId)},p=tok(a.payment);if(p)o.payment=p;return o}
  case 'returnTokens':return {type:a.type,tokens:tok(a.tokens)??{}};
  case 'chooseNoble':return {type:a.type,nobleId:id(a.nobleId)};
  case 'pass':return {type:'pass'};
  default:return null;
 }
}
// What another seat may learn about a move. A card reserved from the market is not named again (same rule as viewFor).
export function publicAction(a,actor,viewer){if(actor===viewer||a.type!=='reserveMarket')return a;return {type:a.type}}
// The message one seat receives: room info, its own view of the game, time left this turn, the last move.
export function snapshot(r,seat,online,now){
 const g=r.g;
 return {t:'snap',
  room:{code:r.code,status:r.status,host:r.host,you:seat,settings:r.settings,reason:r.reason||'',
   seats:r.seats.map((s,i)=>({name:s.name,ai:s.ai||null,left:!!s.left,online:!s.ai&&!s.left&&online(i)})),
   elapsed:r.startedAt?((r.endedAt||now)-r.startedAt):0,running:r.status==='playing',hall:r.hall??[]},
  view:g?viewFor(g,g.players[seat]?.id??null):null,
  left:r.status==='playing'&&r.deadline?Math.max(0,r.deadline-now):0,
  turnLimit:r.settings.timer*1000,
  last:r.last?{seat:r.last.seat,a:publicAction(r.last.a,r.last.seat,seat),v:r.last.v,auto:r.last.auto||null}:null,
  log:r.status==='finished'||r.status==='ended'?r.log:undefined};
}

