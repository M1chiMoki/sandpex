// SandPex's seven original instrumental pieces: native audio playback keeps working in background tabs.
export const COSMOS_TRACKS=Object.freeze([
 {id:'first-light',title:'Первый свет',duration:86},
 {id:'blue-world',title:'Голубая планета',duration:61},
 {id:'solar-stream',title:'Солнечные потоки',duration:72.5},
 {id:'star-pulse',title:'Пульс звёзд',duration:57},
 {id:'nebula-giants',title:'Гиганты туманностей',duration:95},
 {id:'far-horizon',title:'За горизонтом',duration:54},
 {id:'weightless',title:'В невесомости',duration:105}
]);
const POSITION_KEY='sandpex-cosmos-score-v3',WIND_KEY='sandpex-cosmos-wind-v2',WIND_END=28,nearZero=.00001;
const available=id=>COSMOS_TRACKS.some(t=>t.id===id);
const byId=id=>COSMOS_TRACKS.find(t=>t.id===id);
const shuffle=a=>{const b=a.slice();for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b};
function savedScore(){try{const p=JSON.parse(localStorage.getItem(POSITION_KEY));if(p&&available(p.id)&&Number.isFinite(p.time)&&p.time>=0)return p}catch{}return null}
export class CosmosAudio{
 constructor(onUpdate=()=>{},onError=()=>{}){
  this.onUpdate=onUpdate;this.onError=onError;this.disposed=false;this.ctx=null;this.lastSave=0;this.switching=false;this.wanted=false;this.generation=0;this.started=false;
  this.media=new Audio();this.media.loop=false;this.media.preload='metadata';this.media.volume=.83;this.media.id='cosmos-ambient-player';this.media.hidden=true;this.media.setAttribute('aria-hidden','true');document.body.append(this.media);
  this.wind=new Audio(new URL('./cosmos-wind-intro.mp3?v=88',import.meta.url).href);this.wind.preload='none';this.wind.volume=.35;this.wind.hidden=true;this.wind.id='cosmos-wind-player';this.wind.setAttribute('aria-hidden','true');document.body.append(this.wind);
  try{this.windPosition=Math.min(WIND_END,Math.max(0,Number(localStorage.getItem(WIND_KEY))||0))}catch{this.windPosition=0}
  this.windStarted=false;this.wind.addEventListener('ended',()=>{this.windPosition=WIND_END;this.saveWind()});this.wind.addEventListener('timeupdate',()=>this.saveWind());
  this.media.addEventListener('loadedmetadata',()=>{if(this.disposed)return;this.switching=false;if(this.pendingSeek!==null){const t=this.pendingSeek;this.pendingSeek=null;try{this.media.currentTime=Math.max(0,Math.min(t,Math.max(0,this.media.duration-.05)))}catch{this.pendingSeek=t}}this.update()});
  this.media.addEventListener('timeupdate',()=>{if(this.disposed||this.switching)return;const t=Date.now();if(t-this.lastSave>=650)this.save();this.update()});
  this.media.addEventListener('pause',()=>{if(!this.switching&&!this.media.ended)this.save();this.update()});
  this.media.addEventListener('playing',()=>{this.started=true;this.update()});
  this.media.addEventListener('ended',()=>{if(this.disposed||!this.wanted)return;this.step(1,true).catch(e=>{this.wanted=false;this.onError(e)})});
  this.media.addEventListener('error',()=>{if(this.wanted&&!this.disposed){this.wanted=false;this.onError(Error('Не удалось загрузить композицию'))}});
  const stored=savedScore(),order=shuffle(COSMOS_TRACKS.map(t=>t.id)),id=stored?.id||order.shift();
  this.queue=stored&&Array.isArray(stored.queue)?[...new Set(stored.queue.filter(x=>available(x)&&x!==id))]:order.filter(x=>x!==id);
  this.history=stored&&Array.isArray(stored.history)?stored.history.filter(available).slice(-20):[];
  this.trackId=id;this.load(id,stored?.time||0);this.started=!!stored;
 }
 get active(){return byId(this.trackId)}
 info(){const pending=this.pendingSeek;return {id:this.trackId,title:this.active.title,duration:Number.isFinite(this.media.duration)&&!this.switching?this.media.duration:this.active.duration,time:pending!==null?pending:(this.switching?0:this.media.currentTime||0),playing:this.wanted&&!this.media.paused}}
 update(){if(!this.disposed)this.onUpdate(this.info())}
 load(id,pos=0){this.switching=true;this.generation++;this.media.pause();this.trackId=id;this.pendingSeek=Math.max(0,Math.min(pos,byId(id).duration-.05));this.media.src=new URL('./cosmos-'+id+'.mp3?v=90',import.meta.url).href;this.media.load();this.update()}
 saveWind(){if(this.disposed||!this.windStarted)return;this.windPosition=this.wind.ended?WIND_END:Math.max(this.windPosition,Math.min(WIND_END,this.wind.currentTime||0));try{localStorage.setItem(WIND_KEY,String(this.windPosition))}catch{}}
 save(){this.saveWind();if(this.disposed||!this.started)return;const {time}=this.info();if(!Number.isFinite(time)||time<0)return;try{localStorage.setItem(POSITION_KEY,JSON.stringify({id:this.trackId,time,queue:this.queue,history:this.history.slice(-20)}));this.lastSave=Date.now()}catch{}}
 startWind(){if(this.windPosition>=WIND_END)return;if(!this.windStarted){try{this.wind.currentTime=this.windPosition}catch{}}this.wind.play().then(()=>{this.windStarted=true;this.saveWind();if(!this.wanted)this.wind.pause()}).catch(()=>{})}
 async start(){if(this.disposed)throw Error('Звуковой проигрыватель закрыт');this.wanted=true;const token=this.generation;const playing=this.media.play();this.startWind();this.prepareEffect();try{await playing;if(this.disposed||token!==this.generation||!this.wanted)return;this.started=true;this.save();this.update()}catch(e){if(token===this.generation){this.wanted=false;this.wind.pause();this.update()}throw e}}
 pause(){this.wanted=false;this.media.pause();this.wind.pause();this.save();this.update();const c=this.ctx;this.ctx=null;if(c&&c.state!=='closed')c.close().catch(()=>{})}
 async choose(id,play=this.wanted,{record=true}={}){if(!available(id)||this.disposed)return;if(id!==this.trackId&&record){this.history.push(this.trackId);this.history=this.history.slice(-20)}this.queue=this.queue.filter(x=>x!==id);this.wanted=play;this.load(id,0);this.started=true;this.save();if(play){await this.start()}else this.update()}
 async step(direction=1,play=this.wanted){if(this.disposed)return;let id;if(direction<0){id=this.history.pop();if(!id||id===this.trackId){const i=COSMOS_TRACKS.findIndex(t=>t.id===this.trackId);id=COSMOS_TRACKS[(i+COSMOS_TRACKS.length-1)%COSMOS_TRACKS.length].id}this.queue.unshift(this.trackId);return this.choose(id,play,{record:false})}
  if(!this.queue.length)this.queue=shuffle(COSMOS_TRACKS.map(t=>t.id).filter(x=>x!==this.trackId));id=this.queue.shift();if(!id||id===this.trackId){this.queue=shuffle(COSMOS_TRACKS.map(t=>t.id).filter(x=>x!==this.trackId));id=this.queue.shift()}return this.choose(id,play)}
 seek(seconds){if(this.disposed||!Number.isFinite(seconds))return;const max=this.info().duration,t=Math.max(0,Math.min(seconds,Math.max(0,max-.05)));if(this.switching||this.media.readyState===0)this.pendingSeek=t;else try{this.media.currentTime=t;this.pendingSeek=null}catch{this.pendingSeek=t}this.started=true;this.save();this.update()}
 prepareEffect(){try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;if(this.ctx?.state==='closed')this.ctx=null;if(!this.ctx){const c=this.ctx=new AC(),master=this.master=c.createGain();master.gain.value=.67;master.connect(c.destination);const reverb=this.reverb=c.createConvolver(),ir=c.createBuffer(2,Math.floor(c.sampleRate*3),c.sampleRate);for(let k=0;k<2;k++){const a=ir.getChannelData(k);for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/a.length,2.7)*.18}reverb.buffer=ir;const wet=c.createGain();wet.gain.value=.48;reverb.connect(wet).connect(master)}if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{})}catch{}}
 bind(){if(this.media.paused||this.disposed||this.ctx?.state!=='running')return;const c=this.ctx,t=c.currentTime,bus=c.createGain();bus.gain.setValueAtTime(nearZero,t);bus.gain.exponentialRampToValueAtTime(.75,t+.22);bus.gain.exponentialRampToValueAtTime(nearZero,t+2.7);bus.connect(this.master);const wet=c.createGain();wet.gain.value=.68;bus.connect(wet).connect(this.reverb);const tones=[[43.65,.085,1.25],[65.4,.035,1.12],[87.3,.018,1.1],[174.6,.005,1.05]];let first;for(const [f,v,slide] of tones){const o=c.createOscillator(),g=c.createGain();o.type='sine';o.frequency.setValueAtTime(f*slide,t);o.frequency.exponentialRampToValueAtTime(f,t+.9);g.gain.value=v;o.connect(g).connect(bus);o.start(t);o.stop(t+2.8);first??=o}first.addEventListener('ended',()=>{bus.disconnect();wet.disconnect()},{once:true})}
 dispose(){if(this.disposed)return;this.pause();this.disposed=true;this.ctx?.close().catch(()=>{});this.ctx=null;this.media.removeAttribute('src');this.media.load();this.media.remove();this.wind.removeAttribute('src');this.wind.load();this.wind.remove()}
}

// Independently unlocked, gentle notification effects. Music need not be playing.
export class CosmosEffects{
 constructor(){this.ctx=null;this.last={birth:0,bind:0};this.pending=null}
 unlock(){try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;if(!this.ctx){const c=this.ctx=new AC();this.master=c.createGain();this.master.gain.value=.8;this.master.connect(c.destination);const reverb=c.createConvolver(),ir=c.createBuffer(2,Math.floor(c.sampleRate*2.7),c.sampleRate);for(let k=0;k<2;k++){const a=ir.getChannelData(k);for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/a.length,2.1)*.12}reverb.buffer=ir;this.wet=c.createGain();this.wet.gain.value=.45;reverb.connect(this.wet).connect(this.master);this.reverb=reverb}if(this.ctx.state!=='running')this.ctx.resume().then(()=>{if(this.pending){const p=this.pending;this.pending=null;this.play(p)}}).catch(()=>{})}catch{}}
 play(kind){const c=this.ctx;if(!c||c.state!=='running'){if(c)this.pending=kind;return}const now=performance.now();if(now-(this.last[kind]||0)<350)return;this.last[kind]=now;const t=c.currentTime,bus=c.createGain();bus.connect(this.master);bus.connect(this.reverb);
  const tones=kind==='birth'?[[130.81,.14,0,.29,1.8,.72],[196,.075,.12,.33,1.8,.85],[261.63,.045,.30,.23,1.65,.91],[392,.026,.55,.13,1.35,1],[523.25,.012,.72,.10,1.1,1]]:[[55,.16,0,.12,1.8,1.25],[82.41,.10,.045,.22,1.5,1.10],[110,.055,.12,.14,1.25,1.04],[164.81,.026,.23,.14,1.28,1],[220,.014,.34,.12,1.05,1]];
  for(const [hz,vol,delay,attack,dur,ratio] of tones){const start=t+delay,o=c.createOscillator(),g=c.createGain();o.type='sine';o.frequency.setValueAtTime(hz*ratio,start);o.frequency.exponentialRampToValueAtTime(hz,start+attack+.22);g.gain.setValueAtTime(.00001,start);g.gain.exponentialRampToValueAtTime(vol,start+attack);g.gain.exponentialRampToValueAtTime(.00001,start+dur);o.connect(g).connect(bus);o.start(start);o.stop(start+dur+.02)}setTimeout(()=>{try{bus.disconnect()}catch{}},3500)
 }
}
