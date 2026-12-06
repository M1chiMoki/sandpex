// The same original, spatial SandPex ambient, rendered as a gapless 92-second loop.
// A media element, rather than a foreground JS timer, owns the playback timeline.
const POSITION_KEY='sandpex-cosmos-position-v1',WIND_KEY='sandpex-cosmos-wind-v2',WIND_END=28,nearZero=.00001;
function storedPosition(){try{const n=Number(localStorage.getItem(POSITION_KEY));return Number.isFinite(n)&&n>=0?n:0}catch{return 0}}
export class CosmosAudio{
 constructor(){
  this.media=new Audio(new URL('./cosmos-ambient-quiet.mp3?v=88',import.meta.url).href);
  this.wind=new Audio(new URL('./cosmos-wind-intro.mp3?v=88',import.meta.url).href);this.wind.preload='auto';this.wind.volume=.9;this.wind.hidden=true;this.wind.id='cosmos-wind-player';this.wind.setAttribute('aria-hidden','true');document.body.append(this.wind);
  try{this.windPosition=Math.min(WIND_END,Math.max(0,Number(localStorage.getItem(WIND_KEY))||0))}catch{this.windPosition=0}
  this.windStarted=false;this.wind.addEventListener('ended',()=>{this.windPosition=WIND_END;this.saveWind()});this.wind.addEventListener('timeupdate',()=>this.saveWind());
  this.media.loop=true;this.media.preload='auto';this.media.volume=.9;this.media.id='cosmos-ambient-player';this.media.hidden=true;this.media.setAttribute('aria-hidden','true');document.body.append(this.media);
  this.restore=storedPosition();this.hasStarted=false;this.disposed=false;this.ctx=null;this.lastSave=0;
  this.media.addEventListener('loadedmetadata',()=>{if(this.hasStarted)return;const d=this.media.duration;if(Number.isFinite(d)&&d>0)this.restore%=d;this.seekRestore()});
  this.media.addEventListener('timeupdate',()=>{const t=Date.now();if(t-this.lastSave>=700)this.save()});
  this.media.addEventListener('pause',()=>this.save());
 }
 seekRestore(){try{this.media.currentTime=this.restore}catch{}}
 saveWind(){if(this.disposed||!this.windStarted)return;this.windPosition=this.wind.ended?WIND_END:Math.max(this.windPosition,Math.min(WIND_END,this.wind.currentTime||0));try{localStorage.setItem(WIND_KEY,String(this.windPosition))}catch{}}
 save(){this.saveWind();if(this.disposed||!this.hasStarted)return;const time=this.media.currentTime;if(!Number.isFinite(time)||time<0)return;try{localStorage.setItem(POSITION_KEY,String(time));this.lastSave=Date.now()}catch{}}
 async start(){if(this.disposed)throw Error('Звуковой проигрыватель закрыт');if(!this.hasStarted)this.seekRestore();
  // Request both audio paths inside the user's click. The music never relies on the effect context.
  const playing=this.media.play();if(this.windPosition<WIND_END){if(!this.windStarted){try{this.wind.currentTime=this.windPosition}catch{}}this.wind.play().then(()=>{this.windStarted=true;this.saveWind()}).catch(()=>{})}this.prepareEffect();await playing;if(this.disposed)return;this.hasStarted=true;this.save();
 }
 pause(){this.media.pause();this.wind.pause();this.save();const c=this.ctx;this.ctx=null;if(c&&c.state!=='closed')c.close().catch(()=>{})}
 prepareEffect(){try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;if(this.ctx?.state==='closed')this.ctx=null;if(!this.ctx){const c=this.ctx=new AC(),master=this.master=c.createGain();master.gain.value=.67;master.connect(c.destination);const reverb=this.reverb=c.createConvolver(),ir=c.createBuffer(2,Math.floor(c.sampleRate*3),c.sampleRate);for(let k=0;k<2;k++){const a=ir.getChannelData(k);for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/a.length,2.7)*.18}reverb.buffer=ir;const wet=c.createGain();wet.gain.value=.48;reverb.connect(wet).connect(master)}if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{})}catch{}}
 bind(){if(this.media.paused||this.disposed||this.ctx?.state!=='running')return;const c=this.ctx,t=c.currentTime,bus=c.createGain();bus.gain.setValueAtTime(nearZero,t);bus.gain.exponentialRampToValueAtTime(.75,t+.22);bus.gain.exponentialRampToValueAtTime(nearZero,t+2.7);bus.connect(this.master);const wet=c.createGain();wet.gain.value=.68;bus.connect(wet).connect(this.reverb);const tones=[[43.65,.085,1.25],[65.4,.035,1.12],[87.3,.018,1.1],[174.6,.005,1.05]];let first;for(const [f,v,slide] of tones){const o=c.createOscillator(),g=c.createGain();o.type='sine';o.frequency.setValueAtTime(f*slide,t);o.frequency.exponentialRampToValueAtTime(f,t+.9);g.gain.value=v;o.connect(g).connect(bus);o.start(t);o.stop(t+2.8);first??=o}first.addEventListener('ended',()=>{bus.disconnect();wet.disconnect()},{once:true})}
 dispose(){if(this.disposed)return;this.pause();this.disposed=true;this.ctx?.close().catch(()=>{});this.ctx=null;this.media.removeAttribute('src');this.media.load();this.media.remove();this.wind.removeAttribute('src');this.wind.load();this.wind.remove()}
}
