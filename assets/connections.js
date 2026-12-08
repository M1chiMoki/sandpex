import {el,btn,dialog,field,notice,empty,toast,working,state,query,rpc,requireProfile,init,subscribe,installHeader} from './common.js?v=78';
import {CosmosAudio,COSMOS_TRACKS,CosmosEffects} from './cosmos-audio.js?v=92';
import {StellarRenderer} from './cosmos-stars.js?v=105';
import {drawLiteScene} from './cosmos-lite.js?v=112';
import {gravityField,gravityOffset,bendLight,drawBlackHole,HOLE_EXTENT} from './cosmos-void.js?v=112';
const $=id=>document.getElementById(id),canvas=$('cosmos-canvas'),wrap=$('cosmos-stage'),ctx=canvas.getContext('2d',{alpha:false}),root='mrsnowpaw';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),mix=(a,b,t)=>a+(b-a)*t,ease=t=>1-Math.pow(1-clamp(t,0,1),3),lower=s=>s.toLowerCase();
const nodes=new Map([[root,{name:'MrSnowPaw',x:0,y:0,z:0,from:[0,0,0],born:0}]]),edges=new Map();
let yaw=.35,pitch=-.12,zoom=1,selected=null,frame=0,last=0,auto=false,drag=null,screen=[],audio=null,muted=true,soundPending=false,soundToken=0,players=new Map([[root,'MrSnowPaw']]),loadingPlayers=null,velocity=[0,0],lastMove=0,contextMenu=null,center=[0,0,0],cameraFlight=null,zoomTarget=1,yawTarget=.35,pitchTarget=-.12;
let linkFrom=null,linkBusy=false,linkPointer=null,syncTask=null,snapshotReady=false,cacheReady=false,optionsKey='',sceneKey='',initialFit=false,placementMode=false,placementPointer=null,moveDrag=null,movePending=0;
let gravity=new Map(),voidTimer=0,lastSnapshotAt=0;
let edgeDrawOrder=[],edgeDrawSelected=null,edgeDrawSize=-1;const sceneFocus={emphasis:0};let selectionBegan=0;
let moveSaveTail=Promise.resolve(),moveNeedsSync=false;const moveVersions=new Map(),moveConfirmed=new Map();
const canAuthor=()=>!!(state.profile&&!state.profile.restricted&&(state.staff||state.profile.verified));
const ownKey=()=>state.profile?.verified?lower(state.profile.nickname):null;
const mobileGPU=matchMedia('(max-width:850px), (pointer:coarse)').matches;
const lite=document.documentElement.dataset.performance==='low';
let stellarRenderer=null;
const reduce=lite||matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEW_KEY='sandpex-cosmos-view-v1';let mode2D=lite;try{mode2D=lite||localStorage.getItem(VIEW_KEY)==='2d'}catch{}
let flat=mode2D?1:0,flatTarget=flat,panTarget=center.slice(),panVelocity=[0,0],free=false,eye=[0,0,-1200],flightVelocity=[0,0,0],keys=new Set(),flightSpeed=360,projection=null;
const MIN_ZOOM=1e-120,MAX_ZOOM=10,CACHE_KEY='sandpex-constellation-snapshot-v3',CACHE_TTL=5*60*1000;
const flatRight=[1,0,0],flatDown=[0,1,0];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function basis(y=yaw,p=pitch){const cy=Math.cos(y),sy=Math.sin(y),cp=Math.cos(p),sp=Math.sin(p);return {right:[cy,0,-sy],down:[-sy*sp,cp,-cy*sp],forward:[sy*cp,sp,cy*cp]}}
function releaseMouse(){if(document.pointerLockElement===canvas)document.exitPointerLock?.()}
function lockMouse(){if(!free||document.pointerLockElement===canvas)return;canvas.focus({preventScroll:true});try{const result=canvas.requestPointerLock?.();result?.catch?.(()=>{})}catch{}}
function setView(next,persist=true){if(lite&&next!==true){toast('3D доступно после выключения режима оптимизации в настройках');return}if(lite)persist=false;if(moveDrag)finishMove(true);cancelPlacement();const wasFree=free;free=next==='free';mode2D=next===true;flatTarget=mode2D?1:0;if(reduce||free||wasFree)flat=flatTarget;auto=false;velocity=[0,0];panVelocity=[0,0];flightVelocity=[0,0,0];keys.clear();cameraFlight=null;panTarget=center.slice();closeContext();wrap.classList.toggle('flat',mode2D);wrap.classList.toggle('free-flight',free);
 if(free&&!wasFree){const {forward}=basis();const distance=Math.min(30000,1200/Math.max(zoom,0.04));eye=center.map((v,i)=>v-forward[i]*distance);flightSpeed=clamp(distance*.3,180,1800);$('cosmos-flight-speed').textContent=Math.round(flightSpeed)+' ед./с';lockMouse()}else if(!free&&wasFree){releaseMouse();const {forward}=basis();center=eye.map((v,i)=>v+forward[i]*1200);panTarget=center.slice();zoom=zoomTarget=1}
 $('cosmos-dim-3d').setAttribute('aria-pressed',String(!mode2D&&!free));$('cosmos-dim-2d').setAttribute('aria-pressed',String(mode2D));$('cosmos-dim-free').setAttribute('aria-pressed',String(free));$('cosmos-auto').hidden=mode2D||free;$('cosmos-auto').setAttribute('aria-pressed','false');$('cosmos-flight-hud').hidden=!free;$('cosmos-navigation-hint').textContent=free?'WASD — полёт · мышь — обзор · Shift — ускорение · Tab — выход':mode2D?'Перетаскивай карту · прокручивай для масштаба · ПКМ по звезде — действия':'Перетаскивай пространство · прокручивай для масштаба · ПКМ по звезде — действия';canvas.setAttribute('aria-label',free?'Свободная камера, WASD для полёта, мышь для обзора':(mode2D?'Двухмерная карта связей. Перетаскивайте для перемещения':'Трёхмерная карта связей. Перетаскивайте для вращения')+', колесо для масштаба, ПКМ для меню действий');if(persist&&!free)try{localStorage.setItem(VIEW_KEY,mode2D?'2d':'3d')}catch{}schedule()}
function panBy(dx,dy){if(cameraFlight){cameraFlight=null;panTarget=center.slice()}const scale=Math.max(1e-10,Math.min(wrap.clientWidth,wrap.clientHeight)/650*zoomTarget);panTarget=panTarget.map((v,i)=>clamp(v-(dx*flatRight[i]+dy*flatDown[i])/scale,-1e12,1e12));if(reduce)center=panTarget.slice();schedule()}
function flightStep(dt){const b=basis(yawTarget,pitchTarget),front=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),side=Number(keys.has('KeyD'))-Number(keys.has('KeyA')),up=Number(keys.has('Space'))-Number(keys.has('ControlLeft')||keys.has('ControlRight')),norm=Math.max(1,Math.hypot(front,side,up)),speed=flightSpeed*(keys.has('ShiftLeft')||keys.has('ShiftRight')?4:1);const target=b.forward.map((v,i)=>(v*front+b.right[i]*side+(i===1?-up:0))*speed/norm);flightVelocity=flightVelocity.map((v,i)=>mix(v,target[i],1-Math.exp(-dt*9)));eye=eye.map((v,i)=>v+flightVelocity[i]*dt);if(Math.hypot(...flightVelocity)<.02&&!keys.size)flightVelocity=[0,0,0]}

function hash(s){let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
const random=rng(529405),stars=Array.from({length:mobileGPU?120:360},()=>{const u=random()*2-1,a=random()*Math.PI*2,r=620+random()*260;return [Math.sqrt(1-u*u)*Math.cos(a)*r,u*r,Math.sqrt(1-u*u)*Math.sin(a)*r,.25+random()*.75,.4+random()*1.25]});
const smoother=t=>{t=clamp(t,0,1);return t*t*t*(t*(t*6-15)+10)};
function project(p,W,H){const c=free?eye:center,X=p[0]-c[0],Y=p[1]-c[1],Z=p[2]-c[2],b=projection||basis(),x=X*b.right[0]+Z*b.right[2],y=X*b.down[0]+Y*b.down[1]+Z*b.down[2],depth=X*b.forward[0]+Y*b.forward[1]+Z*b.forward[2],near=(free?0:1200/zoom)+depth,base=Math.min(W,H)/650*zoom,focal=Math.min(W,H)/650*1200,scale=focal/Math.max(free?1.5:35,near);if((free||flat<=.0001)&&near<(free?1.5:35))return {x:0,y:0,z:depth,s:-1};const k=free?0:smoother(flat);return {x:W/2+mix(x*scale,X*base,k),y:H/2+mix(y*scale,Y*base,k),z:depth*(1-k),s:mix(scale,base,k)}}

function positionAt(x,y){const W=wrap.clientWidth,H=wrap.clientHeight,unit=Math.min(W,H)/650,b=basis(),dx=x-W/2,dy=y-H/2;if(mode2D)return [center[0]+dx/(unit*zoom),center[1]+dy/(unit*zoom),center[2]];const depth=free?clamp(Math.hypot(...[nodes.get(selected)?.x??0,nodes.get(selected)?.y??0,nodes.get(selected)?.z??0].map((v,i)=>v-eye[i])),180,900):1200/zoom,origin=free?eye.map((v,i)=>v+b.forward[i]*depth):center,scale=unit*1200/depth;return origin.map((v,i)=>v+(dx*b.right[i]+dy*b.down[i])/scale)}
function attemptPlace(x,y){const point=positionAt(x,y);if(!point.every(v=>Number.isFinite(v)&&Math.abs(v)<=10000000)){toast('Приблизьте карту, чтобы создать звезду','error');return}if(!state.admin&&[...nodes.values()].some(n=>(n.x-point[0])**2+(n.y-point[1])**2<60**2)){toast('Выберите свободное место чуть дальше от другой звезды','error');return}cancelPlacement();createStar(point)}
function cancelPlacement(){placementMode=false;placementPointer=null;wrap.classList.remove('placing');$('cosmos-place-mode').hidden=true;schedule()}
function togglePlacement(){if(!canAuthor()){toast('Создавать звёзды могут подтверждённые игроки и модераторы','error');return}if(placementMode){cancelPlacement();return}if(!requireProfile())return;cancelLink();closeContext();if(free&&document.pointerLockElement===canvas){attemptPlace(wrap.clientWidth/2,wrap.clientHeight/2);return}placementMode=true;wrap.classList.add('placing');$('cosmos-place-mode').hidden=false;canvas.focus({preventScroll:true});schedule()}
function canMoveStar(key){const n=nodes.get(key);return !!n&&key!==root&&(!n.blackHole||state.admin&&!(n.blackHoleEarned&&state.profile&&lower(state.profile.nickname)===key))}
function beginMove(e,key){if(free||!state.staff||!canAuthor()||!key)return false;if(key===root){toast('MrSnowPaw остаётся началом координат');return true}
 if(moveDrag){
  if(moveDrag.pointer!=null)return true;
  if(moveDrag.key===key){if(e){moveDrag.pointer=e.pointerId;moveDrag.x=e.clientX;moveDrag.y=e.clientY;canvas.setPointerCapture(e.pointerId);updateMoveHint(nodes.get(key))}return true}
  // A wheel-only adjustment can be saved before switching directly to another star.
  finishMove(false);
 }
 const n=nodes.get(key);if(!n)return false;if(!canMoveStar(key)){toast('Чёрную дыру нельзя перемещать');return true}cancelLink();cancelPlacement();cameraFlight=null;panTarget=center.slice();yawTarget=yaw;pitchTarget=pitch;zoomTarget=zoom;flat=flatTarget;projection=basis();velocity=[0,0];panVelocity=[0,0];auto=false;$('cosmos-auto').setAttribute('aria-pressed','false');
 const W=wrap.clientWidth,H=wrap.clientHeight,unit=Math.min(W,H)/650,orig=[n.x,n.y,n.z],a=project(orig,W,H),distance=1200/zoom;if(a.s<=0||!Number.isFinite(distance)||zoom<.00001){toast('Приблизьте карту, чтобы переместить звезду','error');return true}
 moveDrag={key,pointer:e?.pointerId??null,x:e?.clientX??0,y:e?.clientY??0,orig,origin:center.slice(),basis:basis(),flat:mode2D,W,H,base:unit*zoom,focal:unit*1200,distance,depth:distance+a.z,sx:a.x,sy:a.y,changed:false};if(e)canvas.setPointerCapture(e.pointerId);select(key);wrap.classList.add('moving-star');$('cosmos-move-mode').hidden=false;updateMoveHint(n);schedule();return true}
function updateMoveHint(n){$('cosmos-move-coords').textContent='X '+n.x.toFixed(1)+' · Y '+n.y.toFixed(1)+' · Z '+n.z.toFixed(1);$('cosmos-move-help').textContent=mode2D?'Перетаскивание X / Y · отпустите ЛКМ для сохранения':moveDrag?.pointer==null?'Колесо — глубина · отпустите Shift для сохранения':'ЛКМ — по экрану · колесо — глубина · отпустите ЛКМ для сохранения'}
function applyMovePreview(m){const n=nodes.get(m.key);if(!n)return;const u=m.sx-m.W/2,v=m.sy-m.H/2;let world;if(m.flat)world=[m.origin[0]+u/m.base,m.origin[1]+v/m.base,m.orig[2]];else{const d=m.depth,b=m.basis;world=m.origin.map((value,i)=>value+b.forward[i]*(d-m.distance)+b.right[i]*u*d/m.focal+b.down[i]*v*d/m.focal)}if(!world.every(v=>Number.isFinite(v)&&Math.abs(v)<=10000000))return;[n.x,n.y,n.z]=world;n.from=world.slice();n.born=0;n.appearing=false;m.changed=Math.hypot(n.x-m.orig[0],n.y-m.orig[1],n.z-m.orig[2])>.01;updateMoveHint(n);schedule()}
function previewMove(e){const m=moveDrag;if(!m||m.pointer!==e.pointerId)return;m.sx+=e.clientX-m.x;m.sy+=e.clientY-m.y;m.x=e.clientX;m.y=e.clientY;applyMovePreview(m)}
function depthWheel(e){if(free||mode2D||!state.staff||!canAuthor()||!e.shiftKey)return false;const r=canvas.getBoundingClientRect(),hit=hitAt(e.clientX-r.left,e.clientY-r.top)?.key,key=moveDrag?.pointer!=null?moveDrag.key:(hit&&hit!==root?hit:moveDrag?.key||selected);if(!beginMove(null,key)||!moveDrag)return true;const m=moveDrag,raw=e.deltaY||e.deltaX,delta=clamp(raw*(e.deltaMode===1?16:e.deltaMode===2?400:1),-360,360);if(!Number.isFinite(delta)||delta===0)return true;const old=m.depth;m.depth=clamp(old*Math.exp(delta*.00165),40,Math.max(1e7,old));applyMovePreview(m);schedule();return true}
function detachMovePointer(){const m=moveDrag;if(!m||m.pointer==null)return;const pointer=m.pointer;m.pointer=null;try{if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer)}catch{}}
// Save each completed drag immediately, but never block another Shift-drag on a network round trip.
function flushMoveSync(){
 if(movePending||moveDrag||!moveNeedsSync)return;
 moveNeedsSync=false;refreshScene(true).catch(()=>{}).finally(schedule);
}
function finishMove(cancel=false){
 const m=moveDrag;if(!m)return Promise.resolve();
 detachMovePointer();moveDrag=null;wrap.classList.remove('moving-star');$('cosmos-move-mode').hidden=true;
 const n=nodes.get(m.key);
 if(!n){flushMoveSync();return Promise.resolve()}
 const restore=position=>{[n.x,n.y,n.z]=position;n.from=position.slice();n.born=0;gravity=lite?new Map():gravityField(nodes);schedule()};
 if(cancel||!m.changed){restore(m.orig);flushMoveSync();return Promise.resolve()}
 gravity=lite?new Map():gravityField(nodes);const target=[n.x,n.y,n.z],version=(moveVersions.get(m.key)||0)+1;
 moveVersions.set(m.key,version);
 if(!moveConfirmed.has(m.key))moveConfirmed.set(m.key,m.orig.slice());
 movePending++;
 const job=moveSaveTail.then(async()=>{
  try{
   await rpc('constellation_move_star_3d',{n:m.key,new_x:target[0],new_y:target[1],new_z:target[2]});
   moveConfirmed.set(m.key,target.slice());toast('Положение сохранено для всех');
  }catch(e){
   // A slow failure must not undo a subsequent drag or a later queued save of the same star.
   if(moveVersions.get(m.key)===version&&moveDrag?.key!==m.key)restore(moveConfirmed.get(m.key)||m.orig);
   toast(e.message,'error');
  }finally{
   movePending--;moveNeedsSync=true;
   if(!movePending){moveVersions.clear();moveConfirmed.clear()}
   flushMoveSync();schedule();
  }
 });
 moveSaveTail=job.catch(()=>{});
 return job;
}
function flyTo(key,reset=false){if(moveDrag)finishMove(false);const n=nodes.get(key);if(!n)return;if(free)setView(false);if(!reset&&zoomTarget<.12)zoomTarget=1;const to=[n.x,n.y,n.z];velocity=[0,0];panVelocity=[0,0];panTarget=to.slice();if(reset){yawTarget=yaw+Math.atan2(Math.sin(.35-yaw),Math.cos(.35-yaw));pitchTarget=-.12;zoomTarget=1}if(reduce){center=to;yaw=yawTarget;pitch=pitchTarget;zoom=zoomTarget;cameraFlight=null}else if(Math.hypot(...to.map((v,i)=>v-center[i]))>.01){cameraFlight={from:center.slice(),to,start:performance.now(),duration:clamp(1250+Math.hypot(...to.map((v,i)=>v-center[i]))*.65,1250,1850)}}else cameraFlight=null;schedule()}
function changeZoom(factor){if(moveDrag||!Number.isFinite(factor)||factor<=0)return;if(free){flightSpeed=clamp(flightSpeed*factor,30,30000);$('cosmos-flight-speed').textContent=Math.round(flightSpeed)+' ед./с';return}zoomTarget=clamp(zoomTarget*factor,MIN_ZOOM,MAX_ZOOM);if(reduce)zoom=zoomTarget;schedule()}
function at(n,t){if(!n.born||lite)return [n.x,n.y,n.z];const p=ease((t-n.born)/1150);return [mix(n.from[0],n.x,p),mix(n.from[1],n.y,p),mix(n.from[2],n.z,p)]}
// A small set of cached, layered stellar sprites keeps each frame inexpensive.
function starSprite(color){
 const c=document.createElement('canvas');c.width=c.height=160;const g=c.getContext('2d'),m=80,r=80/3;
 const rgb=color.join(','),hot=color.map(v=>Math.round(mix(v,255,.72))).join(',');
 const glow=g.createRadialGradient(m,m,r*.85,m,m,76);
 for(const [x,a] of [[0,.5],[.09,.24],[.24,.08],[.48,.022],[1,0]])glow.addColorStop(x,'rgba('+rgb+','+a+')');
 g.fillStyle=glow;g.fillRect(0,0,160,160);
 const core=g.createRadialGradient(m,m,0,m,m,r);
 core.addColorStop(0,'rgb('+hot+')');core.addColorStop(.58,'rgb('+hot+')');core.addColorStop(.9,'rgb('+rgb+')');core.addColorStop(1,'rgb('+color.map(v=>Math.round(v*.65)).join(',')+')');
 g.fillStyle=core;g.beginPath();g.arc(m,m,r,0,Math.PI*2);g.fill();return c
}
const starSprites=new Map(),degrees=new Map(),styles=new Map(),scaleColors=[[0,'#78b9ff'],[4,'#a2ccff'],[9,'#d3e8ff'],[14,'#f1f8ff'],[20,'#fffbed'],[28,'#fff1c4'],[38,'#ffe5a7'],[50,'#ffd9a8'],[65,'#ffd0bd'],[80,'#ffc4d2'],[105,'#fbb0d1'],[135,'#f98bb9'],[170,'#f56c9f'],[210,'#f05286'],[260,'#ec3d72']];
function colorRgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))}
function blendStellarColor(a,b,t){const ca=colorRgb(a),cb=colorRgb(b);return '#'+ca.map((v,i)=>Math.round(mix(v,cb[i],clamp(t,0,1))).toString(16).padStart(2,'0')).join('')}
function colorFor(key){const n=nodes.get(key);if(n?.blackHole)return '#f68d42';if(n?.color)return n.color;if(key===root)return '#ff365e';const degree=degrees.get(key)||0,i=scaleColors.findIndex(([count])=>count>=degree);if(i===0)return scaleColors[0][1];if(i<0)return scaleColors.at(-1)[1];const [lo,first]=scaleColors[i-1],[hi,second]=scaleColors[i],t=clamp((degree-lo)/(hi-lo),0,1),a=colorRgb(first),b=colorRgb(second);return '#'+a.map((c,k)=>Math.round(mix(c,b[k],t)).toString(16).padStart(2,'0')).join('')}
function spriteFor(key){const item=styles.get(key)||(()=>{const bucket=colorRgb(colorFor(key)).map(v=>Math.min(255,Math.round(v/4)*4)),id=bucket.join(','),v={id,bucket};styles.set(key,v);return v})();const {id,bucket}=item;if(!starSprites.has(id)){if(starSprites.size>=96)starSprites.delete(starSprites.keys().next().value);starSprites.set(id,starSprite(bucket))}return starSprites.get(id)}
const sphereSurfaces=new Map(),lastSphereSurface=new Map();let fallbackSurfaceBudget=1;
function starWorldRadius(key){return nodes.get(key)?.blackHole?73:key===root?25:5.7+16*(1-Math.exp(-(degrees.get(key)||0)/23))}
function apparentRadius(key,p,W,H){const world=starWorldRadius(key);if(nodes.get(key)?.blackHole){const scale=free?(p.z>world?1/Math.sqrt(Math.max(.04,1-(world/p.z)**2)):2):1;return clamp(world*p.s*scale,mobileGPU?4.5:4.3,free?Math.max(W,H)*1.5:mode2D?85:292)}if(!free)return clamp(world*p.s,key===root?1.8:W<=850?1.7:.8,mode2D?(key===root?33:clamp(world*1.35,12,29)):(key===root?120:clamp(world*5,35,105)));const correction=p.z>world?1/Math.sqrt(Math.max(.035,1-(world/p.z)**2)):2;return clamp(world*p.s*correction,key===root?1.8:.8,Math.max(W,H)*1.8)}
function sphereSurface(key,point){
 const dx=free?eye[0]-point[0]:-projection.forward[0],dy=free?eye[1]-point[1]:-projection.forward[1],dz=free?eye[2]-point[2]:-projection.forward[2],dist=Math.max(.001,Math.hypot(dx,dy,dz)),longitude=Math.atan2(dx,dz),latitude=Math.asin(clamp(dy/dist,-1,1)),a=Math.round(longitude*(mobileGPU?5:12))/(mobileGPU?5:12),b=Math.round(latitude*(mobileGPU?5:12))/(mobileGPU?5:12),color=colorFor(key),cacheKey=key+'|'+color+'|'+a+'|'+b;
 if(sphereSurfaces.has(cacheKey))return sphereSurfaces.get(cacheKey);
 if(fallbackSurfaceBudget<=0)return lastSphereSurface.get(key)?.color===color?lastSphereSurface.get(key).canvas:null;fallbackSurfaceBudget--;
 const c=document.createElement('canvas'),N=mobileGPU?88:192;c.width=c.height=N;const g=c.getContext('2d'),img=g.createImageData(N,N),d=img.data,rgb=colorRgb(color),seed=hash(key)%719*.029,sa=Math.sin(a),ca=Math.cos(a),sb=Math.sin(b),cb=Math.cos(b),radius=N*.49;
 // Map each pixel to the forward surface of a unit sphere. Texture follows world normals,
 // not camera-facing screen coordinates, so it changes naturally as the observer travels.
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){const u=(x+.5-N/2)/radius,v=(y+.5-N/2)/radius,rr=u*u+v*v;if(rr>1)continue;const z=Math.sqrt(1-rr),nx=-u*ca-v*sa*sb+z*sa*cb,ny=v*cb+z*sb,nz=u*sa-v*ca*sb+z*ca*cb;
  const n1=Math.sin(nx*13+ny*17+nz*8+seed),n2=Math.sin(nx*31-ny*29+nz*19+n1*3.2+seed),n3=Math.sin(nx*73+ny*54-nz*43+n2*2.4),flow=Math.sin(nx*22-nz*19+ny*14+n1*3.6),granule=(n1*.22+n2*.32+n3*.18+flow*.28),limb=.57+.43*Math.pow(z,.53),temp=clamp(.52+.46*granule+.08*z,.08,.95),brightness=limb*(.86+.25*granule),i=(y*N+x)*4;
  for(let k=0;k<3;k++)d[i+k]=Math.round(clamp((rgb[k]*(1-temp)+255*temp)*brightness,0,255));d[i+3]=Math.round(255*clamp((1-Math.sqrt(rr))*radius,0,1));
 }g.putImageData(img,0,0);if(sphereSurfaces.size>=24)sphereSurfaces.delete(sphereSurfaces.keys().next().value);sphereSurfaces.set(cacheKey,c);if(lastSphereSurface.size>=24)lastSphereSurface.delete(lastSphereSurface.keys().next().value);lastSphereSurface.set(key,{color,canvas:c});return c
}
function rebuildDegrees(){edgeDrawSize=-1;degrees.clear();styles.clear();for(const e of edges.values()){degrees.set(e.a,(degrees.get(e.a)||0)+1);degrees.set(e.b,(degrees.get(e.b)||0)+1)}}
function edgeId(a,b){return JSON.stringify([a,b].sort())}
// Distance is measured in world space, not screen pixels, so rotation/zoom cannot cause flickering.
// Keep short, local groups readable and progressively quiet very long inter-cluster links.
function edgeStrength(a,b){
 const distance=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
 const excess=Math.max(0,distance-280)/720;
 return .025+.975/(1+Math.pow(excess,3.4));
}
// A short, interruptible fade rather than toggling opacity on a selection.
function advanceLinkFocus(edge,target,dt){
 const from=edge.emphasis??0;
 let next=reduce?target:mix(from,target,1-Math.exp(-dt*9.5));
 if(Math.abs(next-target)<.002)next=target;
 edge.emphasis=next;return next;
}
// Accretion streams bend into a black hole and glow in its own warm palette.
function voidConnection(g,a,b,holeA,holeB,ca,cb,style,progress,reveal,fromA,t){
 const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<.15)return;
 const bendA=holeA?Math.min(len*.35,a.radius*1.25):0,bendB=holeB?Math.min(len*.35,b.radius*1.25):0;
 const point=u=>{const off=bendA*Math.sin(Math.PI*u)*Math.exp(-u*3.8)-bendB*Math.sin(Math.PI*u)*Math.exp((u-1)*3.8);return [a.x+dx*u-dy/len*off,a.y+dy*u+dx/len*off]};
 const grad=g.createLinearGradient(a.x,a.y,b.x,b.y);
 grad.addColorStop(0,holeA?'#ff8b38':ca);
 if(holeA)grad.addColorStop(.20,'#ffc176');
 if(holeB)grad.addColorStop(.80,'#ffc176');
 grad.addColorStop(1,holeB?'#ff8b38':cb);g.strokeStyle=grad;
 const path=(start,end)=>{let p=point(start);g.beginPath();g.moveTo(...p);const segments=Math.max(3,Math.ceil(Math.abs(end-start)*14));for(let i=1;i<=segments;i++){p=point(mix(start,end,i/segments));g.lineTo(...p)}};
 path(0,progress);g.globalAlpha=style.glow*1.3;g.lineWidth=style.glowWidth*1.2;g.stroke();g.globalAlpha=style.alpha;g.lineWidth=style.width*1.08;g.stroke();
 if(reveal<1&&reveal>0&&progress>=1){path(fromA?0:1,fromA?reveal:1-reveal);g.globalAlpha=.30;g.lineWidth=1.35;g.stroke()}
 // Subtle flowing highlights move inward; only a short segment by the hole lights up.
 if(!reduce&&progress>=1&&style.alpha>.09){
  const cycle=(t*.00028)%1;
  for(const [enabled,end] of [[holeA,0],[holeB,1]]){if(!enabled)continue;const u=end?mix(.55,.98,cycle):mix(.45,.02,cycle);
   path(clamp(u-.017,0,1),clamp(u+.017,0,1));g.strokeStyle='#ffdfb6';g.globalAlpha=style.alpha*.45*Math.sin(cycle*Math.PI);g.lineWidth=style.width+1;g.stroke()}
 }g.globalAlpha=1;
}
function connectionStyle(strength,focus,dimming=1){
 const baseOpacity=mix(1,.5,dimming);
 // Long unselected links remain almost invisible; a selected link is readable,
 // but its thin core and restrained halo never compete with the stars themselves.
 // Other links have half their usual opacity and halo; focus interpolates both.
 return {
  alpha:mix((mobileGPU?.32:.46)*strength*baseOpacity,mobileGPU?.56:.62,focus),
  width:mix(mix(.60,1,strength),1.18,focus),
  glow:mix(.045*strength*strength*baseOpacity,.048,focus),
  glowWidth:mix(mix(1.5,3.2,strength),3.3,focus)
 };
}
let connectionCanvas=null,connectionContext=null,connectionMask=null;
function connectionLayer(w,h,dpr){
 if(!connectionCanvas){connectionCanvas=document.createElement('canvas');connectionContext=connectionCanvas.getContext('2d',{alpha:true})}
 if(connectionCanvas.width!==w||connectionCanvas.height!==h){connectionCanvas.width=w;connectionCanvas.height=h}
 const g=connectionContext;g.setTransform(dpr,0,0,dpr,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.clearRect(0,0,w/dpr,h/dpr);return {canvas:connectionCanvas,context:g}
}
// Core clearance scales with the apparent sphere; the outer edge feathers into
// the glow. A single tiny cached mask serves every star, even in flight mode.
function stellarMaskRadius(radius){return radius*1.48+.9}
function stellarLinkMask(){
 if(connectionMask)return connectionMask;
 const mask=document.createElement('canvas');mask.width=mask.height=96;
 const g=mask.getContext('2d'),r=g.createRadialGradient(48,48,0,48,48,48);
 r.addColorStop(0,'rgba(0,0,0,1)');r.addColorStop(.72,'rgba(0,0,0,1)');r.addColorStop(.88,'rgba(0,0,0,.40)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,96,96);
 connectionMask=mask;return mask
}
function applySnapshot(data,animate=false,focus=null){if(!Array.isArray(data?.stars)||!Array.isArray(data?.links))return;const incoming=new Set(),freshEdges=new Set(),t=performance.now();let linked=false,birthed=false;
 for(const p of data.stars){if(typeof p.key!=='string'||typeof p.name!=='string'||![p.x,p.y,p.z].every(Number.isFinite))continue;incoming.add(p.key);const previous=nodes.get(p.key);if(previous){previous.name=p.name;previous.blackHole=p.black_hole===true;previous.blackHoleEarned=p.black_hole_earned===true;previous.blackHoleTest=p.black_hole_test===true;previous.description=typeof p.description==='string'?p.description:null;previous.color=/^#[0-9a-f]{6}$/i.test(p.color||'')?p.color:null;if(previous.x!==p.x||previous.y!==p.y||previous.z!==p.z){previous.from=animate?at(previous,t):[p.x,p.y,p.z];previous.x=p.x;previous.y=p.y;previous.z=p.z;previous.born=animate&&!reduce?t:0;previous.appearing=false}continue}const born=animate&&!reduce?t:0;nodes.set(p.key,{name:p.name,blackHole:p.black_hole===true,blackHoleEarned:p.black_hole_earned===true,blackHoleTest:p.black_hole_test===true,description:typeof p.description==='string'?p.description:null,color:/^#[0-9a-f]{6}$/i.test(p.color||'')?p.color:null,x:p.x,y:p.y,z:p.z,from:[p.x,p.y,p.z],born,appearing:!!born});birthed=true}
 for(const p of data.links){const id=edgeId(p.a,p.b);if(!nodes.has(p.a)||!nodes.has(p.b))continue;freshEdges.add(id);if(!edges.has(id)){edges.set(id,{a:p.a,b:p.b,born:animate&&!reduce?t:0});linked=true}}
 for(const k of nodes.keys())if(!incoming.has(k)&&k!==root)nodes.delete(k);
 for(const id of edges.keys())if(!freshEdges.has(id)||!nodes.has(edges.get(id).a)||!nodes.has(edges.get(id).b))edges.delete(id);
 rebuildDegrees();gravity=lite?new Map():gravityField(nodes);if(!initialFit){initialFit=true;let extent=270;for(const n of nodes.values())extent=Math.max(extent,(mode2D?Math.hypot(n.x,n.y):Math.hypot(n.x,n.y,n.z)));zoom=zoomTarget=Math.min(1,270/extent)}if(linkFrom&&!nodes.has(linkFrom))cancelLink();if(selected!==null&&!nodes.has(selected))selected=null;
 select(focus&&nodes.has(focus)?focus:selected,!!focus);if(animate){if(birthed)playEffect('birth');if(linked)playEffect('bind')}schedule()}
function restoreSnapshot(){try{const stored=JSON.parse(localStorage.getItem(CACHE_KEY)||localStorage.getItem('sandpex-constellation-snapshot-v2'));if(stored&&Date.now()-stored.time<CACHE_TTL){cacheReady=true;applySnapshot(stored.data);return true}}catch{}return false}
async function syncConstellation(animate=false,focus=null){if(!state.db||moveDrag||movePending)return;if(syncTask){await syncTask;if(moveDrag||movePending||!focus&&!animate)return}syncTask=(async()=>{const data=await rpc('constellation_snapshot');lastSnapshotAt=Date.now();if(moveDrag||movePending)return;const key=JSON.stringify(data),active=snapshotReady; snapshotReady=true;cacheReady=true;wrap.classList.remove('loading-scene');if(key!==sceneKey||focus||!active){sceneKey=key;applySnapshot(data,active&&animate,focus)}else if(!active)select(selected);try{localStorage.setItem(CACHE_KEY,JSON.stringify({time:Date.now(),data}))}catch{} })();try{await syncTask}finally{syncTask=null}}

function refreshScene(animate=true,focus=null){return syncConstellation(animate,focus).catch(e=>{toast(e.message,'error');throw e})}
function cancelLink(){linkFrom=null;linkPointer=null;wrap.classList.remove('linking');$('cosmos-link-mode').hidden=true;schedule()}
function linkInstruction(){if(!linkFrom)return;if(touchSpace.matches){$('cosmos-link-instruction').textContent='Коснитесь звезды — связать · удержание — разорвать';return}$('cosmos-link-instruction').textContent=!state.staff&&linkFrom!==ownKey()?'Выберите свою звезду · ЛКМ / ПКМ':'ЛКМ — соединить · ПКМ — разорвать · E — выход'}
function beginLink(key){if(!canAuthor()||!requireProfile())return;cancelPlacement();if(!nodes.has(key))return;linkFrom=key;linkPointer=null;wrap.classList.add('linking');$('cosmos-link-mode').hidden=false;$('cosmos-link-source').textContent=nodes.get(key).name;linkInstruction();select(key);schedule()}
async function finishLink(key){if(!linkFrom||linkBusy||key===linkFrom||!canAuthor()||!nodes.has(key))return;const from=linkFrom;if(!state.staff&&from!==ownKey()&&key!==ownKey()){toast('Можно создать связь только со своим ником','error');return}if(edges.has(edgeId(from,key))){toast('Эти звёзды уже связаны');return}linkBusy=true;$('cosmos-link-instruction').textContent='Сохраняем связь…';try{const result=await rpc('constellation_link',{first_nick:from,second_nick:key});await refreshScene(true);toast(({requested:'Запрос отправлен. Связь появится после принятия.',pending:'Запрос уже ожидает принятия',linked:'Связь создана и сохранена для всех',exists:'Связь уже существует'})[result]||'Готово');}catch(e){toast(e.message,'error')}finally{linkBusy=false;linkInstruction()}}
async function removeLink(key){if(!linkFrom||linkBusy||key===linkFrom||!canAuthor()||!nodes.has(key))return;const from=linkFrom,id=edgeId(from,key);if(!state.staff&&from!==ownKey()&&key!==ownKey()){toast('Можно разрывать только свои связи','error');return}if(!edges.has(id)){toast('Между этими звёздами нет связи');return}linkBusy=true;$('cosmos-link-instruction').textContent='Разрываем связь…';try{await rpc('constellation_remove',{first_nick:from,second_nick:key});edges.delete(id);rebuildDegrees();select(selected);toast('Связь разорвана для всех');await refreshScene(true).catch(()=>{})}catch(e){toast(e.message,'error')}finally{linkBusy=false;linkInstruction();schedule()}}
function schedule(){if(voidTimer){clearTimeout(voidTimer);voidTimer=0}if(!frame&&!document.hidden)frame=requestAnimationFrame(draw)}
function scheduleVoid(){if(lite)return;if(!voidTimer&&!frame&&!document.hidden)voidTimer=setTimeout(()=>{voidTimer=0;schedule()},mobileGPU?(edges.size>2000?110:85):(edges.size>3000?90:60))}
function draw(t){frame=0;const W=wrap.clientWidth,H=wrap.clientHeight;if(!W||!H)return;const dpr=Math.min(devicePixelRatio||1,lite?1:mobileGPU?1.15:2),w=Math.round(W*dpr),h=Math.round(H*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}ctx.setTransform(dpr,0,0,dpr,0,0);if(lite){zoom=zoomTarget;panVelocity=[0,0];velocity=[0,0];cameraFlight=null;center=panTarget.slice();projection=basis();if(!cacheReady&&!snapshotReady){ctx.fillStyle='#081220';ctx.fillRect(0,0,W,H);screen=[];return}screen=drawLiteScene(ctx,{W,H,nodes,edges,center,zoom,selected,root,linkFrom,linkPointer,placementPointer:placementMode?placementPointer:null,colorFor,radiusFor:apparentRadius,invalidate:schedule});return}const elapsed=last?t-last:16,dt=elapsed>100?.016:Math.min(.033,Math.max(.008,elapsed/1000));last=t;
 if(free)flightStep(dt);if(auto&&!mode2D&&!free&&!reduce)yawTarget+=dt*.095;if(!mode2D&&!free&&!drag&&!reduce&&Math.hypot(...velocity)>.0005){yawTarget+=velocity[0]*dt*60;pitchTarget=clamp(pitchTarget+velocity[1]*dt*60,-1.45,1.45);velocity=velocity.map(v=>v*Math.pow(.89,dt*60))}
 if(cameraFlight){const p=smoother((t-cameraFlight.start)/cameraFlight.duration);center=cameraFlight.from.map((v,i)=>mix(v,cameraFlight.to[i],p));if(p>=1){cameraFlight=null;panTarget=center.slice()}}else if(mode2D){if(!drag&&!reduce&&Math.hypot(...panVelocity)>.1){panBy(panVelocity[0]*dt*60,panVelocity[1]*dt*60);panVelocity=panVelocity.map(v=>v*Math.pow(.86,dt*60))}center=center.map((v,i)=>mix(v,panTarget[i],reduce?1:1-Math.exp(-dt*18)));if(Math.hypot(...center.map((v,i)=>v-panTarget[i]))<.01)center=panTarget.slice()}
 flat=mix(flat,flatTarget,reduce?1:1-Math.exp(-dt*8));const viewSettling=Math.abs(flat-flatTarget)>.0005;if(!viewSettling)flat=flatTarget;const panning=mode2D&&Math.hypot(...center.map((v,i)=>v-panTarget[i]))>.01;const dtAnim=Math.max(.008,dt),rotEase=reduce?1:1-Math.exp(-dtAnim*20),zoomEase=reduce?1:1-Math.exp(-dtAnim*10);yaw=mix(yaw,yawTarget,rotEase);pitch=mix(pitch,pitchTarget,rotEase);zoom=Math.exp(mix(Math.log(zoom),Math.log(zoomTarget),zoomEase));const settling=Math.abs(yaw-yawTarget)+Math.abs(pitch-pitchTarget)+Math.abs(Math.log(zoom/zoomTarget))>.0004;if(!settling){yaw=yawTarget;pitch=pitchTarget;zoom=zoomTarget}
 projection=basis();ctx.fillStyle='#06101d';ctx.fillRect(0,0,W,H);
 if(!mobileGPU){const neb=ctx.createRadialGradient(W*.5,H*.48,0,W*.5,H*.48,Math.min(W,H)*.72);neb.addColorStop(0,'#2d284629');neb.addColorStop(.45,'#0c294334');neb.addColorStop(1,'#04091400');ctx.fillStyle=neb;ctx.fillRect(0,0,W,H);}
 const points=new Map();let moving=false;if(!cacheReady&&!snapshotReady){screen=[];return}
 for(const [key,n] of nodes){const age=t-n.born;if(n.born&&age<1150)moving=true;const base=at(n,t),world=reduce||moveDrag?base:gravityOffset(base,gravity.get(key),t,free?0:flat),p=project(world,W,H);p.world=world;p.radius=p.s>0?apparentRadius(key,p,W,H):0;points.set(key,p)}
 const holes=[...nodes.entries()].filter(([k,n])=>n.blackHole&&points.get(k)?.s>0).map(([k])=>points.get(k)).filter(p=>{const r=p.radius*HOLE_EXTENT;return p.x+r>=0&&p.x-r<=W&&p.y+r>=0&&p.y-r<=H}).sort((a,b)=>b.radius-a.radius).slice(0,mobileGPU?3:6);
 if(holes.length&&!moveDrag&&!reduce)for(const [key,p] of points){if(p.s<=0||nodes.get(key).blackHole)continue;[p.x,p.y]=bendLight(p.x,p.y,holes.filter(h=>mode2D||h.z<p.z),.85)}
 for(const star of stars){let sx,sy;if(free){const depth=dot(star,projection.forward);if(depth<=25)continue;const f=Math.min(W,H)/650*1200;sx=W/2+dot(star,projection.right)*f/depth;sy=H/2+dot(star,projection.down)*f/depth;if(sx<0||sy<0||sx>W||sy>H)continue}else{sx=((star[0]*.91-yaw*70)%W+W)%W;sy=((star[1]*.83-pitch*70)%H+H)%H}if(holes.length&&!reduce)[sx,sy]=bendLight(sx,sy,holes,1);ctx.fillStyle='rgba(185,210,239,'+star[3]*.54+')';ctx.fillRect(sx,sy,star[4],star[4])}
 
 // Connections are composited on their own reusable layer. Punch out the stellar
 // discs before compositing: a translucent glow must never reveal a line through a star.
 const dimTarget=selected===null?0:1,dimming=advanceLinkFocus(sceneFocus,dimTarget,dt);
 let connectionTransition=dimming!==dimTarget;
 const lineLayer=connectionLayer(w,h,dpr),g=lineLayer.context;
 g.lineCap='round';
 const edgeCells=new Set(),edgeColors=new Map(),edgeColor=k=>{if(!edgeColors.has(k))edgeColors.set(k,colorFor(k));return edgeColors.get(k)};
 if(edgeDrawSelected!==selected||edgeDrawSize!==edges.size){
  edgeDrawSelected=selected;edgeDrawSize=edges.size;const dim=[],bright=[];
  for(const e of edges.values())(selected===e.a||selected===e.b?bright:dim).push(e);
  edgeDrawOrder=dim.concat(bright);
 }
 let drewLink=false;
 for(const edge of edgeDrawOrder){
  const target=selected===edge.a||selected===edge.b?1:0;
  const emphasis=advanceLinkFocus(edge,target,dt);
  if(emphasis!==target)connectionTransition=true;
  const highlighted=target>0||emphasis>.015;
  const a=points.get(edge.a),b=points.get(edge.b);if(!a||!b||a.s<=0||b.s<=0)continue;
  const p=ease((t-edge.born)/1000),tx=mix(a.x,b.x,p),ty=mix(a.y,b.y,p),length=Math.hypot(tx-a.x,ty-a.y);if(p<1)moving=true;
  if(length<.15||!highlighted&&length<3)continue;
  if(!highlighted&&Math.min(a.s,b.s)<.14){const cells=[a,b].map(v=>Math.floor(v.x/12)+':'+Math.floor(v.y/12)).sort().join('|');if(edgeCells.has(cells))continue;edgeCells.add(cells)}
  if(Math.max(a.x,tx)<-10||Math.min(a.x,tx)>W+10||Math.max(a.y,ty)<-10||Math.min(a.y,ty)>H+10)continue;
  const reveal=target&&!reduce?smoother((t-selectionBegan)/820):1;
  if(target&&reveal<1)connectionTransition=true;
  const strength=edgeStrength(a.world,b.world),style=connectionStyle(strength,target&&reveal<1?0:emphasis,dimming),ca=edgeColor(edge.a),cb=edgeColor(edge.b);
  const endColor=p<1?blendStellarColor(ca,cb,p):cb;
  const holeA=nodes.get(edge.a)?.blackHole,holeB=nodes.get(edge.b)?.blackHole;
  if(holeA||holeB){voidConnection(g,a,b,holeA,holeB,ca,cb,style,p,reveal,selected===edge.a,t);drewLink=true;continue}
  let stroke=ca;
  if(ca!==endColor){const grad=g.createLinearGradient(a.x,a.y,tx,ty);grad.addColorStop(0,ca);grad.addColorStop(1,endColor);stroke=grad}
  g.strokeStyle=stroke;g.beginPath();g.moveTo(a.x,a.y);g.lineTo(tx,ty);
  if(!mobileGPU||emphasis>.03){g.globalAlpha=style.glow;g.lineWidth=style.glowWidth;g.stroke()}
  g.globalAlpha=style.alpha;g.lineWidth=style.width;g.stroke();g.globalAlpha=1;
  // The accent unfolds OUTWARD from the selected star, including when a
  // shared connection was already highlighted by the previously selected star.
  if(target&&reveal<1&&reveal>0&&p>=1){
   const fromA=selected===edge.a,origin=fromA?a:b,other=fromA?b:a,c0=fromA?ca:cb,c1=fromA?cb:ca;
   const ex=mix(origin.x,other.x,reveal),ey=mix(origin.y,other.y,reveal),end=blendStellarColor(c0,c1,reveal);
   if(Math.hypot(ex-origin.x,ey-origin.y)>.15){
    const accent=connectionStyle(strength,1,dimming),grad=g.createLinearGradient(origin.x,origin.y,ex,ey);
    const tip=Math.max(.82,1-7/Math.hypot(ex-origin.x,ey-origin.y));
    grad.addColorStop(0,c0);grad.addColorStop(tip,blendStellarColor(c0,end,tip));grad.addColorStop(1,end+'00');
    g.strokeStyle=grad;g.beginPath();g.moveTo(origin.x,origin.y);g.lineTo(ex,ey);
    g.globalAlpha=Math.max(0,(accent.glow-style.glow)/(1-style.glow));g.lineWidth=accent.glowWidth;g.stroke();
    g.globalAlpha=Math.max(0,(accent.alpha-style.alpha)/(1-style.alpha));g.lineWidth=accent.width;g.stroke();g.globalAlpha=1;
   }
  }
  drewLink=true;
  if(p<1){g.globalAlpha=style.alpha;g.fillStyle=endColor;g.beginPath();g.arc(tx,ty,2,0,Math.PI*2);g.fill();g.globalAlpha=1}
 }
 if(linkFrom){const p=points.get(linkFrom),q=linkPointer;if(p&&p.s>0&&q){
  const target=hitAt(q.x,q.y)?.key,ca=edgeColor(linkFrom),cb=target&&target!==linkFrom?edgeColor(target):'#dbe7ff';
  if(Math.hypot(q.x-p.x,q.y-p.y)>.15){const gradient=g.createLinearGradient(p.x,p.y,q.x,q.y);gradient.addColorStop(0,ca);gradient.addColorStop(1,cb);g.strokeStyle=gradient}else g.strokeStyle=ca;
  g.globalAlpha=.60;g.lineWidth=1.2;g.setLineDash([5,6]);g.beginPath();g.moveTo(p.x,p.y);g.lineTo(q.x,q.y);g.stroke();g.setLineDash([]);g.globalAlpha=1;drewLink=true
 }}
 if(drewLink){
  g.globalCompositeOperation='destination-out';
  const mask=stellarLinkMask();
  for(const p of points.values()){
   if(p.s<=0)continue;const r=stellarMaskRadius(p.radius);
   if(p.x+r<0||p.y+r<0||p.x-r>W||p.y-r>H)continue;
   g.drawImage(mask,p.x-r,p.y-r,2*r,2*r);
  }
  g.globalCompositeOperation='source-over';ctx.drawImage(lineLayer.canvas,0,0,w,h,0,0,W,H);
 }
 if(placementMode&&placementPointer){const q=placementPointer;ctx.strokeStyle='#cbb7eab0';ctx.lineWidth=1;ctx.beginPath();ctx.arc(q.x,q.y,13,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(q.x,q.y,2,0,Math.PI*2);ctx.fillStyle='#e2d4ff';ctx.fill()}
 screen=[];const sorted=[...nodes.entries()].filter(([k])=>{const p=points.get(k);const margin=Math.max(80,p.radius*(nodes.get(k).blackHole?HOLE_EXTENT:3));return p.s>0&&p.x>=-margin&&p.y>=-margin&&p.x<=W+margin&&p.y<=H+margin}).sort((a,b)=>mode2D&&flat>.999?Number(!!a[1].blackHole)-Number(!!b[1].blackHole):points.get(b[0]).z-points.get(a[0]).z),labelCells=new Set(),dotCells=new Set(),dense=nodes.size>40;
 const visible=[];
 for(const [key,n] of sorted){
  const p=points.get(key),focus=key===selected,founder=key===root,linking=key===linkFrom,sz=p.radius;
  const cellDot=Math.floor(p.x/6)+':'+Math.floor(p.y/6);
  if(!n.blackHole&&!focus&&!founder&&!linking&&p.s<.18&&dotCells.has(cellDot))continue;
  dotCells.add(cellDot);
  const opacity=founder||sz>=20?1:free?clamp(1-p.z/9000,.72,.95):clamp(1-p.z/4500,.72,.96),birth=n.appearing&&n.born?ease((t-n.born)/1050):1;
  visible.push({key,n,p,focus,founder,linking,sz,opacity:opacity*birth,x:p.x,y:p.y,radius:sz,color:colorRgb(colorFor(key)),seed:(hash(key)%2048)/113,viewX:(p.x-W/2)/(Math.min(W,H)/650*1200)*(1-flat),viewY:(p.y-H/2)/(Math.min(W,H)/650*1200)*(1-flat)});
 }
 // Native GPU path: a single compositing operation and one batched draw call.
 // The canvas-only fallback retains a defined disc and detailed cached near surfaces.
 const surfaceBasis=mode2D&&flat>.999?{right:[1,0,0],down:[0,1,0],forward:[0,0,1]}:projection;
 // Paint far-to-near, interleaving holes with star batches. A nearer star
 // is never hidden by a more distant black hole merely because of its type.
 fallbackSurfaceBudget=1;
 function paintStars(items){
  if(!items.length)return;let gpu=false;try{stellarRenderer ||= new StellarRenderer();gpu=stellarRenderer.draw(ctx,items,W,H,surfaceBasis,t,mobileGPU)}catch{if(stellarRenderer)stellarRenderer.failed=true}
  if(!gpu)for(const item of items){const {key,p,sz,opacity}=item;ctx.globalAlpha=opacity;const r=sz*3;
   ctx.drawImage(spriteFor(key),p.x-r,p.y-r,2*r,2*r);
   if(sz>18){const surface=sphereSurface(key,p.world);if(surface){ctx.globalAlpha=opacity*smoother((sz-18)/20);ctx.drawImage(surface,p.x-sz,p.y-sz,2*sz,2*sz)}}
  }ctx.globalAlpha=1;
 }
 let batch=[];
 for(const item of visible){
  if(!item.n.blackHole){batch.push(item);continue}
  paintStars(batch);batch=[];
  const p=item.p,camera=free?eye:center.map((v,i)=>v-projection.forward[i]*1200/zoom),
   view=mode2D&&flat>.999?surfaceBasis.forward:p.world.map((v,i)=>v-camera[i]);
  drawBlackHole(ctx,p,t,{reduce,alpha:item.opacity,basis:surfaceBasis,view,key:item.key,flat:mode2D&&flat>.999,lowPower:mobileGPU,W,H});
 }
 paintStars(batch);
 for(const {key,n,p,focus,founder,linking,sz,opacity} of visible){
  if(!n.blackHole&&holes.some(h=>h!==p&&(!mode2D?h.z<p.z:true)&&Math.hypot(p.x-h.x,p.y-h.y)<h.radius*.95))continue;
  ctx.globalAlpha=opacity;
  if(!n.blackHole&&n.appearing&&n.born&&t-n.born<1150){const f=clamp((t-n.born)/1150,0,1);ctx.globalAlpha=(1-f)*.5;ctx.strokeStyle='#b9ccff';ctx.lineWidth=1;ctx.beginPath();ctx.arc(p.x,p.y,sz+4+38*f,0,Math.PI*2);ctx.stroke();ctx.globalAlpha=opacity}
 if((focus||linking)&&(!free||sz<100)&&!n.blackHole){ctx.strokeStyle=linking?'#dca4ff9c':'#b4d7ff58';ctx.lineWidth=.85;ctx.beginPath();ctx.arc(p.x,p.y,sz+7,0,Math.PI*2);ctx.stroke();}
 let tw=0;const labelY=p.y+(n.blackHole&&mode2D&&flat>.999?sz*1.93:sz)+10,cell=Math.floor(p.x/105)+':'+Math.floor(p.y/31);if(focus||linking||n.blackHole||(founder&&p.s>.12)||p.s>(W<=850?.20:.27)&&!labelCells.has(cell)&&(!dense||p.s>.65)){labelCells.add(cell);ctx.font=(focus?'650 ':'500 ')+Math.round(clamp(13*p.s,11,18))+'px system-ui';ctx.textAlign='center';ctx.textBaseline='top';tw=ctx.measureText(n.name).width;ctx.strokeStyle='#07111d99';ctx.lineWidth=2;ctx.lineJoin='round';if(!mobileGPU||focus||founder)ctx.strokeText(n.name,p.x,labelY);ctx.fillStyle=founder?'#f0f6ff':'#e5f1ff';ctx.fillText(n.name,p.x,labelY)}
 screen.push({key,x:p.x,y:p.y,r:Math.max(14,sz+9),tw,labelY});ctx.globalAlpha=1}
 if(connectionTransition||moving||auto||drag||cameraFlight||settling||viewSettling||panning||Math.hypot(...velocity)>.0005||mode2D&&!reduce&&Math.hypot(...panVelocity)>.1||free&&(keys.size||Math.hypot(...flightVelocity)>.02))schedule();else if(!reduce&&(holes.some(h=>h.radius>=6)||visible.some(v=>v.p.s>.035&&gravity.has(v.key))))scheduleVoid()
}
let nickFitFrame=0;
function fitSelectedName(){if(nickFitFrame)cancelAnimationFrame(nickFitFrame);nickFitFrame=requestAnimationFrame(()=>{nickFitFrame=0;const name=$('cosmos-selected');if(!name?.clientWidth)return;name.style.fontSize='';const size=parseFloat(getComputedStyle(name).fontSize),available=name.clientWidth,needed=name.scrollWidth;if(Number.isFinite(size)&&needed>available)name.style.fontSize=Math.max(10.5,Math.floor(size*available/needed*10)/10)+'px'})}
new ResizeObserver(fitSelectedName).observe(document.querySelector('.cosmos-card-head'));
function select(key,flight=false){
 if(key!==null&&!nodes.has(key))return;
 const changed=selected!==key;if(changed)selectionBegan=performance.now();selected=key;const n=nodes.get(key),active=!!n;
 if(active&&flight&&!free&&(changed||Math.hypot(n.x-center[0],n.y-center[1],n.z-center[2])>1))flyTo(key);
 const card=document.querySelector('.cosmos-card'),name=$('cosmos-selected'),count=active?(degrees.get(key)||0):0;
 card.classList.toggle('no-selection',!active);card.setAttribute('aria-label',active?'Выбранная звезда':'Выбор звезды');
 name.textContent=active?n.name:'Выбрать звезду';name.title=active?n.name:'Нажмите звезду на карте или откройте список';
 $('cosmos-deselect').hidden=!active;$('cosmos-card-star').hidden=!active;$('cosmos-phone-count').hidden=!active;
 $('cosmos-kind').textContent=active?starDescription(key):'Нажмите на звезду или выберите игрока в меню.';
 $('cosmos-phone-description').textContent=active?starDescription(key):'';
 $('cosmos-phone-count').textContent='✦ '+count;$('cosmos-phone-count').disabled=!count;$('cosmos-phone-count').title='Показать связи · '+count;
 $('cosmos-pull').textContent='✦ Связи · '+count;$('cosmos-pull').disabled=!count;
 if(active){$('cosmos-card-star').classList.toggle('black-hole',!!n.blackHole);$('cosmos-card-star').style.setProperty('--stellar-color',colorFor(key));$('cosmos-phone-profile').href=$('cosmos-profile').href='index.html?nick='+encodeURIComponent(n.name)}
 else{$('cosmos-phone-profile').removeAttribute('href');$('cosmos-profile').removeAttribute('href')}
 $('cosmos-count').textContent=nodes.size+' '+(nodes.size===1?'игрок':'игроков')+' · '+edges.size+' связей';
 $('cosmos-limit').textContent=snapshotReady?'Общее созвездие · данные сохранены на сервере.':'Синхронизация созвездия…';
 const list=$('cosmos-node-select'),keyList=[...nodes.keys()].join('|');
 if(optionsKey!==keyList){optionsKey=keyList;list.replaceChildren(el('option',{value:''},'Выбрать игрока…'),...[...nodes.entries()].sort((a,b)=>a[1].name.localeCompare(b[1].name)).map(([k,n])=>el('option',{value:k},n.name)))}
 list.value=key??'';
 $('cosmos-own').hidden=!state.profile?.verified;$('cosmos-manage').hidden=!active||!canAuthor()||(!state.staff&&ownKey()!==key);
 $('cosmos-create').hidden=!canAuthor();$('cosmos-link').hidden=!active||!canAuthor();
 $('cosmos-move').hidden=!active||!state.staff||!canAuthor()||!canMoveStar(key);$('cosmos-desc').hidden=!active||!state.admin||!canAuthor();$('cosmos-color').hidden=!active||!state.staff||!canAuthor()||!!n?.blackHole;
 $('cosmos-color').style.color=active?colorFor(key):'';const holeButton=$('cosmos-black-hole');if(holeButton){holeButton.hidden=!active||!state.admin||!canAuthor();holeButton.textContent=n?.blackHoleTest?'◉ Отключить тестовую дыру':'◉ Чёрная дыра (тест)'}fitSelectedName();schedule()
}
function clearSelection(){
 if(moveDrag)finishMove(false);closeContext();cancelLink();cardMore.open=false;
 if(cameraFlight){cameraFlight=null;panTarget=center.slice()}
 select(null);
}
const cardMore=$('cosmos-card-more'),musicPanel=$('cosmos-music-panel'),phoneSpace=matchMedia('(max-width:850px)'),touchSpace=matchMedia('(hover:none) and (pointer:coarse)');
$('cosmos-phone-count').onclick=()=>{cardMore.open=false;pull()};
$('cosmos-phone-info').onclick=()=>{cardMore.open=false;showStarInfo(selected)};
$('cosmos-selected').addEventListener('click',()=>{if(selected===null){cardMore.open=!cardMore.open;return}if(phoneSpace.matches){cardMore.open=false;showStarInfo(selected)}});
$('cosmos-deselect').onclick=clearSelection;
musicPanel.addEventListener('toggle',()=>{if(musicPanel.open&&phoneSpace.matches)cardMore.open=false});
cardMore.addEventListener('toggle',()=>{if(cardMore.open&&phoneSpace.matches)musicPanel.open=false});
document.addEventListener('pointerdown',e=>{if(phoneSpace.matches&&musicPanel.open&&!musicPanel.contains(e.target))musicPanel.open=false},true);
if(touchSpace.matches)$('cosmos-place-mode').querySelector('small').textContent='Коснитесь нужной точки на карте';

document.addEventListener('pointerdown',e=>{if(cardMore.open&&!cardMore.contains(e.target))cardMore.open=false},true);
cardMore.addEventListener('click',e=>{if(e.target.closest('button'))cardMore.open=false});
cardMore.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cardMore.open=false;cardMore.querySelector('summary').focus()}});
const musicSelect=$('cosmos-track-select'),musicSlider=$('cosmos-track-seek');for(const track of COSMOS_TRACKS)musicSelect.append(el('option',{value:track.id},track.title));let scrubbing=false;
const fmtTime=n=>{n=Math.max(0,Math.floor(n||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
function updateMusicUI(info=audio?.info()){const isAdmin=!!state.admin;$('cosmos-music-panel').hidden=!isAdmin;$('cosmos-now-playing').hidden=muted||!info;
 if(info){$('cosmos-now-title').textContent=info.title;musicSelect.value=info.id;musicSlider.disabled=!isAdmin;musicSlider.max=String(info.duration);$('cosmos-track-duration').textContent=fmtTime(info.duration);if(!scrubbing){musicSlider.value=String(info.time);$('cosmos-track-current').textContent=fmtTime(info.time)}}
 else{musicSlider.disabled=true;musicSlider.max='0';musicSlider.value='0';musicSelect.value='';$('cosmos-track-current').textContent='0:00';$('cosmos-track-duration').textContent='0:00'}}
function playbackError(e){stopAudio();toast('Не удалось воспроизвести композицию. Попробуйте ещё раз.','error')}
function getAudio(){return audio||(audio=new CosmosAudio(updateMusicUI,playbackError))}
const effects=new CosmosEffects();let effectsOn=!lite;try{effectsOn=!lite&&localStorage.getItem('sandpex-cosmos-effects')!=='off'}catch{}
function effectUI(){$('cosmos-effects').textContent=effectsOn?'✧ Эффекты включены':'✧ Эффекты выключены';$('cosmos-effects').setAttribute('aria-pressed',String(effectsOn))}
function playEffect(kind){if(effectsOn&&!document.hidden)effects.play(kind)}
function playBind(){playEffect('bind')}
for(const type of ['pointerdown','keydown'])document.addEventListener(type,()=>{if(effectsOn)effects.unlock()},{capture:true,passive:true});
$('cosmos-effects').onclick=()=>{if(lite)return;effectsOn=!effectsOn;if(!effectsOn)effects.pending=null;try{localStorage.setItem('sandpex-cosmos-effects',effectsOn?'on':'off')}catch{}effectUI();if(effectsOn){effects.unlock();playEffect('birth')}};effectUI();
function stopAudio(dispose=false){soundToken++;soundPending=false;muted=true;if(audio){if(dispose){audio.dispose();audio=null}else audio.pause()}$('cosmos-sound').textContent='♫ Включить звук';$('cosmos-sound').setAttribute('aria-pressed','false');updateMusicUI()}
async function toggleAudio(){if(!muted||soundPending){stopAudio();return}const token=++soundToken;soundPending=true;try{const instance=getAudio();$('cosmos-sound').textContent='♫ Звук включается…';await instance.start();if(token!==soundToken||audio!==instance)return;soundPending=false;muted=false;$('cosmos-sound').textContent='♫ Звук включён';$('cosmos-sound').setAttribute('aria-pressed','true');updateMusicUI()}catch(e){if(token===soundToken)playbackError(e)}}
async function controlMusic(action){if(!state.admin)return;try{const instance=getAudio();await action(instance,!muted);updateMusicUI()}catch(e){playbackError(e)}}
musicSelect.onchange=()=>{if(!state.admin)return;if(!musicSelect.value){controlMusic((a,play)=>a.step(1,play));return}controlMusic((a,play)=>a.choose(musicSelect.value,play))};
$('cosmos-track-prev').onclick=()=>controlMusic((a,play)=>a.step(-1,play));$('cosmos-track-next').onclick=()=>controlMusic((a,play)=>a.step(1,play));
musicSlider.addEventListener('pointerdown',()=>{if(state.admin)scrubbing=true});musicSlider.addEventListener('input',()=>{if(state.admin){scrubbing=true;$('cosmos-track-current').textContent=fmtTime(Number(musicSlider.value))}});musicSlider.addEventListener('change',()=>{scrubbing=false;if(state.admin&&audio)audio.seek(Number(musicSlider.value));updateMusicUI()});musicSlider.addEventListener('pointercancel',()=>{scrubbing=false;updateMusicUI()});musicSlider.addEventListener('blur',()=>{scrubbing=false;updateMusicUI()});
async function loadPlayers(){if(loadingPlayers)return loadingPlayers;loadingPlayers=(async()=>{if(!state.db)throw Error('Карта ещё загружается. Попробуйте чуть позже.');const [base,hidden,additions]=await Promise.all([fetch('players.json?v=115').then(r=>{if(!r.ok)throw Error('Не удалось загрузить список ников');return r.json()}),query(state.db.from('map_hidden').select('name')),query(state.db.from('map_additions').select('name,hidden'))]);const ban=new Set(hidden.data.map(p=>lower(p.name)));players=new Map([...base,...additions.data].filter(p=>!p.hidden&&!ban.has(lower(p.name))&&p.name!=='SANDPEX').map(p=>[lower(p.name),p.name]));if(players.has(root))players.set(root,'MrSnowPaw');return players})();try{return await loadingPlayers}catch(e){loadingPlayers=null;throw e}}
async function createStar(point){if(!canAuthor()||!requireProfile())return;if(!Array.isArray(point)){togglePlacement();return}releaseMouse();const {body,dialog:d,close}=dialog('Создать ник'),input=el('input',{type:'search',placeholder:'Введите ник игрока…','aria-label':'Найти ник на карте',autocomplete:'off',maxlength:100}),results=el('div',{class:'cosmos-picker-results',role:'listbox','aria-label':'Ники обычной карты'});d.classList.add('cosmos-picker');body.append(el('div',{class:'cosmos-picker-intro'},el('span',{},'✦'),el('div',{},el('strong',{},'Добавить существующего игрока'),el('p',{},'Только ники с обычной карты. Звезда сохраняется на сервере и появится у всех игроков.'))),input,results);results.append(notice('Загрузка ников…'));input.disabled=true;try{loadingPlayers=null;await loadPlayers();if(!d.isConnected)return;input.disabled=false;let choosing=false;const choose=async key=>{if(choosing)return;if(!players.has(key)){toast('Ник не найден','error');return}if(nodes.has(key)){close();select(key,true);return}choosing=true;input.disabled=true;results.inert=true;try{await rpc('constellation_add_star_at',{n:key,new_x:point[0],new_y:point[1],new_z:point[2]});close();await refreshScene(true);select(key);toast('Звезда добавлена в общее созвездие')}catch(e){toast(e.message,'error');input.disabled=false;results.inert=false}finally{choosing=false}};const render=()=>{results.replaceChildren();const q=input.value.trim().toLowerCase();if(!q){results.append(el('p',{class:'muted smalltext'},'Начните вводить ник игрока.'));return}const found=[...players.entries()].filter(([k])=>k.includes(q)).sort(([a],[b])=>Number(b===q)-Number(a===q)||Number(b.startsWith(q))-Number(a.startsWith(q))||a.localeCompare(b)).slice(0,30);if(!found.length){results.append(empty('Такого ника на карте нет'));return}for(const [k,name] of found){const b=el('button',{class:'cosmos-picker-result',type:'button',role:'option'},el('span',{class:'cosmos-picker-star','aria-hidden':'true'},'✦'),el('strong',{},name),el('small',{},nodes.has(k)?'На сцене':'Добавить ＋'));b.onclick=()=>choose(k);results.append(b)}};input.oninput=render;input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();const k=lower(input.value.trim());if(players.has(k))choose(k)}};render();input.focus()}catch(e){if(d.isConnected)results.replaceChildren(notice(e.message,'error'))}}
function pull(){const key=selected,n=nodes.get(key);if(!n)return;const related=[...edges.values()].filter(e=>e.a===key||e.b===key);if(!related.length){toast('У игрока пока нет открытых связей');return}flyTo(key);zoomTarget=Math.min(zoomTarget,1);const t=performance.now();if(!reduce)for(const e of related)e.born=t;playBind();schedule()}
function starDescription(key){const count=degrees.get(key)||0,n=nodes.get(key);if(n?.blackHole)return n.blackHoleEarned?'Это... Конец? · чёрная дыра':'Чёрная дыра · тестовый режим';return n?.description||(key===root?'Основатель · первая звезда':count>=300?'Целая вселенная · звезда легенд':count>=200?'Сердце галактики · гипергигант':count>=150?'Создатель созвездий · сверхгигант':count>=100?'Легенда знакомств · сверхгигант':count>=75?'Объединитель · звезда-гигант':count>=50?'Центр галактики · яркий гигант':count>=25?'Душа сообщества · гигант':count>=12?'Общительный · большая звезда':count>=6?'Среди друзей · сияющая звезда':count>=3?'Дружелюбный · растущая звезда':count>=1?'Первые знакомства · молодая звезда':'Путешественник · одинокая звезда')}
function editDescription(key){if(!state.admin||!canAuthor()||!requireProfile())return;const n=nodes.get(key);if(!n)return;releaseMouse();const {body,close}=dialog('Описание · '+n.name),input=field('Короткое описание','textarea',{rows:3,maxlength:180,placeholder:'Автоматическое описание'});input.input.value=n.description||'';const save=btn('Сохранить',()=>working(save,async()=>{await rpc('constellation_describe_star',{n:key,new_description:input.input.value});close();await refreshScene(true);toast('Описание сохранено')}),'primary');body.append(notice('Описание отображается под ником на карте. Пустое поле возвращает стандартное описание.'),input.row,save)}
function showStarInfo(key){const n=nodes.get(key);if(!n)return;releaseMouse();const count=degrees.get(key)||0,{body,dialog:d}=dialog(n.name);d.classList.add('cosmos-info-dialog');body.append(el('div',{class:'cosmos-picker-intro'},el('span',{},n.blackHole?'🕳️':'✦'),el('div',{},el('strong',{},n.blackHole?'Чёрная дыра':key===root?'Основатель SandPex':'Звезда SandPex'),el('p',{},starDescription(key)),el('small',{class:'muted'},count+' связей в созвездии'))),el('a',{class:'btn secondary',href:'index.html?nick='+encodeURIComponent(n.name)},'Открыть ник на карте ↗'));if(state.admin)body.append(btn('Изменить описание',()=>{d.close();editDescription(key)},'secondary'),btn(n.blackHoleTest?'Отключить тестовую чёрную дыру':'Превратить в чёрную дыру (тест)',()=>{d.close();toggleBlackHole(key)},'secondary'));if(state.staff&&canMoveStar(key))body.append(btn('Изменить координаты',()=>{d.close();editPosition(key)},'secondary'));}
function activateStar(key){if(linkFrom&&key!==linkFrom){finishLink(key);return}if(selected===key){showStarInfo(key);return}select(key,true)}
async function toggleBlackHole(key){
 if(!state.admin||!requireProfile())return;const n=nodes.get(key);if(!n)return;
 try{await rpc('constellation_black_hole',{n:key,enabled:!n.blackHoleTest});await refreshScene(true,key);toast(n.blackHoleTest?'Тестовая чёрная дыра включена':'Тестовый режим выключен')}catch(e){toast(e.message,'error')}
}
function editColor(key){if(!state.staff||!canAuthor()||!requireProfile())return;const n=nodes.get(key);if(!n)return;releaseMouse();const {body,dialog:d,close}=dialog('Цвет звезды · '+n.name),picker=field('Выбрать цвет','input',{type:'color',value:colorFor(key)}),preview=el('div',{class:'cosmos-color-preview'}),custom=btn('Сохранить цвет',()=>working(custom,()=>save(picker.input.value)),'primary'),automatic=btn('Автоматический цвет',()=>working(automatic,()=>save(null)),'secondary');async function save(value){await rpc('constellation_color_star',{n:key,new_color:value});close();await refreshScene(true);toast(value?'Цвет сохранён':'Включён автоматический цвет')}body.append(notice('Автоматические оттенки меняются постепенно. До 14 связей — голубые и белые, 20–50 — тёплые, после 80 — розовые; красно-розовые — только при сотнях связей.'),preview,el('small',{class:'muted'},(degrees.get(key)||0)+' связей · '+(n.color?'Ручной цвет':'Автоматический цвет')),picker.row,el('div',{class:'row'},custom,automatic))}
function editPosition(key){if(!state.staff||!canAuthor()||!canMoveStar(key)||!requireProfile())return;const n=nodes.get(key);if(!n)return;releaseMouse();const {body,dialog:d,close}=dialog('Координаты · '+n.name),x=field('X — горизонталь','input',{type:'number',step:'any',min:-10000000,max:10000000,required:true,value:String(Math.round(n.x*100)/100)}),y=field('Y — вертикаль','input',{type:'number',step:'any',min:-10000000,max:10000000,required:true,value:String(Math.round(n.y*100)/100)}),z=field('Z — глубина','input',{type:'number',step:'any',min:-10000000,max:10000000,required:true,value:String(Math.round(n.z*100)/100)}),save=el('button',{class:'btn primary',type:'submit'},'Сохранить положение'),f=el('form',{class:'form-grid'},x.row,y.row,z.row,notice('Координаты общие для всех посетителей. В 3D Shift + колесо меняет глубину относительно камеры.'),save);body.append(f);f.onsubmit=e=>{e.preventDefault();working(save,async()=>{await rpc('constellation_move_star_3d',{n:key,new_x:Number(x.input.value),new_y:Number(y.input.value),new_z:Number(z.input.value)});close();await refreshScene(true,key);toast('Координаты сохранены для всех')})}}
function hitAt(x,y){return [...screen].reverse().find(p=>Math.hypot(p.x-x,p.y-y)<p.r||(p.tw>0&&Math.abs(x-p.x)<p.tw/2+6&&y>p.labelY-4&&y<p.labelY+21))}
function closeContext(restore=false){if(!contextMenu)return;contextMenu.remove();contextMenu=null;if(restore)canvas.focus({preventScroll:true})}
function menuItem(icon,label,action,options={}){const b=el('button',{class:'cosmos-menu-item'+(options.accent?' accent':''),type:'button',role:'menuitem','aria-disabled':options.disabled?'true':'false',disabled:!!options.disabled},el('span',{class:'cosmos-menu-icon','aria-hidden':'true'},icon),el('span',{},label));b.onclick=()=>{if(b.disabled)return;closeContext();action()};return b}
function openContext(key,x,y){closeContext();if(linkFrom){if(key&&!linkBusy)return removeLink(key);return}velocity=[0,0];panVelocity=[0,0];auto=false;$('cosmos-auto').setAttribute('aria-pressed','false');const chosenPoint=key&&!state.admin?null:positionAt(x,y),n=key&&nodes.get(key);if(n)select(key);releaseMouse();const menu=el('div',{class:'cosmos-context',role:'menu','aria-label':n?'Действия с игроком '+n.name:'Действия с картой'});menu.append(el('div',{class:'cosmos-menu-head'},el('span',{class:'cosmos-menu-star','aria-hidden':'true'},n?'✦':'◈'),el('div',{},el('small',{},n?'ИГРОК SANDPEX':'КОСМИЧЕСКАЯ КАРТА'),el('strong',{},n?n.name:'Созвездие'))));const items=[];
 if(n){if(state.admin)items.push(menuItem('＋','Создать звезду здесь',()=>{if(chosenPoint.every(v=>Number.isFinite(v)&&Math.abs(v)<=10000000))createStar(chosenPoint);else toast('Приблизьте карту','error')}));if(canAuthor())items.push(menuItem('✧','Создать связь',()=>beginLink(key),{accent:true}));
 if(state.admin){items.push(menuItem('✎','Изменить описание',()=>editDescription(key)));items.push(menuItem('◉',n.blackHoleTest?'Отключить тестовую чёрную дыру':'Превратить в чёрную дыру (тест)',()=>toggleBlackHole(key),{accent:true}));}if(state.staff&&!n.blackHole)items.push(menuItem('◉','Изменить цвет звезды',()=>editColor(key),{accent:true}));if(state.staff&&canMoveStar(key))items.push(menuItem('✥','Изменить координаты X / Y / Z',()=>editPosition(key),{accent:true}));items.push(menuItem('ⓘ','Информация о звезде',()=>showStarInfo(key)),menuItem('✦','Показать связи',()=>{select(key);pull()}),menuItem('◎','Перелететь к звезде',()=>select(key,true)),menuItem('⌖','Открыть ник на карте',()=>{location.href='index.html?nick='+encodeURIComponent(n.name)}),menuItem('⧉','Копировать ник',async()=>{try{await navigator.clipboard.writeText(n.name);toast('Ник скопирован')}catch{toast('Не удалось скопировать ник','error')}}));if(canAuthor()&&(state.staff||ownKey()===key))items.push(menuItem('⚙','Настроить связи',()=>{select(key);$('cosmos-manage').click()}))}
 else{if(canAuthor())items.push(menuItem('＋','Создать звезду здесь',()=>{if(chosenPoint.every(v=>Number.isFinite(v)&&Math.abs(v)<=10000000)){if(!state.admin&&[...nodes.values()].some(n=>(n.x-chosenPoint[0])**2+(n.y-chosenPoint[1])**2<60**2))toast('Выберите место чуть дальше от другой звезды','error');else createStar(chosenPoint)}else toast('Приблизьте карту','error')},{accent:true}));items.push(menuItem('⌖','Вернуться к MrSnowPaw',()=>{select(root,true);flyTo(root,true)}),menuItem(mode2D?'◈':'▱',mode2D?'Перейти в 3D':'Перейти в 2D',()=>setView(!mode2D)),menuItem('⟳','Автовращение',()=>$('cosmos-auto').click(),{disabled:mode2D}),menuItem('♫',!muted||soundPending?'Выключить звук':'Включить звук',toggleAudio),menuItem('↺','Вернуть камеру в начало',()=>$('cosmos-clear').click()))}
 menu.append(...items);wrap.append(menu);contextMenu=menu;const maxX=Math.max(8,wrap.clientWidth-menu.offsetWidth-8),maxY=Math.max(8,wrap.clientHeight-menu.offsetHeight-8);menu.style.left=clamp(x,8,maxX)+'px';menu.style.top=clamp(y,8,maxY)+'px';const enabled=items.filter(b=>!b.disabled);enabled[0]?.focus({preventScroll:true});menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeContext(true);return}if(!['ArrowDown','ArrowUp','Home','End','Tab'].includes(e.key))return;e.preventDefault();const i=enabled.indexOf(document.activeElement),j=e.key==='Home'?0:e.key==='End'?enabled.length-1:(i+(e.key==='ArrowUp'||e.shiftKey?-1:1)+enabled.length)%enabled.length;enabled[j]?.focus()})}
canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(e.pointerType==='touch'||touchHold||performance.now()-heldAt<700&&heldAt>0)return;const r=canvas.getBoundingClientRect(),x=document.pointerLockElement===canvas?r.width/2:e.clientX-r.left,y=document.pointerLockElement===canvas?r.height/2:e.clientY-r.top,hit=hitAt(x,y);openContext(hit?.key,x,y)});
canvas.addEventListener('keydown',e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){e.preventDefault();const p=screen.find(p=>p.key===selected);openContext(selected,p?.x??wrap.clientWidth/2,p?.y??wrap.clientHeight/2)}});
document.addEventListener('pointerdown',e=>{if(contextMenu&&!contextMenu.contains(e.target))closeContext()},true);document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(moveDrag)finishMove(true);else if(placementMode)cancelPlacement();else if(contextMenu)closeContext(true);else if(linkFrom)cancelLink()}});window.addEventListener('resize',()=>closeContext());
let pointers=new Map(),touchHold=null,heldPointer=null,heldAt=0;
function clearTouchHold(){if(touchHold){clearTimeout(touchHold.timer);touchHold=null}}
function startTouchHold(e,x,y){clearTouchHold();if(e.pointerType!=='touch'||!e.isPrimary||pointers.size!==1||free||placementMode||moveDrag)return;const id=e.pointerId,clientX=e.clientX,clientY=e.clientY;touchHold={id,clientX,clientY,timer:setTimeout(()=>{if(!touchHold||pointers.size!==1)return;touchHold=null;heldPointer=id;heldAt=performance.now();drag=null;velocity=[0,0];panVelocity=[0,0];pointers.delete(id);try{if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id)}catch{}openContext(hitAt(x,y)?.key,x,y);schedule()},500)}}
canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;closeContext();const bounds=canvas.getBoundingClientRect(),atX=e.clientX-bounds.left,atY=e.clientY-bounds.top;if(placementMode){attemptPlace(document.pointerLockElement===canvas?bounds.width/2:atX,document.pointerLockElement===canvas?bounds.height/2:atY);return}if(e.shiftKey&&beginMove(e,(screen.find(p=>p.key===selected&&p.key!==root&&Math.hypot(p.x-atX,p.y-atY)<p.r)||hitAt(atX,atY))?.key))return;if(free&&document.pointerLockElement===canvas){const hit=hitAt(wrap.clientWidth/2,wrap.clientHeight/2);if(hit)activateStar(hit.key);return}if(free&&e.pointerType==='mouse')lockMouse();canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);startTouchHold(e,atX,atY);drag={x:e.clientX,y:e.clientY,moved:false};velocity=[0,0];panVelocity=[0,0];auto=false;$('cosmos-auto').setAttribute('aria-pressed','false');schedule()});canvas.addEventListener('pointermove',e=>{if(touchHold&&e.pointerId===touchHold.id&&Math.hypot(e.clientX-touchHold.clientX,e.clientY-touchHold.clientY)>9)clearTouchHold();if(moveDrag){previewMove(e);return}if(placementMode){const bounds=canvas.getBoundingClientRect();placementPointer={x:e.clientX-bounds.left,y:e.clientY-bounds.top};schedule();return}if(free&&document.pointerLockElement===canvas){yawTarget+=e.movementX*.0022;pitchTarget=clamp(pitchTarget+e.movementY*.0022,-1.55,1.55);if(linkFrom)linkPointer={x:wrap.clientWidth/2,y:wrap.clientHeight/2};schedule();return}if(linkFrom&&!pointers.has(e.pointerId)){const r=canvas.getBoundingClientRect();linkPointer={x:e.clientX-r.left,y:e.clientY-r.top};schedule()}if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId);if(pointers.size===2){const other=[...pointers.entries()].find(([id])=>id!==e.pointerId)[1],before=Math.hypot(old[0]-other[0],old[1]-other[1]),after=Math.hypot(e.clientX-other[0],e.clientY-other[1]);changeZoom(after/Math.max(1,before));drag.moved=true}else{const dx=e.clientX-old[0],dy=e.clientY-old[1];if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>5)drag.moved=true;if(mode2D){panBy(dx,dy);panVelocity=[dx,dy]}else{velocity=[dx*.004,dy*.004];yawTarget+=velocity[0];pitchTarget=clamp(pitchTarget+velocity[1],-1.45,1.45)}lastMove=performance.now()}pointers.set(e.pointerId,[e.clientX,e.clientY]);schedule()});function pointerEnd(e){clearTouchHold();if(heldPointer===e.pointerId){heldPointer=null;return}if(moveDrag&&moveDrag.pointer===e.pointerId){finishMove(e.type==='pointercancel');return}if(!pointers.has(e.pointerId))return;pointers.delete(e.pointerId);if(pointers.size)return;const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(drag&&!drag.moved&&e.type!=='pointercancel'){const hit=hitAt(x,y);if(hit)activateStar(hit.key);velocity=[0,0]}if(performance.now()-lastMove>100){velocity=[0,0];panVelocity=[0,0]}drag=null;schedule()}canvas.addEventListener('pointerup',pointerEnd);canvas.addEventListener('pointercancel',pointerEnd);
canvas.addEventListener('wheel',e=>{e.preventDefault();closeContext();if(depthWheel(e))return;changeZoom(Math.exp(-clamp(e.deltaY,-240,240)*.0012))},{passive:false});canvas.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(e.key)){e.preventDefault();if(mode2D){const dx=e.key==='ArrowLeft'?45:e.key==='ArrowRight'?-45:0,dy=e.key==='ArrowUp'?45:e.key==='ArrowDown'?-45:0;if(dx||dy)panBy(dx,dy)}else{if(e.key==='ArrowLeft')yawTarget-=.12;if(e.key==='ArrowRight')yawTarget+=.12;if(e.key==='ArrowUp')pitchTarget=clamp(pitchTarget-.12,-1.45,1.45);if(e.key==='ArrowDown')pitchTarget=clamp(pitchTarget+.12,-1.45,1.45)}if(e.key==='+')changeZoom(1.2);if(e.key==='-')changeZoom(1/1.2);schedule()}});
$('cosmos-pull').onclick=pull;$('cosmos-sound').onclick=toggleAudio;$('cosmos-reset').onclick=()=>flyTo(selected||root,true);$('cosmos-plus').onclick=()=>changeZoom(1.25);$('cosmos-minus').onclick=()=>changeZoom(.8);$('cosmos-auto').onclick=()=>{if(mode2D||free)return;auto=!auto;$('cosmos-auto').setAttribute('aria-pressed',String(auto));schedule()};$('cosmos-node-select').onchange=e=>{cardMore.open=false;const key=e.target.value;if(!key){clearSelection();return}if(linkFrom)finishLink(key);else select(key,true)};
if($('cosmos-black-hole'))$('cosmos-black-hole').onclick=()=>toggleBlackHole(selected);$('cosmos-dim-free').onclick=()=>setView(free?false:'free');$('cosmos-move').onclick=()=>editPosition(selected);$('cosmos-color').onclick=()=>editColor(selected);$('cosmos-desc').onclick=()=>editDescription(selected);$('cosmos-dim-3d').onclick=()=>setView(false);$('cosmos-dim-2d').onclick=()=>setView(true);$('cosmos-create').onclick=togglePlacement;$('cosmos-place-cancel').onclick=cancelPlacement;$('cosmos-link').onclick=()=>beginLink(selected);$('cosmos-link-cancel').onclick=cancelLink;
$('cosmos-clear').onclick=()=>{clearSelection();flyTo(root,true)};
$('cosmos-own').onclick=async()=>{if(!state.profile?.verified)return;try{await loadPlayers();const {editConnections}=await import('./connection-editor.js?v=88');editConnections(state.profile.nickname,()=>players,()=>refreshScene(true).catch(()=>{}))}catch(e){toast(e.message,'error')}};
$('cosmos-manage').onclick=async()=>{const name=nodes.get(selected)?.name;if(!name)return;try{await loadPlayers();const {editConnections}=await import('./connection-editor.js?v=88');editConnections(name,()=>players,()=>refreshScene(true).catch(()=>{}))}catch(e){toast(e.message,'error')}};
const moveCodes=new Set(['KeyW','KeyA','KeyS','KeyD','Space','ControlLeft','ControlRight','ShiftLeft','ShiftRight']);
document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]')||contextMenu||cardMore.open||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&(e.code==='KeyE'||e.code==='KeyQ')){e.preventDefault();if(e.repeat)return;if(e.code==='KeyQ')togglePlacement();else if(linkFrom)cancelLink();else if(canAuthor()){if(selected===null)toast('Сначала выберите звезду');else beginLink(selected)}else toast('Создавать связи могут подтверждённые игроки и модераторы','error');return}if(!free&&state.staff&&e.shiftKey)wrap.classList.add('shift-ready');if(!lite&&e.key==='Tab'&&!e.shiftKey&&(free||e.target===canvas||e.target===document.body)){e.preventDefault();if(!e.repeat)setView(free?false:'free');return}if(free&&moveCodes.has(e.code)){e.preventDefault();keys.add(e.code);schedule()}});document.addEventListener('keyup',e=>{keys.delete(e.code);if(!e.shiftKey){wrap.classList.remove('shift-ready');if(moveDrag)finishMove(false)}if(free)schedule()});window.addEventListener('blur',()=>{keys.clear();flightVelocity=[0,0,0];wrap.classList.remove('shift-ready');if(moveDrag)finishMove(true)});document.addEventListener('pointerlockchange',()=>{wrap.classList.toggle('mouse-locked',document.pointerLockElement===canvas);if(document.pointerLockElement===canvas){pointers.clear();drag=null}else{keys.clear();flightVelocity=[0,0,0]}});
window.addEventListener('sandpex:db-ready',()=>{if(!snapshotReady)syncConstellation().catch(()=>{})});window.addEventListener('sandpex:connections-changed',()=>syncConstellation(true).catch(()=>{}));setInterval(()=>{if(!document.hidden&&state.db)syncConstellation(true).catch(()=>{})},35000);
window.addEventListener('pagehide',()=>stopAudio(true));document.addEventListener('visibilitychange',()=>{if(document.hidden){if(moveDrag)finishMove(true);keys.clear();flightVelocity=[0,0,0];releaseMouse();closeContext();audio?.save();if(frame)cancelAnimationFrame(frame);frame=0;if(voidTimer)clearTimeout(voidTimer);voidTimer=0}else{last=0;schedule();if(Date.now()-lastSnapshotAt>10000)syncConstellation(true).catch(()=>{})}});new ResizeObserver(schedule).observe(wrap);const nav=document.querySelector('.nav'),resizeShell=()=>{document.querySelector('.cosmos-main').style.height='calc(100dvh - '+nav.offsetHeight+'px)';schedule()};new ResizeObserver(resizeShell).observe(nav);resizeShell();installHeader();if(restoreSnapshot())wrap.classList.remove('loading-scene');else wrap.classList.add('loading-scene');setView(mode2D,false);if(lite){for(const id of ['cosmos-dim-3d','cosmos-dim-free','cosmos-effects']){$(id).disabled=true;$(id).title='Отключено в режиме слабого ПК'}}window.addEventListener('sandpex:performance',()=>{if(lite!==(document.documentElement.dataset.performance==='low'))location.reload()});subscribe(()=>{select(selected);updateMusicUI();if(state.ready&&state.db){if(!snapshotReady)syncConstellation().catch(()=>{wrap.classList.remove('loading-scene');cacheReady=true;schedule();$('cosmos-limit').textContent='Не удалось синхронизировать. Повторяем…'})}});select(null);schedule();init();
