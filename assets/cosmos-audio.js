// Original spatial ambient, generated entirely on-device. No imported recordings.
const hz=midi=>440*Math.pow(2,(midi-69)/12);
const chords=[
 {bass:38,notes:[50,57,62,65,69,76]}, // Dm(add9)
 {bass:34,notes:[46,53,60,65,69,74]}, // Bbmaj9
 {bass:33,notes:[45,53,60,65,67,72]}, // F(add9)/A
 {bass:36,notes:[48,55,60,62,64,67]}, // Cadd9
];
const nearZero=.00001;
export class CosmosAudio{
 constructor(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)throw Error('Web Audio недоступен');
  this.ctx=new Audio();this.voices=new Set();this.stopped=false;this.chordIndex=0;this.nextChord=0;this.nextSpark=0;
  const c=this.ctx,now=c.currentTime;
  this.master=c.createGain();this.master.gain.setValueAtTime(nearZero,now);
  const compressor=c.createDynamicsCompressor();compressor.threshold.value=-16;compressor.knee.value=24;compressor.ratio.value=3;compressor.attack.value=.035;compressor.release.value=.8;
  this.master.connect(compressor).connect(c.destination);
  this.dry=c.createGain();this.dry.gain.value=.78;this.dry.connect(this.master);
  this.reverb=c.createConvolver();this.reverb.buffer=this.impulse(6.5);
  const wetFilter=c.createBiquadFilter();wetFilter.type='lowpass';wetFilter.frequency.value=2350;wetFilter.Q.value=.3;
  const wet=c.createGain();wet.gain.value=.62;this.reverb.connect(wetFilter).connect(wet).connect(this.master);
  this.echo=c.createDelay(2);this.echo.delayTime.value=.67;
  const feedback=c.createGain();feedback.gain.value=.24;
  const echoFilter=c.createBiquadFilter();echoFilter.type='lowpass';echoFilter.frequency.value=1350;
  this.echo.connect(echoFilter).connect(feedback).connect(this.echo);echoFilter.connect(this.reverb);
  this.air();
  this.chord(now+.06);this.nextChord=now+23;this.nextSpark=now+12;
  this.timer=setInterval(()=>this.schedule(),650);
 }
 impulse(seconds){const c=this.ctx,n=Math.floor(c.sampleRate*seconds),b=c.createBuffer(2,n,c.sampleRate);for(let k=0;k<2;k++){const a=b.getChannelData(k);let smooth=0;for(let i=0;i<n;i++){const t=i/n;const white=Math.random()*2-1;smooth=.64*smooth+.36*white;a[i]=smooth*Math.pow(1-t,2.4)*Math.min(1,i/(c.sampleRate*.027))*.33}}return b}
 track(source){this.voices.add(source);source.addEventListener('ended',()=>this.voices.delete(source),{once:true});return source}
 send(node,pan=0,reverb=.4,echo=0){const c=this.ctx,p=c.createStereoPanner();p.pan.value=pan;node.connect(p);p.connect(this.dry);if(reverb){const s=c.createGain();s.gain.value=reverb;p.connect(s).connect(this.reverb)}if(echo){const s=c.createGain();s.gain.value=echo;p.connect(s).connect(this.echo)}return p}
 osc(f,type,detune=0){const o=this.track(this.ctx.createOscillator());o.type=type;o.frequency.value=f;o.detune.value=detune;return o}
 air(){const c=this.ctx,n=c.sampleRate*32,b=c.createBuffer(2,n,c.sampleRate);for(let k=0;k<2;k++){const d=b.getChannelData(k);let low=0,mid=0;for(let i=0;i<n;i++){const w=Math.random()*2-1;low=.982*low+.018*w;mid=.82*mid+.18*w;const phase=Math.sin(Math.PI*i/(n-1));d[i]=(low*.7+mid*.30)*Math.min(1,phase*9)*.8}}
  const source=this.track(c.createBufferSource());source.buffer=b;source.loop=true;const low=c.createBiquadFilter();low.type='highpass';low.frequency.value=95;low.Q.value=.3;const wind=c.createBiquadFilter();wind.type='lowpass';wind.frequency.value=830;wind.Q.value=.55;const amp=c.createGain();amp.gain.value=.18;source.connect(low).connect(wind).connect(amp);this.send(amp,0,.54);
  const swell=this.osc(.027,'sine'),depth=c.createGain();depth.gain.value=.055;swell.connect(depth).connect(amp.gain);const color=this.osc(.013,'sine'),colorDepth=c.createGain();colorDepth.gain.value=230;color.connect(colorDepth).connect(wind.frequency);source.start();swell.start();color.start();
 }
 chord(time){const c=this.ctx,ch=chords[this.chordIndex++%chords.length],length=31,fadeIn=6.5,fadeOut=8.5;const bus=c.createGain();bus.gain.setValueAtTime(nearZero,time);bus.gain.linearRampToValueAtTime(.9,time+fadeIn);bus.gain.setValueAtTime(.9,time+length-fadeOut);bus.gain.linearRampToValueAtTime(nearZero,time+length);
  const filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=1250;filter.Q.value=.3;bus.connect(filter);const output=this.send(filter,0,.72);
  // Fundamental and warm, gently detuned layers. No drums or sharp transients.
  const layers=[{m:ch.bass-12,a:.064,pan:0,type:'sine',detune:0},{m:ch.bass,a:.037,pan:0,type:'sine',detune:0},...ch.notes.flatMap((m,i)=>[
   {m,a:.018/(1+i*.16),pan:(i%2?1:-1)*.34,type:'sine',detune:-3.2},
   {m,a:.009/(1+i*.18),pan:(i%2?-1:1)*.48,type:'triangle',detune:3.7}
  ])];
  const playing=[];
  for(const l of layers){const o=this.osc(hz(l.m),l.type,l.detune),g=c.createGain(),p=c.createStereoPanner(),lfo=this.osc(.014+Math.random()*.018,'sine'),drift=c.createGain();g.gain.value=l.a;drift.gain.value=l.a*.19;lfo.connect(drift).connect(g.gain);p.pan.value=l.pan;o.connect(g).connect(p).connect(bus);o.start(time);lfo.start(time);o.stop(time+length+.08);lfo.stop(time+length+.08);playing.push(o,lfo)}
  playing[0].addEventListener('ended',()=>{bus.disconnect();filter.disconnect();output.disconnect()},{once:true});
 }
 sparkle(time){const c=this.ctx,ch=chords[(this.chordIndex-1)%chords.length],m=ch.notes[2+Math.floor(Math.random()*4)]+12,f=hz(m),bus=c.createGain();bus.gain.setValueAtTime(nearZero,time);bus.gain.exponentialRampToValueAtTime(.022,time+1.6);bus.gain.exponentialRampToValueAtTime(nearZero,time+9);const output=this.send(bus,(Math.random()-.5)*.8,.85,.25);const a=this.osc(f,'sine',-2),b=this.osc(f*2,'sine',3),g=c.createGain();g.gain.value=.17;a.connect(bus);b.connect(g).connect(bus);a.start(time);b.start(time);a.stop(time+9.1);b.stop(time+9.1);a.addEventListener('ended',()=>{bus.disconnect();output.disconnect()},{once:true})}
 schedule(){if(this.stopped)return;const t=this.ctx.currentTime;if(t+.9>=this.nextChord){this.chord(this.nextChord);this.nextChord+=23}if(t+.9>=this.nextSpark){this.sparkle(this.nextSpark);this.nextSpark+=13+Math.random()*11}}
 async start(){await this.ctx.resume();if(this.stopped)return;const t=this.ctx.currentTime;this.master.gain.cancelScheduledValues(t);this.master.gain.setValueAtTime(nearZero,t);this.master.gain.linearRampToValueAtTime(.68,t+3.5)}
 bind(){if(this.stopped||this.ctx.state!=='running')return;const c=this.ctx,t=c.currentTime,bus=c.createGain();bus.gain.setValueAtTime(nearZero,t);bus.gain.exponentialRampToValueAtTime(.75,t+.22);bus.gain.exponentialRampToValueAtTime(nearZero,t+2.7);const output=this.send(bus,0,.68,.07);
  const tones=[[43.65,.085,1.25],[65.4,.035,1.12],[87.3,.018,1.1],[174.6,.005,1.05]];let first;for(const [f,v,slide] of tones){const o=this.osc(f,'sine'),g=c.createGain();o.frequency.setValueAtTime(f*slide,t);o.frequency.exponentialRampToValueAtTime(f,t+.9);g.gain.value=v;o.connect(g).connect(bus);o.start(t);o.stop(t+2.8);first??=o}first.addEventListener('ended',()=>{bus.disconnect();output.disconnect()},{once:true})
 }
 stop(immediate=false){if(this.stopped)return;this.stopped=true;clearInterval(this.timer);const c=this.ctx,t=c.currentTime;const finish=()=>{for(const n of this.voices){try{n.stop()}catch{}}this.voices.clear();c.close().catch(()=>{})};if(immediate||c.state!=='running'){finish();return}this.master.gain.cancelAndHoldAtTime?.(t);if(!this.master.gain.cancelAndHoldAtTime){const v=this.master.gain.value;this.master.gain.cancelScheduledValues(t);this.master.gain.setValueAtTime(Math.max(nearZero,v),t)}this.master.gain.setTargetAtTime(nearZero,t,.18);setTimeout(finish,850)}
}
