import {COLORS,card,score,standings,bonuses} from '../engine/dist/index.js';
import {THEME} from './theme.js';
// Result screen: Olympic podium, this game's records, statistics and charts.
// Input: {state, log, elapsed, mode, bots, tab, me?, reason?}. me = the viewing player's id (solo/online); state may be an online seat view. The log holds one entry per command (see app.js logEntry).
export const Results=(()=>{
 // Player identity hues (categorical slots 1-4, stepped for the hanji dialog surface #f7f1e3; dataviz validator: all checks pass, >=3:1).
 const SERIES=['#257de0','#c75a1c','#00876f','#a87300'];
 const MEDAL={1:['금메달','#fbe39b','#c8962f','#7a5414'],2:['은메달','#f6f7f9','#aab3c0','#5f6878'],3:['동메달','#f2c09a','#b8713f','#6e3c1d']};
 const HAN={1:'壹',2:'貳',3:'參'};
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const clock=ms=>{let s=Math.floor(Math.max(ms,0)/1000);const h=Math.floor(s/3600),m=Math.floor(s%3600/60);s%=60;return h?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;};
 const secs=ms=>ms>=60000?clock(ms):`${(ms/1000).toFixed(ms<10000?1:0)}초`;
 const gem=c=>`<img class="gem-ico" src="assets/sm/tokens/${c}.webp?v=5.7" alt="${THEME.resources[c].name}">`;
 const key=i=>`<i class="pkey" style="background:${SERIES[i]}"></i>`;
 let uid=0;
 // Medal as a Joseon coin (yeopjeon: round with a square hole) hung from a red braided cord with a knot (maedeup).
 function medalSvg(rank){const [label,hi,mid,lo]=MEDAL[rank],g=`mg${++uid}`;return `<svg class="medal" viewBox="0 0 44 64" role="img" aria-label="${label}"><defs><radialGradient id="${g}" cx="36%" cy="30%" r="75%"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></radialGradient></defs><path d="M13 0 C15 7 18 11 22 14 M31 0 C29 7 26 11 22 14" fill="none" stroke="#9e2b2b" stroke-width="2.4" stroke-linecap="round"/><path d="M13 0 C15 7 18 11 22 14 M31 0 C29 7 26 11 22 14" fill="none" stroke="#e07a6a" stroke-width=".7" stroke-dasharray="1.2 1.6" stroke-linecap="round"/><path d="M22 10.5 L25.5 14.5 L22 18.5 L18.5 14.5Z" fill="#b8342f" stroke="#7a1f1f" stroke-width=".8"/><path d="M22 18.5V23" stroke="#9e2b2b" stroke-width="2"/><path fill-rule="evenodd" d="M22 23a17 17 0 1 0 0.001 0ZM18 37h8v8h-8Z" fill="url(#${g})" stroke="${lo}" stroke-width="1"/><circle cx="22" cy="41" r="13.6" fill="none" stroke="${lo}" stroke-opacity=".55" stroke-width=".8"/><rect x="16.6" y="35.6" width="10.8" height="10.8" fill="none" stroke="${lo}" stroke-opacity=".6" stroke-width=".8"/><g font-family="'Noto Serif KR','Noto Serif CJK KR','AppleMyungjo','Batang',serif" font-weight="700" font-size="7.6" fill="${lo}" text-anchor="middle"><text x="22" y="33.4">${HAN[rank]}</text><text x="22" y="54.6">等</text><text x="11.6" y="44">名</text><text x="32.4" y="44">聲</text></g></svg>`;}
 function players(ctx){const {state:s,log=[],mode,bots={}}=ctx,out=s.resigned??[];
  const per=s.players.map((p,i)=>({i,id:p.id,name:p.name,score:score(p),cards:[1,2,3].map(l=>p.purchased.filter(id=>card(id).level===l).length),nobles:p.nobles.length,bon:bonuses(p),reserves:0,taken:0,gold:0,turns:0,time:0,longest:0,resigned:out.includes(p.id),resignRound:null,ai:!!bots[p.id],level:bots[p.id]}));
  for(const x of log){const q=per[x.p];if(!q)continue;if(x.a==='takeDifferent'||x.a==='takeDouble')q.taken+=x.n||0;else if(x.a==='reserveMarket'||x.a==='reserveDeck')q.reserves++;else if(x.a==='buy')q.gold+=x.g||0;else if(x.a==='resign')q.resignRound=x.r;if(typeof x.d==='number'){q.turns++;q.time+=x.d;q.longest=Math.max(q.longest,x.d);}}
  return per;}
 function endReason(ctx,per){if(ctx.reason)return ctx.reason;const out=ctx.state.resigned??[];const live=per.filter(q=>!q.resigned);if(out.length&&live.length===1)return '기권으로 종료';const goal=ctx.state.target??15;return Math.max(...live.map(q=>q.score))>=goal?`${goal}점 도달`:'둘 수 있는 행동이 없어 종료';}
 function head(ctx,st,per){const winners=st.filter(x=>x.rank===1&&!x.resigned).map(x=>per.find(q=>q.id===x.id).name);const shared=winners.length>1;let title,sub='';
  const me=ctx.me?st.find(x=>x.id===ctx.me):null;if(me){if(me.rank===1&&!me.resigned)title=shared?'공동 승리!':'승리!';else{title=me.resigned?`${me.rank}위 · 기권`:`${me.rank}위`;sub=`우승 ${winners.map(esc).join(' · ')}`;}}
  else title=`${winners.map(esc).join(' · ')} ${shared?'공동 승리':'승리'}`;
  return `<div class="result-head"><h2 class="result-title hyeonpan">${title}</h2>${sub?`<p class="result-sub">${sub}</p>`:''}<p class="result-meta">플레이 시간 <b>${clock(ctx.elapsed)}</b> · ${ctx.state.round}라운드 · ${endReason(ctx,per)}</p></div>`;}
 function podium(st,per){const n=per.length,byId=Object.fromEntries(per.map(q=>[q.id,q]));const onPodium=st.filter(x=>!x.resigned&&x.rank<=(n===2?1:3));const cols=n===2?[1]:[2,1,3];
  const col=r=>{const who=onPodium.filter(x=>x.rank===r);if(!who.length)return `<div class="podium-col empty"></div>`;return `<div class="podium-col r${r}"><div class="medalists">${who.map(x=>{const q=byId[x.id];return `<div class="medalist">${medalSvg(r)}<span class="pname">${key(q.i)}${esc(q.name)}</span><b>${q.score}점</b></div>`;}).join('')}</div><div class="step rank${r}"><span class="han">${HAN[r]}</span><small>${r}위</small></div></div>`;};
  const rest=st.filter(x=>!onPodium.includes(x));
  return `<div class="podium ${n===2?'single':''}">${cols.map(col).join('')}<div class="podium-base" aria-hidden="true"></div></div>${rest.length?`<ol class="others">${rest.map(x=>{const q=byId[x.id];return `<li class="${q.resigned?'out':''}"><span class="orank">${x.rank}위</span><span class="pname">${key(q.i)}${esc(q.name)}${q.resigned?'<em>기권 · 관전</em>':''}</span><b>${q.score}점</b></li>`;}).join('')}</ol>`:''}`;}
 function highlights(ctx,per){const log=ctx.log||[],name=i=>esc(per[i]?.name??''),out=[];
  const fb=log.find(x=>x.a==='buy');if(fb)out.push(['첫 카드 구매',name(fb.p),`${fb.r}라운드`]);
  const fn=log.find(x=>x.nb);if(fn)out.push(['첫 귀족 방문',name(fn.p),`${fn.r}라운드`]);
  let best=null;for(const x of log)if(x.a==='buy'){const c=card(x.id);if(!best||c.prestige>best.c.prestige)best={x,c};}
  if(best&&best.c.prestige>0)out.push(['최고 점수 카드',name(best.x.p),`${best.c.prestige}점 · ${best.c.level}단계 · ${best.x.r}라운드`]);
  let leader=null,changes=0;for(const x of log){const m=Math.max(...x.s);if(!m)continue;const top=x.s.flatMap((v,i)=>v===m?[i]:[]);if(top.length!==1)continue;if(leader!==null&&top[0]!==leader)changes++;leader=top[0];}
  if(log.length)out.push(['선두 교체',`${changes}회`,changes?'단독 선두가 바뀐 횟수':'처음 앞선 사람이 끝까지 선두']);
  const lt=per.filter(q=>!q.ai&&q.longest).sort((a,b)=>b.longest-a.longest)[0];if(lt)out.push(['가장 긴 차례',esc(lt.name),secs(lt.longest)]);
  const tk=[...per].sort((a,b)=>b.taken-a.taken)[0];if(tk?.taken)out.push(['교역품 최다 획득',esc(tk.name),`${tk.taken}개`]);
  return out;}
 function stats(ctx,st,per){const rank=Object.fromEntries(st.map(x=>[x.id,x.rank]));const rows=[...per].sort((a,b)=>rank[a.id]-rank[b.id]);const hl=highlights(ctx,per);
  return `<div class="tiles"><div class="tile"><span>플레이 시간</span><b>${clock(ctx.elapsed)}</b></div><div class="tile"><span>라운드</span><b>${ctx.state.round}</b></div><div class="tile"><span>전체 차례</span><b>${ctx.state.completedTurns}</b></div></div>
  ${hl.length?`<h3>이 판의 기록</h3><div class="records">${hl.map(([l,v,s])=>`<div class="record"><span>${l}</span><b>${v}</b><small>${s}</small></div>`).join('')}</div>`:''}
  <h3>플레이어 통계</h3>${narrowStats(rows,rank)}<div class="table-scroll wide-only"><table class="stat-table"><thead><tr><th>순위</th><th>플레이어</th><th>점수</th><th>카드<small>1·2·3단계</small></th><th>귀족</th><th>예약</th><th>교역품 획득</th><th>금 사용</th><th>평균 차례</th></tr></thead><tbody>${rows.map(q=>`<tr class="${q.resigned?'out':''}"><td>${rank[q.id]}</td><td class="pname">${key(q.i)}${esc(q.name)}${q.ai?'<small> AI</small>':''}${q.resigned?'<small> 기권</small>':''}</td><td><b>${q.score}</b></td><td>${q.cards[0]+q.cards[1]+q.cards[2]}<small> (${q.cards.join('·')})</small></td><td>${q.nobles}</td><td>${q.reserves}</td><td>${q.taken}</td><td>${q.gold}</td><td>${q.ai||!q.turns?'—':secs(q.time/q.turns)}</td></tr>`).join('')}</tbody></table></div>
  <h3>보너스 구성 <small>구매한 카드의 영구 할인</small></h3>${bonusTable(per)}`;}
 // Same numbers, players as columns: fits a phone without sideways scrolling.
 function narrowStats(rows,rank){const avg=q=>q.ai||!q.turns?'—':secs(q.time/q.turns);const m=[['점수',q=>`<b>${q.score}</b>`],['카드',q=>`${q.cards[0]+q.cards[1]+q.cards[2]}<small> (${q.cards.join('·')})</small>`],['귀족',q=>q.nobles],['예약',q=>q.reserves],['교역품 획득',q=>q.taken],['금 사용',q=>q.gold],['평균 차례',avg]];
  return `<div class="narrow-only table-scroll"><table class="stat-table narrow"><thead><tr><th></th>${rows.map(q=>`<th class="${q.resigned?'out':''}"><span class="nrank">${rank[q.id]}위</span><span class="nname">${key(q.i)}${esc(q.name)}</span></th>`).join('')}</tr></thead><tbody>${m.map(([l,f])=>`<tr><td>${l}</td>${rows.map(q=>`<td class="${q.resigned?'out':''}">${f(q)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
 function bonusTable(per){const max=Math.max(1,...per.flatMap(q=>COLORS.map(c=>q.bon[c])));
  return `<div class="table-scroll"><table class="bonus-table"><thead><tr><th>플레이어</th>${COLORS.map(c=>`<th>${gem(c)}</th>`).join('')}</tr></thead><tbody>${per.map(q=>`<tr class="${q.resigned?'out':''}"><td class="pname">${key(q.i)}${esc(q.name)}</td>${COLORS.map(c=>`<td><span class="mini" aria-hidden="true"><i style="width:${(q.bon[c]/max*100).toFixed(1)}%"></i></span><b>${q.bon[c]}</b></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
 // Score at the end of each round, from the per-command snapshots in the log.
 function rounds(ctx){const log=ctx.log||[],n=ctx.state.players.length,R=ctx.state.round;const pts=[Array(n).fill(0)];let cur=Array(n).fill(0),k=0;for(let r=1;r<=R;r++){while(k<log.length&&log[k].r<=r)cur=log[k++].s;pts.push([...cur]);}return pts;}
 function graph(ctx,per){if(!(ctx.log||[]).length)return '<p class="muted">이 게임은 기록 기능이 추가되기 전에 시작되어 그래프가 없습니다.</p>';
  const pts=rounds(ctx),R=pts.length-1,W=Math.max(240,Math.min(560,Math.round(ctx.chartWidth||560))),H=W<420?210:250,L=30,RM=12,T=14,B=26;const top=Math.ceil(Math.max(15,...pts.flat())/5)*5;
  const x=r=>L+(R?r/R:0)*(W-L-RM),y=v=>T+(1-v/top)*(H-T-B);const last=q=>q.resigned&&q.resignRound?Math.min(q.resignRound,R):R;
  const grid=[];for(let v=0;v<=top;v+=5)grid.push(`<line class="${v===15?'grid goal':'grid'}" x1="${L}" x2="${W-RM}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${L-7}" y="${y(v)+4}" text-anchor="end">${v}</text>`);
  const step=Math.max(1,Math.ceil(R/(W<420?6:10)));for(let r=0;r<=R;r+=step)grid.push(`<text class="tick" x="${x(r)}" y="${H-10}" text-anchor="middle">${r}</text>`);
  const lines=per.map(q=>{const e=last(q),d=pts.slice(0,e+1).map((p,r)=>`${r?'L':'M'}${x(r).toFixed(1)} ${y(p[q.i]).toFixed(1)}`).join('');return `<path class="sline" d="${d}" stroke="${SERIES[q.i]}"/><circle class="send ${q.resigned?'hollow':''}" cx="${x(e)}" cy="${y(pts[e][q.i])}" r="4.5" ${q.resigned?`stroke="${SERIES[q.i]}"`:`fill="${SERIES[q.i]}"`}/>`;}).join('');
  const data={names:per.map(q=>q.name),out:per.map(q=>q.resigned?last(q):null),pts,W,L,RM,R};
  const table=`<details class="chart-table"><summary>표로 보기</summary><div class="table-scroll"><table class="stat-table"><thead><tr><th>라운드</th>${per.map(q=>`<th>${key(q.i)}${esc(q.name)}</th>`).join('')}</tr></thead><tbody>${pts.slice(1).map((p,r)=>`<tr><td>${r+1}</td>${p.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  return `<h3>라운드별 점수 <small>가로축: 라운드</small></h3><div class="legend">${per.map(q=>`<span>${`<i class="lkey" style="background:${SERIES[q.i]}"></i>`}${esc(q.name)} <b>${q.score}</b>${q.resigned?' <small>기권</small>':''}</span>`).join('')}</div>
  <div class="chart" tabindex="0" role="img" aria-label="라운드별 점수 추이. 아래 표로 보기에서 값을 확인할 수 있습니다." data-chart="${esc(JSON.stringify(data))}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${grid.join('')}${lines}<line class="cross" x1="0" x2="0" y1="${T}" y2="${H-B}" visibility="hidden"/><rect class="hit" x="${L}" y="0" width="${W-L-RM}" height="${H}" fill="transparent"/></svg><div class="chart-tip" hidden></div></div>${table}
  <p class="muted">가로선 15는 마지막 라운드가 시작되는 점수입니다.</p>`;}
 function view(ctx){const st=standings(ctx.state),per=players(ctx),tab=ctx.tab||'podium';
  const tabs=[['podium','순위'],['stats','기록·통계'],['graph','그래프']];
  return `${head(ctx,st,per)}<nav class="rtabs" role="tablist">${tabs.map(([k,l])=>`<button type="button" role="tab" data-a="rtab" data-tab="${k}" aria-selected="${tab===k}" class="${tab===k?'on':''}">${l}</button>`).join('')}</nav><div class="rpanel">${tab==='stats'?stats(ctx,st,per):tab==='graph'?graph(ctx,per):podium(st,per)}</div>`;}
 // Crosshair + tooltip for the score chart (values also reachable through the table view).
 function bind(root){for(const el of root.querySelectorAll('.chart[data-chart]')){if(el._bound)continue;el._bound=true;const d=JSON.parse(el.dataset.chart),svg=el.querySelector('svg'),cross=el.querySelector('.cross'),tip=el.querySelector('.chart-tip');let at=null;
  const show=r=>{at=r;const px=d.L+(d.R?r/d.R:0)*(d.W-d.L-d.RM);cross.setAttribute('x1',px);cross.setAttribute('x2',px);cross.setAttribute('visibility','visible');tip.replaceChildren();const h=document.createElement('div');h.className='tip-head';h.textContent=`${r}라운드`;tip.append(h);
   d.names.map((n,i)=>({n,i,v:d.pts[r][i],gone:d.out[i]!==null&&r>d.out[i]})).sort((a,b)=>(a.gone-b.gone)||(b.v-a.v)).forEach(({n,i,v,gone})=>{const row=document.createElement('div');row.className='tip-row';const k=document.createElement('i');k.className='lkey';k.style.background=SERIES[i];const b=document.createElement('b');b.textContent=gone?'기권':String(v);const s=document.createElement('span');s.textContent=n;row.append(k,b,s);tip.append(row);});
   tip.hidden=false;const box=el.getBoundingClientRect(),sx=box.width/d.W;let left=px*sx+12;if(left+tip.offsetWidth>box.width)left=px*sx-12-tip.offsetWidth;tip.style.left=`${Math.max(0,left)}px`;tip.style.top='8px';};
  const hide=()=>{at=null;cross.setAttribute('visibility','hidden');tip.hidden=true;};
  const fromEvent=e=>{const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const p=pt.matrixTransform(svg.getScreenCTM().inverse());return Math.max(0,Math.min(d.R,Math.round((p.x-d.L)/((d.W-d.L-d.RM)/Math.max(d.R,1)))));};
  svg.addEventListener('pointermove',e=>show(fromEvent(e)));svg.addEventListener('pointerdown',e=>show(fromEvent(e)));svg.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')hide();});
  el.addEventListener('focus',()=>show(d.R));el.addEventListener('blur',hide);el.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(Math.max(0,Math.min(d.R,(at??d.R)+(e.key==='ArrowLeft'?-1:1))));}});}}
 return {view,bind,SERIES};
})();
