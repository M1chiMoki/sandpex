// Local, cancellable visual feedback. All sound is synthesized; no media downloads.
let audioContext=null,noise=null;
export function primeSearchAudio(){
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
  audioContext ||= new Audio();
  if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});
 }catch{}
}
function impactSound(strength,last=false){
 try{
  const ac=audioContext;if(!ac||ac.state!=='running')return;
  const start=ac.currentTime+.004,master=ac.createGain(),compressor=ac.createDynamicsCompressor();
  master.gain.value=.65;master.connect(compressor);compressor.connect(ac.destination);
  if(!noise){noise=ac.createBuffer(1,Math.ceil(ac.sampleRate*.5),ac.sampleRate);const data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1}
  const tone=(freq,end,t,d,level,type='sine')=>{const o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(end,t+d);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(level,t+.003);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g);g.connect(master);o.start(t);o.stop(t+d+.01)};
  const snap=(t,d,level,frequency)=>{const src=ac.createBufferSource(),bp=ac.createBiquadFilter(),g=ac.createGain();src.buffer=noise;bp.type='bandpass';bp.frequency.value=frequency;bp.Q.value=.82;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(level,t+.002);g.gain.exponentialRampToValueAtTime(.0001,t+d);src.connect(bp);bp.connect(g);g.connect(master);src.start(t,Math.random()*.05,d+.005);src.stop(t+d+.009)};
  tone(last?125:105,42,start,.13,.14*strength,'triangle');
  snap(start,.07,.29*strength,1550);snap(start+.014,.11,.21*strength,3300);
  snap(start+.046,.045,.12*strength,4250);
  if(last){for(let i=0;i<8;i++){const t=start+.055+i*.024+Math.random()*.025;const f=1350+Math.random()*3800;snap(t,.055+Math.random()*.06,.095*(1-i/12),f);tone(f,f*.94,t,.115,.014*(1-i/11))}}
  setTimeout(()=>{try{master.disconnect();compressor.disconnect()}catch{}},650);
 }catch{}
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
 const seeds=[],cols=Math.max(4,Math.min(7,Math.round(w/42)));
 for(let j=0;j<2;j++)for(let i=0;i<cols;i++)seeds.push({x:w*(i+.22+random()*.56)/cols,y:h*(j+.16+random()*.68)/2});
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
 const stage=document.createElement('div');stage.className='search-fracture-stage';
 const card=document.createElement('div');card.className='search-fracture-card';card.setAttribute('role','status');
 const label=document.createElement('span');label.textContent='Игрок не найден';card.append(label);stage.append(card);host.append(stage);host.classList.add('search-fracturing');
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches,timers=new Set(),animations=new Set();
 let cancelled=false,mesh=null,cracks=null,w=1,h=1;
 const later=(ms,fn)=>{const id=setTimeout(()=>{timers.delete(id);if(!cancelled&&stage.isConnected)fn()},ms);timers.add(id)};
 const motion=(el,frames,opts)=>{if(reduced)return;const a=animate(el,frames,opts);if(a){animations.add(a);a.onfinish=()=>animations.delete(a)}};
 function cleanup(){
  if(cancelled)return;cancelled=true;
  for(const id of timers)clearTimeout(id);timers.clear();
  for(const a of animations)try{a.cancel()}catch{}animations.clear();
  stage.remove();host.classList.remove('search-fracturing');
 }
 function initMesh(){
  const rect=card.getBoundingClientRect();w=Math.max(1,rect.width);h=Math.max(1,rect.height);mesh=fractureMesh(w,h);
  cracks=svgNode('svg',{class:'search-fracture-cracks',viewBox:`0 0 ${w} ${h}`,preserveAspectRatio:'none','aria-hidden':'true'});card.append(cracks);
 }
 function hit(i){
  if(!mesh)initMesh();
  const lines=mesh.edges.filter(e=>e.stage===i),at=mesh.impacts[i];
  const d=lines.map(({p,q})=>`M${p.x},${p.y}L${q.x},${q.y}`).join(' ');
  // The bevel on either side of the main fissure gives the surface depth.
  const path=svgNode('path',{d,fill:'none',stroke:'#040509','stroke-width':1.65,'stroke-linecap':'round','stroke-linejoin':'round'});
  cracks.append(svgNode('path',{d,fill:'none',stroke:'#e6edf8','stroke-opacity':.56,'stroke-width':2.8,transform:'translate(.4 .65)','stroke-linecap':'round'}),path);
  for(let n=0;n<3+i;n++){
   const angle=n*2.39+i*.8,length=4+Math.random()*7,mid={x:at.x+Math.cos(angle)*length*.5,y:at.y+Math.sin(angle)*length*.5},end={x:at.x+Math.cos(angle+.26)*length,y:at.y+Math.sin(angle+.26)*length};
   cracks.append(svgNode('path',{d:`M${at.x},${at.y}L${mid.x},${mid.y}L${end.x},${end.y}`,stroke:'#090b10','stroke-width':.85,fill:'none'}))
  }
  impactSound(.78+i*.16);
  const x=2+i*1.6;
  motion(card,[{transform:`translate(${-x}px,2px) rotate(-.8deg)`,offset:0},{transform:`translate(${x}px,-1px) rotate(.65deg)`,offset:.22},{transform:`translate(${-x*.55}px,1px)`,offset:.48},{transform:'translate(0,0)',offset:1}],{duration:125+i*22,easing:'steps(1,end)'});
 }
 function shatter(){
  if(!mesh)initMesh();impactSound(1.13,true);
  if(reduced){card.style.visibility='hidden';later(220,finish);return}
  // Keep the text, card background, border and existing cracks on every exact fragment.
  const fragments=document.createElement('div');fragments.className='search-fracture-fragments';fragments.setAttribute('aria-hidden','true');
  stage.append(fragments);
  for(const [i,poly] of mesh.cells.entries()){
   const shard=card.cloneNode(true);shard.className='search-fracture-card search-fracture-shard';shard.removeAttribute('role');shard.setAttribute('aria-hidden','true');
   shard.style.clipPath='polygon('+poly.map(p=>(p.x/w*100).toFixed(3)+'% '+(p.y/h*100).toFixed(3)+'%').join(',')+')';
   const cx=poly.reduce((n,p)=>n+p.x,0)/poly.length,cy=poly.reduce((n,p)=>n+p.y,0)/poly.length;
   shard.style.transformOrigin=(cx/w*100)+'% '+(cy/h*100)+'%';
   fragments.append(shard);
   const vx=(cx-w*.5)*.8+(Math.random()-.5)*95,vy=-28-Math.random()*74,spin=(Math.random()-.5)*260,gravity=150+Math.random()*100;
   const frames=[0,.18,.38,.62,.82,1].map(t=>({offset:t,transform:`translate(${vx*t}px,${vy*t+gravity*t*t}px) rotate(${spin*t}deg)`,opacity:t<.82?1:Math.max(0,(1-t)/.18)}));
   const a=animate(shard,frames,{duration:850+Math.random()*300,easing:'linear',fill:'forwards'});if(a){animations.add(a);a.onfinish=()=>animations.delete(a)}
  }
  card.style.visibility='hidden';later(1200,finish);
 }
 function finish(){if(stage.parentElement===host){host.hidden=true;cleanup()}}
 // Each hit is separated by silence and the fracture geometry changes only on impact.
 later(820,()=>hit(0));later(1560,()=>hit(1));later(2220,()=>hit(2));later(2850,shatter);
 return cleanup;
}
