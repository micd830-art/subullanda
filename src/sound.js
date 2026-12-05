// Sound effects synthesized with the Web Audio API: no audio files to load or license.
// Melodic cues use a C-D-F-G-A pentatonic set (close to the Korean pyeongjo mode).
export const SFX=(()=>{
 let ctx=null,master=null,enabled=true,volume=.6;
 const buffers=new WeakMap();
 function chain(c){const comp=c.createDynamicsCompressor();comp.threshold.value=-14;comp.knee.value=12;comp.ratio.value=4;const g=c.createGain();g.gain.value=1;g.connect(comp);comp.connect(c.destination);return g;}
 function live(){if(!ctx){const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(!AC)return null;try{ctx=new AC();master=chain(ctx);}catch{return null;}}if(ctx.state==='suspended')ctx.resume().catch(()=>{});return ctx;}
 function env(g,t,peak,attack,decay){g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(peak,.0002),t+attack);g.gain.exponentialRampToValueAtTime(.0001,t+attack+decay);}
 function tone(c,out,t,f,{type='sine',peak=.2,attack=.004,decay=.2,slide=0}={}){const o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(f,t);if(slide)o.frequency.exponentialRampToValueAtTime(slide,t+attack+decay);env(g,t,peak,attack,decay);o.connect(g);g.connect(out);o.start(t);o.stop(t+attack+decay+.05);}
 function noise(c,out,t,{dur=.18,peak=.12,type='bandpass',f0=700,f1=2600,q=1.1}={}){let b=buffers.get(c);if(!b){b=c.createBuffer(1,Math.floor(c.sampleRate*.6),c.sampleRate);const d=b.getChannelData(0);let seed=7;for(let i=0;i<d.length;i++){seed=(seed*16807)%2147483647;d[i]=seed/1073741823.5-1;}buffers.set(c,b);}const s=c.createBufferSource();s.buffer=b;const fl=c.createBiquadFilter();fl.type=type;fl.Q.value=q;fl.frequency.setValueAtTime(f0,t);fl.frequency.exponentialRampToValueAtTime(f1,t+dur);const g=c.createGain();env(g,t,peak,.012,dur);s.connect(fl);fl.connect(g);g.connect(out);s.start(t);s.stop(t+dur+.05);}
 // Metallic partial sets: a small coin and a large temple bell.
 const coin=(c,o,t,k,p=1)=>[[1,1,.16],[1.47,.55,.12],[2.09,.35,.09],[2.76,.2,.07]].forEach(([r,a,d])=>tone(c,o,t,2100*p*r,{peak:.085*k*a,attack:.002,decay:d}));
 const bell=(c,o,t,k,f=392)=>[[1,1,1.8],[2,.45,1.3],[2.76,.32,1],[5.4,.16,.6],[8.93,.08,.35]].forEach(([r,a,d])=>tone(c,o,t,f*r,{peak:.11*k*a,attack:.003,decay:d}));
 const chime=(c,o,t,k,notes,gap=.11,peak=.09,decay=.45)=>notes.forEach((f,i)=>{tone(c,o,t+i*gap,f,{peak:peak*k,decay});tone(c,o,t+i*gap,f*2,{peak:peak*.22*k,decay:decay*.6});});
 const drum=(c,o,t,k)=>{tone(c,o,t,118,{peak:.22*k,attack:.003,decay:.36,slide:58});noise(c,o,t,{dur:.1,peak:.04*k,type:'lowpass',f0:900,f1:300,q:.7});};
 const V={
  pick:(c,o,t,k)=>{tone(c,o,t,1320,{type:'triangle',peak:.17*k,decay:.045});tone(c,o,t,2640,{peak:.05*k,decay:.03});},
  unpick:(c,o,t,k)=>tone(c,o,t,990,{type:'triangle',peak:.15*k,decay:.05}),
  take:(c,o,t,k)=>{coin(c,o,t,k,1);coin(c,o,t+.07,k,1.12);coin(c,o,t+.15,k,.94);},
  ret:(c,o,t,k)=>{coin(c,o,t,k*.8,.8);coin(c,o,t+.09,k*.7,.72);},
  buy:(c,o,t,k)=>{noise(c,o,t,{dur:.16,peak:.11*k,f0:600,f1:3200});chime(c,o,t+.08,k,[784,1046.5],.09,.085,.5);},
  reserve:(c,o,t,k)=>{noise(c,o,t,{dur:.14,peak:.1*k,f0:500,f1:1800});coin(c,o,t+.1,k,1.25);},
  noble:(c,o,t,k)=>{bell(c,o,t,k,392);chime(c,o,t+.35,k*.8,[1174.7,1568],.1,.05,.6);},
  turn:(c,o,t,k)=>chime(c,o,t,k,[587.3,880],.12,.08,.35),
  final:(c,o,t,k)=>{drum(c,o,t,k);drum(c,o,t+.28,k);},
  pass:(c,o,t,k)=>tone(c,o,t,660,{type:'triangle',peak:.14*k,decay:.08,slide:520}),
  invalid:(c,o,t,k)=>{tone(c,o,t,220,{type:'triangle',peak:.09*k,decay:.12,slide:185});tone(c,o,t+.1,165,{type:'triangle',peak:.08*k,decay:.16});},
  resign:(c,o,t,k)=>chime(c,o,t,k,[440,392,349.2,293.7],.14,.07,.3),
  win:(c,o,t,k)=>{chime(c,o,t,k,[523.3,587.3,698.5,784,880,1046.5],.085,.08,.4);[523.3,698.5,880,1046.5].forEach(f=>tone(c,o,t+.6,f,{type:'triangle',peak:.045*k,attack:.02,decay:1.4}));bell(c,o,t+.6,k*.7,523.3);},
  lose:(c,o,t,k)=>chime(c,o,t,k,[440,392,349.2,293.7],.17,.07,.55),
  chat:(c,o,t,k)=>{tone(c,o,t,1046.5,{peak:.06*k,decay:.12});tone(c,o,t+.08,1396.9,{peak:.045*k,decay:.16});},
  tick:(c,o,t,k)=>tone(c,o,t,1760,{type:'square',peak:.035*k,attack:.001,decay:.03}),
  boom:(c,o,t,k)=>{tone(c,o,t,92,{peak:.32*k,attack:.002,decay:.5,slide:38});noise(c,o,t,{dur:.32,peak:.17*k,type:'lowpass',f0:2200,f1:180,q:.6});},
  medal:(c,o,t,k)=>{chime(c,o,t,k,[1568,2093,2637],.05,.045,.28);coin(c,o,t+.16,k*.8,1.3);},
 };
 return {
  names:Object.keys(V),
  set(p){if('enabled' in p)enabled=!!p.enabled;if('volume' in p)volume=Math.max(0,Math.min(1,p.volume/100));},
  play(name,scale=1){if(!enabled||!volume||!V[name])return;const c=live();if(!c)return;try{V[name](c,master,c.currentTime+.01,scale*volume);}catch{}},
  // Renders one effect offline (used by the browser test to check every sound is audible and unclipped).
  async render(name,sampleRate=22050,seconds=2.5){const OC=globalThis.OfflineAudioContext;const c=new OC(1,Math.floor(sampleRate*seconds),sampleRate);V[name](c,chain(c),.01,1);const buf=await c.startRendering();return buf.getChannelData(0);},
 };
})();
