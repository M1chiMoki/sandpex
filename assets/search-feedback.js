// Local, cancellable visual feedback. All sound is synthesized; no media downloads.
let audioContext=null;
export function primeSearchAudio(){
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
  audioContext ||= new Audio();
  if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});
 }catch{}
}
// Procedural one-shot percussion: a compact, low-fi crack with a hard onset.
// No external sample, music, or game audio is used.
function impactWave(sampleRate,strength,last=false,random=Math.random){
 const length=Math.ceil(sampleRate*(last?.31:.21)),data=new Float32Array(length);
 const loAlpha=1-Math.exp(-2*Math.PI*320/sampleRate),midAlpha=1-Math.exp(-2*Math.PI*2450/sampleRate);
 let low=0,mid=0,phase=0,grain=0,nextGrain=0;
 const steps=Math.max(1,Math.floor(sampleRate/14500));
 const burst=(t,at,decay)=>t>=at?Math.exp(-(t-at)/decay)*Math.min(1,(t-at)/.0007):0;
 for(let i=0;i<length;i++){
  const t=i/sampleRate;
  if(i>=nextGrain){grain=random()*2-1;nextGrain=i+steps}
  low+=loAlpha*(grain-low);mid+=midAlpha*(grain-mid);
  const rough=mid-low,edge=grain-mid;
  const attack=Math.min(1,t/.00065),tail=Math.exp(-t/(last?.041:.026));
  phase+=2*Math.PI*(48+(last?110:74)*Math.exp(-t/.025))/sampleRate;
  const weight=Math.sin(phase)*Math.exp(-t/.038)*attack;
  const knock=(Math.sin(t*2*Math.PI*285)+.45*Math.sin(t*2*Math.PI*517))*Math.exp(-t/.016)*attack;
  // Micro-fractures merge into a single forceful attack rather than a chain of little tinks.
  const breaks=burst(t,.010,.010)*.52+burst(t,.025,.014)*.37+(last?burst(t,.052,.025)*.52+burst(t,.089,.021)*.20:0);
  const crunch=(rough*.92+edge*.18)*(.97*attack*tail+breaks);
  const raw=weight*(last?.43:.37)+knock*.20+crunch*1.35;
  const finish=Math.min(1,(length-i)/(sampleRate*.017));
  data[i]=Math.round(Math.tanh(raw*2.15)*Math.min(1.15,strength)*finish*440)/512
 }
 return data;
}
function impactSound(strength,last=false){
 try{
  const ac=audioContext;if(!ac||ac.state!=='running')return null;
  const start=ac.currentTime+.006,source=ac.createBufferSource(),body=ac.createBiquadFilter(),compressor=ac.createDynamicsCompressor(),output=ac.createGain();
  const nodes=[source,body,compressor,output];
  const samples=impactWave(ac.sampleRate,strength,last),buf=ac.createBuffer(1,samples.length,ac.sampleRate);
  buf.getChannelData(0).set(samples);source.buffer=buf;
  body.type='lowpass';body.frequency.value=4600;body.Q.value=.55;
  compressor.threshold.value=-12;compressor.knee.value=6;compressor.ratio.value=2.8;compressor.attack.value=.001;compressor.release.value=.10;
  output.gain.value=.83;
  source.connect(body);body.connect(compressor);compressor.connect(output);output.connect(ac.destination);
  let disposed=false,releaseTimer=0;
  const dispose=()=>{if(disposed)return;disposed=true;clearTimeout(releaseTimer);for(const n of nodes){try{n.disconnect()}catch{}}};
  const stop=()=>{if(disposed)return;try{const t=ac.currentTime;output.gain.cancelScheduledValues(t);output.gain.setValueAtTime(output.gain.value,t);output.gain.linearRampToValueAtTime(0,t+.035)}catch{}clearTimeout(releaseTimer);releaseTimer=setTimeout(dispose,60)};
  if(last){
   // A compact room-like tail, instead of the previous long corridor echo.
   const delay=ac.createDelay(.8),damp=ac.createBiquadFilter(),feedback=ac.createGain(),wet=ac.createGain();
   nodes.push(delay,damp,feedback,wet);
   delay.delayTime.value=.235;damp.type='lowpass';damp.frequency.value=1900;damp.Q.value=.43;feedback.gain.value=.46;wet.gain.value=.47;
   body.connect(delay);delay.connect(damp);damp.connect(feedback);feedback.connect(delay);damp.connect(wet);wet.connect(compressor);
   const early=ac.createDelay(.3),earlyFilter=ac.createBiquadFilter(),earlyGain=ac.createGain();nodes.push(early,earlyFilter,earlyGain);
   early.delayTime.value=.083;earlyFilter.type='lowpass';earlyFilter.frequency.value=2900;earlyGain.gain.value=.18;
   body.connect(early);early.connect(earlyFilter);earlyFilter.connect(earlyGain);earlyGain.connect(compressor);
   output.gain.setValueAtTime(.83,start+1.85);output.gain.linearRampToValueAtTime(0,start+2.16);
  }
  source.start(start);source.stop(start+samples.length/ac.sampleRate+.006);
  releaseTimer=setTimeout(dispose,last?2250:420);
  return stop;
 }catch{return null}
}
// Voronoi polygons partition the actual banner into adjoining, irregular shards.
function cutPolygon(poly,a,b){
 const nx=b.x-a.x,ny=b.y-a.y,mid=(b.x*b.x+b.y*b.y-a.x*a.x-a.y*a.y)/2;
 const dist=p=>p.x*nx+p.y*ny-mid,out=[];
 for(let i=0;i<poly.length;i++){
  const p=poly[i],q=poly[(i+1)%poly.length],dp=dist(p),dq=dist(q),inside=dp<=1e-7,next=dq<=1e-7;
  if(inside)out.push(p);
  if(inside!==next){const t=dp/(dp-dq);out.push({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t})}
 }
 return out;
}
export function fractureMesh(w,h,random=Math.random){
 const impacts=[{x:w*.28,y:h*.30},{x:w*.73,y:h*.65},{x:w*.49,y:h*.47}];
 const seeds=[],cols=Math.max(4,Math.min(7,Math.round(w/42))),rows=h>72?3:2;
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)seeds.push({x:w*(i+.22+random()*.56)/cols,y:h*(j+.16+random()*.68)/rows});
 for(const p of impacts)for(let i=0;i<3;i++){const angle=(i*2*Math.PI/3)+random()*.6,r=h*(.12+random()*.12);seeds.push({x:Math.min(w-1,Math.max(1,p.x+Math.cos(angle)*r)),y:Math.min(h-1,Math.max(1,p.y+Math.sin(angle)*r))})}
 const frame=[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];
 const cells=seeds.map((a,i)=>seeds.reduce((poly,b,j)=>i===j||!poly.length?poly:cutPolygon(poly,a,b),frame)).filter(p=>p.length>2);
 const edges=new Map(),key=p=>Math.round(p.x*100)+','+Math.round(p.y*100);
 for(const poly of cells)for(let i=0;i<poly.length;i++){
  const p=poly[i],q=poly[(i+1)%poly.length],boundary=(k,v)=>Math.abs(p[k]-v)<.02&&Math.abs(q[k]-v)<.02;
  if(boundary('x',0)||boundary('x',w)||boundary('y',0)||boundary('y',h)||Math.hypot(p.x-q.x,p.y-q.y)<.8)continue;
  const id=[key(p),key(q)].sort().join(';');
  if(edges.has(id))continue;
  const x=(p.x+q.x)/2,y=(p.y+q.y)/2;
  const distance=impacts.map(c=>Math.hypot(x-c.x,y-c.y)),nearest=distance.indexOf(Math.min(...distance));
  const stage=nearest===0&&distance[0]<w*.22?0:nearest===1&&distance[1]<w*.22?1:2;
  edges.set(id,{p,q,stage});
 }
 return {cells,edges:[...edges.values()],impacts};
}
const svgNS='http://www.w3.org/2000/svg';
function svgNode(name,attrs={}){const n=document.createElementNS(svgNS,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n}
function animate(node,frames,options){try{return node.animate(frames,options)}catch{return null}}
export function fractureResult(host){
 const panel=host.closest('.map-search'),shell=panel?.parentElement,input=panel?.querySelector('input[type="search"]');
 if(!panel||!shell||!input)return ()=>{};
 const result=document.createElement('div');result.className='search-fracture-card';result.setAttribute('role','status');
 result.textContent='Игрок не найден';host.append(result);
 const previousReadOnly=input.readOnly,previousTabIndex=input.getAttribute('tabindex'),previousAria=input.getAttribute('aria-disabled');
 input.readOnly=true;input.setAttribute('tabindex','-1');input.setAttribute('aria-disabled','true');input.blur();
 panel.classList.add('search-fracturing');host.classList.add('search-fracturing');
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches,timers=new Set(),animations=new Set(),soundStops=new Set();
 let cancelled=false,cracks=null,fragments=null,destroyed=false;
 // Measure while the HUD is still visible; hiding it later never interrupts the sequence.
 const rect=panel.getBoundingClientRect(),w=Math.max(1,rect.width),h=Math.max(1,rect.height),mesh=fractureMesh(w,h);
 const later=(ms,fn)=>{const id=setTimeout(()=>{timers.delete(id);if(!cancelled&&panel.isConnected)fn()},ms);timers.add(id)};
 const motion=(el,frames,opts)=>{if(reduced)return;const a=animate(el,frames,opts);if(a){animations.add(a);a.onfinish=()=>animations.delete(a)}};
 const play=(strength,last=false)=>{const stop=impactSound(strength,last);if(stop)soundStops.add(stop)};
 function cleanup(keepEcho=false){
  if(!keepEcho){for(const stop of soundStops)stop();soundStops.clear()}
  if(cancelled)return;cancelled=true;
  for(const id of timers)clearTimeout(id);timers.clear();
  for(const a of animations)try{a.cancel()}catch{}animations.clear();
  cracks?.remove();fragments?.remove();result.remove();
  panel.classList.remove('search-fracturing');host.classList.remove('search-fracturing');
  panel.style.visibility='';input.readOnly=previousReadOnly;
  if(previousTabIndex===null)input.removeAttribute('tabindex');else input.setAttribute('tabindex',previousTabIndex);
  if(previousAria===null)input.removeAttribute('aria-disabled');else input.setAttribute('aria-disabled',previousAria);
  host.hidden=true;
  if(destroyed)shell.hidden=true;
 }
 function initCracks(){
  cracks=svgNode('svg',{class:'search-fracture-cracks',viewBox:`0 0 ${w} ${h}`,preserveAspectRatio:'none','aria-hidden':'true'});panel.append(cracks)
 }
 function hit(i){
  if(!cracks)initCracks();
  const lines=mesh.edges.filter(e=>e.stage===i),at=mesh.impacts[i];
  const d=lines.map(({p,q})=>`M${p.x},${p.y}L${q.x},${q.y}`).join(' ');
  const path=svgNode('path',{d,fill:'none',stroke:'#040509','stroke-width':1.65,'stroke-linecap':'round','stroke-linejoin':'round'});
  cracks.append(svgNode('path',{d,fill:'none',stroke:'#e6edf8','stroke-opacity':.56,'stroke-width':2.8,transform:'translate(.4 .65)','stroke-linecap':'round'}),path);
  for(let n=0;n<3+i;n++){
   const angle=n*2.39+i*.8,length=5+Math.random()*11,mid={x:at.x+Math.cos(angle)*length*.5,y:at.y+Math.sin(angle)*length*.5},end={x:at.x+Math.cos(angle+.26)*length,y:at.y+Math.sin(angle+.26)*length};
   cracks.append(svgNode('path',{d:`M${at.x},${at.y}L${mid.x},${mid.y}L${end.x},${end.y}`,stroke:'#090b10','stroke-width':.85,fill:'none'}))
  }
  play(.76+i*.15);
  const x=2.3+i*1.7;
  motion(panel,[{transform:`translate(${-x}px,2px) rotate(-.8deg)`,offset:0},{transform:`translate(${x}px,-1px) rotate(.65deg)`,offset:.22},{transform:`translate(${-x*.55}px,1px)`,offset:.48},{transform:'translate(0,0)',offset:1}],{duration:135+i*27,easing:'steps(1,end)'});
 }
 function shatter(){
  if(!cracks)initCracks();play(1.13,true);destroyed=true;
  if(reduced){panel.style.visibility='hidden';later(220,finish);return}
  // Split the complete search panel, including the field, its entered text and the result.
  fragments=document.createElement('div');fragments.className='search-fracture-fragments';fragments.setAttribute('aria-hidden','true');fragments.inert=true;shell.append(fragments);
  for(const poly of mesh.cells){
   const shard=panel.cloneNode(true);shard.className='map-search search-fracture-shard';shard.setAttribute('aria-hidden','true');shard.inert=true;
   // Cloned input values are copied explicitly; no duplicated IDs or interactive controls.
   const cloneInput=shard.querySelector('input[type="search"]');if(cloneInput){cloneInput.value=input.value;cloneInput.readOnly=true}
   for(const node of shard.querySelectorAll('[id]'))node.removeAttribute('id');
   for(const node of shard.querySelectorAll('[for],[role]')){node.removeAttribute('for');node.removeAttribute('role')}
   shard.style.clipPath='polygon('+poly.map(p=>(p.x/w*100).toFixed(3)+'% '+(p.y/h*100).toFixed(3)+'%').join(',')+')';
   const cx=poly.reduce((n,p)=>n+p.x,0)/poly.length,cy=poly.reduce((n,p)=>n+p.y,0)/poly.length;
   shard.style.transformOrigin=(cx/w*100)+'% '+(cy/h*100)+'%';
   fragments.append(shard);
   const vx=(cx-w*.5)*1.1+(Math.random()-.5)*125,vy=-40-Math.random()*105,spin=(Math.random()-.5)*280,gravity=180+Math.random()*120;
   const frames=[0,.18,.38,.62,.82,1].map(t=>({offset:t,transform:`translate(${vx*t}px,${vy*t+gravity*t*t}px) rotate(${spin*t}deg)`,opacity:t<.82?1:Math.max(0,(1-t)/.18)}));
   const a=animate(shard,frames,{duration:1100+Math.random()*350,easing:'linear',fill:'forwards'});if(a){animations.add(a);a.onfinish=()=>animations.delete(a)}
  }
  panel.style.visibility='hidden';later(1500,finish);
 }
 function finish(){if(panel.parentElement===shell){shell.hidden=true;cleanup(true)}}
 // Silence between strikes, then abrupt full destruction. The echo outlives the animation.
 later(1400,()=>hit(0));later(3000,()=>hit(1));later(4650,()=>hit(2));later(6450,shatter);
 return ()=>cleanup(false);
}
