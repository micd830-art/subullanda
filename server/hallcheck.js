// Pure check of a submitted solo game for the Hall of Fame (no Cloudflare APIs, so Node tests can use it).
import {replay,assertInvariants,score,targetOf,TARGETS,COLORS,LEVELS,total,standings} from '../engine/dist/index.js';
// Hall of Fame (v6.1): single-player games with at least one expert AI among the opponents.
// "Beating" them: 1st place, whatever the number of players (v6.3; a top-three finish with 4 players counted before).
export const hallLimit=n=>1;
import {cleanAction,clip,LEVELS as AI_LEVELS} from './protocol.js';
const MAX_MS=6*3600*1000;
export function verifySoloRecord(rec){
 const no=error=>({ok:false,error});
 if(!rec||typeof rec!=='object')return no('기록 형식이 올바르지 않습니다.');
 const name=clip(rec.name,12);if(!name)return no('이름을 입력하세요.');
 if(!Array.isArray(rec.levels)||!rec.levels.length||rec.levels.some(l=>!AI_LEVELS.includes(l)))return no('기록 형식이 올바르지 않습니다.');
 if(!rec.levels.includes('expert'))return no('전문가 AI가 한 명 이상 있는 판만 올릴 수 있습니다.');
 const s0=rec.start,moves=rec.moves;
 if(!s0||typeof s0!=='object'||!Array.isArray(s0.players)||!Array.isArray(moves)||moves.length>900)return no('기록 형식이 올바르지 않습니다.');
 const n=s0.players.length;if(n<2||n>4||rec.levels.length!==n-1)return no('인원이 맞지 않습니다.');
 try{assertInvariants(s0)}catch{return no('첫 배치가 올바르지 않습니다.')}
 // must be a fresh deal: nothing taken yet, the supply and the table as the rules set them up
 const gems=n===2?4:n===3?5:7;
 const fresh=s0.version===0&&s0.phase==='action'&&s0.round===1&&s0.completedTurns===0&&s0.finalRound===null&&!(s0.resigned??[]).length&&
  s0.players.every(p=>total(p.tokens)===0&&!p.purchased.length&&!p.reserved.length&&!p.nobles.length)&&
  COLORS.every(c=>s0.bank[c]===gems)&&s0.bank.gold===5&&s0.nobles.length===n+1&&LEVELS.every(l=>s0.market[l].length===4&&s0.market[l].every(Boolean))&&
  TARGETS.includes(targetOf(s0));
 if(!fresh)return no('처음부터 둔 판이 아닙니다.');
 const seat=Number.isInteger(rec.seat)?rec.seat:0;if(seat<0||seat>=n)return no('자리가 맞지 않습니다.');
 let s;try{s=replay(s0,moves.map(m=>({p:Number(m?.p),a:cleanAction(m?.a)})))}catch{return no('규칙에 맞지 않는 수가 있습니다.')}
 const me=s.players[seat],st=standings(s),mine=st.find(x=>x.id===me.id);
 if(s.phase!=='finished'||!mine||mine.resigned||mine.rank>hallLimit(n))return no('기록할 수 없는 판입니다.');
 return {ok:true,entry:{name,mode:'solo',ais:rec.levels.join(','),players:n,target:targetOf(s),score:score(me),rank:mine.rank,rounds:s.round,ms:Math.max(0,Math.min(MAX_MS,Math.round(Number(rec.ms)||0))),shared:st.filter(x=>x.rank===mine.rank).length>1}};
}
