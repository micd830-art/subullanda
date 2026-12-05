// Online rooms (Cloudflare Worker + one Durable Object per room): create/join over HTTP, then one WebSocket per seat.
// The seat token is kept per room code in localStorage, so a reload or an invite link returns to the same seat.
export const Online=(()=>{
 const STORE='subullan-rooms',WEEK=7*864e5;
 let ws=null,code='',token='',tries=0,retryTimer=0,pingTimer=0,wanted=false,h={};
 const saved=()=>{try{return JSON.parse(localStorage.getItem(STORE))||{}}catch{return {}}};
 const write=s=>{try{localStorage.setItem(STORE,JSON.stringify(s))}catch{}};
 function remember(c,t){const s=saved(),now=Date.now();for(const k in s)if(now-s[k].at>WEEK)delete s[k];s[c]={token:t,at:now};write(s)}
 function forget(c){const s=saved();delete s[c];write(s)}
 async function api(path,body){
  let r;try{r=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})}catch{throw Object.assign(new Error('서버에 연결할 수 없습니다. 인터넷 연결을 확인하세요.'),{status:0})}
  let d={};try{d=await r.json()}catch{}
  if(!r.ok)throw Object.assign(new Error(d.error||'요청을 처리하지 못했습니다.'),{status:r.status});
  return d;
 }
 async function create(name,settings){const d=await api('/api/rooms',{name,settings});remember(d.code,d.token);open(d.code,d.token);return d}
 async function join(c,name){const t=saved()[c]?.token;const d=await api(`/api/rooms/${c}/join`,{name,token:t});remember(d.code,d.token);open(d.code,d.token);return d}
 function open(c,t){stop();code=c;token=t;wanted=true;tries=0;connect()}
 function stop(){wanted=false;clearTimeout(retryTimer);clearInterval(pingTimer);const s=ws;ws=null;if(s)try{s.close(1000,'pause')}catch{}}
 function gone(text){wanted=false;clearInterval(pingTimer);ws=null;h.gone?.(text)}
 function connect(){
  if(!wanted)return;
  const s=new WebSocket(`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/api/rooms/${code}/ws?token=${encodeURIComponent(token)}`);ws=s;
  s.onopen=()=>{if(ws!==s)return;tries=0;h.status?.('open');clearInterval(pingTimer);pingTimer=setInterval(()=>send({t:'ping'}),25000)};
  s.onmessage=e=>{if(ws!==s)return;let m;try{m=JSON.parse(e.data)}catch{return}h.message?.(m)};
  s.onclose=async e=>{
   if(ws!==s)return;clearInterval(pingTimer);ws=null;if(!wanted)return;
   if(e.reason==='left')return gone('');
   if(e.reason==='closed'){forget(code);return gone('방이 닫혔습니다.')}
   if(e.code===1008){forget(code);return gone('이 방에서 내 자리를 찾을 수 없습니다.')}
   h.status?.('retry');
   // After repeated failures, ask the server whether the room and seat still exist.
   if(e.code!==4000&&tries>=2){try{await api(`/api/rooms/${code}/join`,{token})}catch(err){if(err.status===404||err.status===409){forget(code);return gone(err.status===404?'방을 찾을 수 없습니다. 방이 닫혔을 수 있습니다.':'이 방에서 내 자리를 찾을 수 없습니다.')}}}
   const wait=e.code===4000?200:Math.min(10000,800*2**tries++);
   clearTimeout(retryTimer);retryTimer=setTimeout(connect,wait);
  };
 }
 function send(o){if(ws&&ws.readyState===1){ws.send(JSON.stringify(o));return true}return false}
 // Quit the room for good (the server frees or hands the seat to the AI).
 function leave(){send({t:'leave'});forget(code);const s=ws;wanted=false;ws=null;clearInterval(pingTimer);clearTimeout(retryTimer);setTimeout(()=>{try{s?.close(1000,'bye')}catch{}},400)}
 // Step away but keep the seat (come back from the home screen or the invite link).
 function pause(){stop()}
 function rooms(){const s=saved(),now=Date.now();return Object.entries(s).filter(([,v])=>now-v.at<WEEK).sort((a,b)=>b[1].at-a[1].at).map(([c])=>c)}
 return {create,join,send,leave,pause,rooms,forget,on(x){h=x},code:()=>code,active:()=>wanted,connected:()=>!!ws&&ws.readyState===1};
})();
