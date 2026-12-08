import {createModes,discoveryField,installAliases} from './map-modes.js?v=115';
import {$,el,btn,field,dialog,notice,empty,toast,working,state,init,subscribe,installHeader,openNickRequest,query,rpc,profileLabel,dateText,refreshNotifications} from './common.js?v=78';
import {fractureResult,primeSearchAudio} from './search-feedback.js?v=69';
const view=$('map-view'),canvas=$('world'),search=$('map-search-input'),matches=$('matches'),selection=$('selection');
const initialUrl=new URL(location.href),initialNick=initialUrl.searchParams.get('nick');let pendingInitialNick=initialNick;if(initialNick){initialUrl.searchParams.delete('nick');history.replaceState(null,'',initialUrl.href)}
const editor=$('editor'),pointers=new Map(),ctx=canvas.getContext('2d',{alpha:false});
import {fontOptions,preference} from './preferences.js?v=69';
const FONT_SIZE=26, FONT_FAMILY=fontOptions[preference('mapfont')]||fontOptions.minecraft, FONT=FONT_SIZE+'px '+FONT_FAMILY, widths=new Map(),baseWidths=new Map();
const changedPlayers=new Set();let heartStart=0,heartGesture=null,heartBounds=null;
const legend=p=>p.isLegend||String(p.color).toUpperCase()==='#FF0059';
const meter=document.createElement('canvas').getContext('2d');meter.font=FONT;
let players=[],basePlayers=[],statsReady=false,statsFresh=false,remoteLoad=null,remoteQueued=false,selected=new Set(),focus=null,editing=false,zoom=1,pan={x:0,y:0},gesture=null,dirty=false,baseLoaded=false,frame=0,ordered=[],remoteHidden=new Set(),rainbowUntil=0,clicks=new Map(),cameraMotion=null,panMomentum={x:0,y:0},lastFrame=0;
const colorOf=p=>/^#[0-9a-f]{3,8}$/i.test(p.color||'')||['red','blue','gray','black','white','pink','green','purple','orange'].includes(p.color)?p.color:'#000000';
const guide=p=>p.name==='SANDPEX'&&p.color==='gray';
const modes=createModes({getPlayers:()=>players.filter(p=>!remoteHidden.has(p.name.toLowerCase())),redraw:schedule,fit:fitAll,editing:()=>editing,width});
const visible=p=>!guide(p)&&(!p.hidden&&!remoteHidden.has(p.name.toLowerCase())||editing)&&(editing||modes.filter(p));
const count=()=>players.filter(p=>!guide(p)&&!p.hidden&&!remoteHidden.has(p.name.toLowerCase())).length;
function width(p){if(!widths.has(p.name)){meter.font=FONT;widths.set(p.name,meter.measureText(p.name).width)}return widths.get(p.name)}
function calcHeart(){const l=players.filter(p=>legend(p)&&!p.hidden&&!remoteHidden.has(p.name.toLowerCase()));if(!l.length){heartBounds=null;return}const x1=Math.min(...l.map(p=>p.x)),x2=Math.max(...l.map(p=>p.x+width(p))),y1=Math.min(...l.map(p=>p.y)),y2=Math.max(...l.map(p=>p.y+FONT_SIZE));heartBounds={cx:(x1+x2)/2,cy:(y1+y2)/2,rx:(x2-x1)/2,ry:(y2-y1)/2}}
function heartPoint(q){const a=local(q),h=heartBounds;if(!h)return null;const x=(a.x-h.cx)/h.rx,y=(a.y-h.cy)/h.ry;return {angle:Math.atan2(y,x),r:Math.hypot(x,y),x,y}}
const discovered=new Set();
function recordSecret(code){const key=state.profile?.id+':'+code;if(!state.profile||!state.terms||discovered.has(key))return Promise.resolve();discovered.add(key);return rpc('record_easter_egg',{p_code:code}).then(()=>refreshNotifications(false)).catch(()=>discovered.delete(key))}
async function secretPage(code,url){await Promise.race([recordSecret(code),new Promise(resolve=>setTimeout(resolve,700))]);location.href=url}
function triggerHeart(){heartStart=reduceMotion?0:performance.now();schedule();if(state.profile&&state.terms)rpc('record_archive_discovery').then(()=>refreshNotifications(false)).catch(()=>{})}
view.addEventListener('mousedown',e=>{if(e.button!==1)return;e.preventDefault();calcHeart();const p=heartPoint(point(e));if(!p||p.r<.15||p.r>3)return;heartGesture={start:p,last:p,turn:0,travel:0,n:0,invalid:0,quadrants:new Set(),triggered:false};view.style.cursor='crosshair'});
window.addEventListener('mousemove',e=>{const g=heartGesture;if(!g||g.triggered)return;if(!(e.buttons&4)){heartGesture=null;view.style.cursor='';return}const p=heartPoint(point(e));if(!p)return;g.n++;if(p.r<.14||p.r>3.1){g.invalid++;return}let d=p.angle-g.last.angle;while(d>Math.PI)d-=2*Math.PI;while(d< -Math.PI)d+=2*Math.PI;if(Math.abs(d)<2.4){g.turn+=d;g.travel+=Math.abs(d)}g.last=p;g.quadrants.add(Math.floor((p.angle+Math.PI)/(Math.PI/2))%4);const near=Math.hypot(p.x-g.start.x,p.y-g.start.y)<1.15;if(g.n>=5&&g.quadrants.size>=3&&g.invalid<g.n*.55&&Math.abs(g.turn)>=4.75&&g.travel<Math.abs(g.turn)*1.8&&near){g.triggered=true;triggerHeart()}});
window.addEventListener('mouseup',e=>{if(e.button!==1)return;const g=heartGesture;heartGesture=null;view.style.cursor='';if(g&&!g.triggered&&g.quadrants.size>=3&&Math.abs(g.turn)>=4.2&&g.invalid<g.n*.6&&Math.hypot(g.last.x-g.start.x,g.last.y-g.start.y)<1.5)triggerHeart()});
window.addEventListener('blur',()=>{heartGesture=null;view.style.cursor=''});view.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault()});
function heartPhase(){if(!heartStart)return {scale:1,t:0};const t=(performance.now()-heartStart)/1000;return {scale:t<4.2?1+.085*Math.pow(Math.sin(Math.PI*t/1.4),2):1,t}}
function heartColor(p,t){const hue=345+21*Math.sin(t*.36+p.x*.0012+p.y*.001);return 'hsl('+hue+' 92% '+(56+12*Math.sin(t*.3+p.y*.002))+'%)'}
function mapColor(p){if(p.name==='jeb_'&&Date.now()<rainbowUntil)return 'hsl('+Math.floor(Date.now()/16)%360+' 90% 50%)';const c=colorOf(p);return document.documentElement.dataset.theme==='dark'&&['black','#000000','#000'].includes(c.toLowerCase())?'#e4edf9':c}
const userTag=p=>p.color==='red'||p.color==='blue'||p.color==='#850000';
const safeData=p=>p&&Number.isFinite(Number(p.id))&&typeof p.name==='string'&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.name.length<=100;
const lite=document.documentElement.dataset.performance==='low';
const reduceMotion=lite||matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t;
const smoother=t=>t*t*t*(t*(t*6-15)+10);
function stopCamera(){cameraMotion=null;panMomentum={x:0,y:0};lastFrame=0}
function zoomLabel(){const n=$('zoom-value'),t=' · '+Math.round(zoom*100)+'%';if(n.textContent!==t)n.textContent=t}
function moveCamera(nextZoom,nextPan,{instant=false,duration=950,kind='flight'}={}){if(!Number.isFinite(nextZoom)||nextZoom<=0||!Number.isFinite(nextPan.x)||!Number.isFinite(nextPan.y))return;panMomentum={x:0,y:0};if(instant||editing||reduceMotion){cameraMotion=null;zoom=nextZoom;pan={...nextPan};transform();return}const w=view.clientWidth/2,h=view.clientHeight/2;cameraMotion={kind,start:performance.now(),duration,fromZoom:zoom,toZoom:nextZoom,fromPan:{...pan},toPan:{...nextPan},fromCenter:{x:(w-pan.x)/zoom,y:(h-pan.y)/zoom},toCenter:{x:(w-nextPan.x)/nextZoom,y:(h-nextPan.y)/nextZoom}};schedule()}
function cameraFrame(t){let moving=false;const dt=lastFrame&&t-lastFrame<100?Math.min(32,t-lastFrame):16;lastFrame=t;
 if(cameraMotion){const c=cameraMotion,p=clamp((t-c.start)/c.duration,0,1),e=c.kind==='wheel'?1-Math.pow(1-p,3):smoother(p),z=Math.exp(lerp(Math.log(c.fromZoom),Math.log(c.toZoom),e));if(c.kind==='wheel'){const ratio=Math.abs(c.toZoom-c.fromZoom)>1e-8?(z-c.fromZoom)/(c.toZoom-c.fromZoom):e;pan={x:lerp(c.fromPan.x,c.toPan.x,ratio),y:lerp(c.fromPan.y,c.toPan.y,ratio)}}else{const cx=lerp(c.fromCenter.x,c.toCenter.x,e),cy=lerp(c.fromCenter.y,c.toCenter.y,e);pan={x:view.clientWidth/2-cx*z,y:view.clientHeight/2-cy*z}}zoom=z;if(p>=1){zoom=c.toZoom;pan={...c.toPan};cameraMotion=null}else moving=true;zoomLabel()}
 if(!gesture&&!cameraMotion&&(Math.abs(panMomentum.x)+Math.abs(panMomentum.y))>.025){pan.x+=panMomentum.x*dt;pan.y+=panMomentum.y*dt;const decay=Math.exp(-dt/130);panMomentum.x*=decay;panMomentum.y*=decay;moving=true}else if(!gesture&&!cameraMotion)panMomentum={x:0,y:0};return moving}
function schedule(){if(!frame&&!document.hidden)frame=requestAnimationFrame(draw)}
function draw(t){
 frame=0;const animating=cameraFrame(t);const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;
 const dpr=lite?Math.min(window.devicePixelRatio||1,1):window.devicePixelRatio||1,W=Math.round(w*dpr),H=Math.round(h*dpr);
 if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
 ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle=document.documentElement.dataset.theme==='dark'?'#131a24':'#fff';ctx.fillRect(0,0,W,H);
 const z=zoom*dpr, size=FONT_SIZE*z;
 modes.draw(ctx,{zoom,pan,dpr,W,H});
 ctx.font=size+'px '+FONT_FAMILY;ctx.textBaseline='top';ctx.textAlign='left';
 const q=search.value.trim().toLowerCase(),phase=heartPhase();if(heartStart&&phase.t>=4.2)heartStart=0;let drawnScale=1;
 for(const p of ordered){
  if(!visible(p))continue;
  const active=heartStart&&legend(p)&&heartBounds,k=active?phase.scale:1,px=active?heartBounds.cx+(p.x-heartBounds.cx)*k:p.x,py=active?heartBounds.cy+(p.y-heartBounds.cy)*k:p.y;const x=Math.round((px*zoom+pan.x)*dpr),y=Math.round((py*zoom+pan.y)*dpr),pw=Math.max(1,Math.round(width(p)*z*k));
  if(x+pw<0||x>W||y+size<0||y>H)continue;
  const hit=p.id===focus,sel=selected.has(p.id);
  ctx.globalAlpha=p.hidden ? .24 : !active&&q&&!p.name.toLowerCase().includes(q) ? .14 : 1;
  if(hit||sel){ctx.globalAlpha=1;ctx.fillStyle=hit?'#ffe5ee':'#e4f2ff';ctx.fillRect(x-3*dpr,y-3*dpr,pw+6*dpr,size+6*dpr);ctx.strokeStyle=hit?'#ff0059':'#2288ee';ctx.lineWidth=Math.max(1,Math.round(dpr));ctx.strokeRect(x-3*dpr+.5,y-3*dpr+.5,pw+6*dpr,size+6*dpr)}
  ctx.fillStyle=active?heartColor(p,phase.t):mapColor(p);
  if(k!==drawnScale){ctx.font=(size*k)+'px '+FONT_FAMILY;drawnScale=k}ctx.fillText(p.name,x,y);
 }
 ctx.globalAlpha=1;if(animating||Date.now()<rainbowUntil||(heartStart&&!reduceMotion))schedule()
}
function transform(){zoomLabel();schedule()}
function statsUnavailable(){
 statsFresh=false;
 const status=$('map-stats-status');status.textContent=statsReady?'Нет связи · последние полученные данные':'Статистика недоступна';status.hidden=false;
}
function counts(){
 if(!statsReady)return;
 const list=players.filter(p=>!guide(p)&&!p.hidden&&!remoteHidden.has(p.name.toLowerCase()));
 const totals={'nick-total':list.length.toLocaleString('ru-RU'),'legend-total':list.filter(p=>String(p.color).toUpperCase()==='#FF0059').length+' легенд','admin-total':list.filter(userTag).length+' админов'};
 for(const [id,value] of Object.entries(totals)){const node=$(id);if(node.textContent!==value)node.textContent=value}
 $('map-stats').hidden=false;
 if(statsFresh)$('map-stats-status').hidden=true
}
function applyHighlights(){schedule()}
function render(){ordered=[...players].sort((a,b)=>(a.layer??1)-(b.layer??1));view.classList.toggle('editing',editing);calcHeart();counts();modes.refresh();schedule()}
function hitPlayer(q){const a=local(q);for(let i=ordered.length-1;i>=0;i--){const p=ordered[i];if(visible(p)&&a.x>=p.x&&a.x<=p.x+width(p)&&a.y>=p.y&&a.y<=p.y+FONT_SIZE)return p}return null}
function adjustShell(){const nav=document.querySelector('.nav');document.querySelector('.map-shell').style.top=nav.offsetHeight+'px';schedule()}
function centerD(instant=false){
 const r=view.getBoundingClientRect();
 // The founder is the center of the initial view, surrounded by the historical staff.
 const founder=players.find(p=>p.name.toLowerCase()==='mrsnowpaw'&&userTag(p)&&visible(p));
 const staff=players.filter(p=>userTag(p)&&visible(p));
 const cx=founder?founder.x+width(founder)/2:0,cy=founder?founder.y+FONT_SIZE/2:0;
 const rx=staff.length?Math.max(...staff.map(p=>Math.max(Math.abs(p.x-cx),Math.abs(p.x+width(p)-cx)))):220;
 const ry=staff.length?Math.max(...staff.map(p=>Math.max(Math.abs(p.y-cy),Math.abs(p.y+FONT_SIZE-cy)))):100;
 const z=Math.min(1,Math.max(.08,Math.min((r.width-80)/Math.max(500,2*rx),(r.height-100)/Math.max(280,2*ry))));
 moveCamera(z,{x:r.width/2-cx*z,y:r.height/2-cy*z},{instant:instant===true,duration:950})
}
function fitAll(){
 const list=players.filter(p=>!p.hidden&&!guide(p)&&!remoteHidden.has(p.name.toLowerCase()));if(!list.length)return;
 const left=Math.min(...list.map(p=>p.x)),right=Math.max(...list.map(p=>p.x+width(p))),top=Math.min(...list.map(p=>p.y)),bottom=Math.max(...list.map(p=>p.y+FONT_SIZE));
 const r=view.getBoundingClientRect(),z=Math.max(.006,Math.min((r.width-65)/(right-left),(r.height-90)/(bottom-top),1));
 moveCamera(z,{x:r.width/2-(left+right)/2*z,y:r.height/2-(top+bottom)/2*z},{duration:1100})
}
function zoomAt(mult,x,y,instant=false){const minZoom=.006,base=!instant&&cameraMotion?.kind==='wheel'?cameraMotion.toZoom:zoom,basePan=!instant&&cameraMotion?.kind==='wheel'?cameraMotion.toPan:pan,z=clamp(base*mult,minZoom,8);moveCamera(z,{x:x-(x-basePan.x)*z/base,y:y-(y-basePan.y)*z/base},{instant,duration:250,kind:'wheel'})}
function look(p){
 if(modes.mode==='links'){focus=p.id;search.value='';matches.hidden=true;modes.select(p);schedule();return}
 focus=p.id;const z=Math.min(3,Math.max(1.1,220/Math.max(80,width(p)))),r=view.getBoundingClientRect();
 moveCamera(z,{x:r.width/2-(p.x+width(p)/2)*z,y:r.height/2-(p.y+FONT_SIZE/2)*z},{duration:1250});applyHighlights();matches.hidden=true;
}
let cancelSearchFeedback=null;
function findResults(){
 if(search.readOnly)return;
 pendingInitialNick=null;
 if(cancelSearchFeedback){cancelSearchFeedback();cancelSearchFeedback=null}
 const q=search.value.trim().toLowerCase();focus=null;applyHighlights();matches.replaceChildren();matches.hidden=!q;
 if(!q)return;
 if(q==='naomi'){recordSecret('egg_naomi');if(lite){matches.append(el('div',{class:'muted smalltext'},'Игрок не найден'));return}primeSearchAudio();cancelSearchFeedback=fractureResult(matches);return}
 const found=players.filter(p=>visible(p)&&!guide(p)&&p.name.toLowerCase().includes(q)).slice(0,20);
 if(!found.length){matches.append(el('div',{class:'muted smalltext'},'Ничего не найдено'));return}
 for(const p of found){const b=btn(p.name,()=>{search.value=p.name;look(p)},'ghost',true);b.style.justifyContent='flex-start';matches.append(b)}
 const exact=found.find(p=>p.name.toLowerCase()===q);if(exact)look(exact)
}
search.addEventListener('pointerup',()=>{if(!lite)primeSearchAudio()},{passive:true});
search.addEventListener('input',findResults);search.addEventListener('keydown',e=>{if(search.readOnly){e.preventDefault();return}if(!lite)primeSearchAudio();if(e.key==='Enter'){if(search.value.trim().toLowerCase()==='naomi'){e.preventDefault();return}const p=players.find(p=>visible(p)&&p.name.toLowerCase().includes(search.value.trim().toLowerCase()));if(p)look(p)}if(e.key==='Escape'){search.value='';findResults()}});
function point(e){const r=view.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
const local=q=>({x:(q.x-pan.x)/zoom,y:(q.y-pan.y)/zoom});
view.addEventListener('pointerdown',e=>{
 if(e.button!==0&&e.pointerType==='mouse')return;
 stopCamera();const q=point(e);pointers.set(e.pointerId,q);view.setPointerCapture(e.pointerId);
 if(pointers.size===2){
  const [a,b]=[...pointers.values()];gesture={kind:'pinch',distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),mid:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};return
 }
 const p=hitPlayer(q);
 if(editing&&state.admin&&e.shiftKey){if(!e.ctrlKey)selected.clear();gesture={kind:'select',start:q};selection.hidden=false;return}
 if(editing&&state.admin&&p&&!p.pinned){
  if(!selected.has(p.id)){if(!e.ctrlKey)selected.clear();selected.add(p.id)}applyHighlights();
  const group=players.filter(a=>selected.has(a.id)&&!a.pinned);
  gesture={kind:'move',start:q,origin:local(q),p,group:group.map(p=>({p,x:p.x,y:p.y})),moved:false};return
 }
 gesture={kind:'pan',start:q,pan:{...pan},p,moved:false,last:q,at:performance.now(),vx:0,vy:0};view.style.cursor='grabbing';view.classList.add('dragging')
});
view.addEventListener('pointermove',e=>{
 if(!pointers.has(e.pointerId)||!gesture){view.style.cursor=hitPlayer(point(e))?(editing?'move':'pointer'):'grab';return;}
 const q=point(e);pointers.set(e.pointerId,q);
 if(pointers.size===2){
  const [a,b]=[...pointers.values()];const d=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  if(gesture.kind!=='pinch'){gesture={kind:'pinch',distance:d,mid};return}
  pan.x+=mid.x-gesture.mid.x;pan.y+=mid.y-gesture.mid.y;zoomAt(d/gesture.distance,mid.x,mid.y,true);gesture.distance=d;gesture.mid=mid;return
 }
 if(gesture.kind==='select'){
  const a=gesture.start,l=Math.min(a.x,q.x),t=Math.min(a.y,q.y),w=Math.abs(a.x-q.x),h=Math.abs(a.y-q.y);
  Object.assign(selection.style,{left:l+'px',top:t+'px',width:w+'px',height:h+'px'});
  for(const p of players){if(!visible(p))continue;const x=p.x*zoom+pan.x,y=p.y*zoom+pan.y;const hit=x<l+w&&x+width(p)*zoom>l&&y<t+h&&y+FONT_SIZE*zoom>t;if(hit)selected.add(p.id);else if(!e.ctrlKey)selected.delete(p.id)}applyHighlights();return
 }
 if(gesture.kind==='pan'){
  const d={x:q.x-gesture.start.x,y:q.y-gesture.start.y};if(Math.hypot(d.x,d.y)>4)gesture.moved=true;
  if(gesture.moved){const t=performance.now(),dt=Math.max(8,t-gesture.at);gesture.vx=lerp(gesture.vx,clamp((q.x-gesture.last.x)/dt,-2.8,2.8),.6);gesture.vy=lerp(gesture.vy,clamp((q.y-gesture.last.y)/dt,-2.8,2.8),.6);gesture.last=q;gesture.at=t;pan={x:gesture.pan.x+d.x,y:gesture.pan.y+d.y};transform()}return
 }
 if(gesture.kind==='move'&&editing&&state.admin){
  const a=local(q),origin=gesture.origin;let dx=a.x-origin.x,dy=a.y-origin.y;
  if(Math.hypot(q.x-gesture.start.x,q.y-gesture.start.y)>4)gesture.moved=true;
  if(!gesture.moved)return;
  // Snap dragged group to pinned anchor lines unless Ctrl is held.
  if(!e.ctrlKey&&gesture.group.length===1){const original=gesture.group[0];for(const other of players){if(!other.pinned||other.id===original.p.id||other.hidden)continue;if(Math.abs((original.x+dx-other.x)*zoom)<8)dx=other.x-original.x;if(Math.abs((original.y+dy-other.y)*zoom)<8)dy=other.y-original.y}}
  for(const a of gesture.group){a.p.x=a.x+dx;a.p.y=a.y+dy;changedPlayers.add(a.p.id);schedule()}dirty=true
 }
});
function endPointer(e){
 if(!pointers.has(e.pointerId))return;pointers.delete(e.pointerId);
 if(pointers.size){gesture=null;return}
 if(gesture&&!gesture.moved&&['pan','move'].includes(gesture.kind)&&gesture.p&&e.type!=='pointercancel'){if(editing&&state.admin)showPlayer(gesture.p);else specialClick(gesture.p)}
 if(gesture?.kind==='pan'&&gesture.moved&&!editing&&!reduceMotion&&e.type!=='pointercancel'&&performance.now()-gesture.at<90){panMomentum={x:gesture.vx,y:gesture.vy};schedule()}gesture=null;selection.hidden=true;view.style.cursor='';view.classList.remove('dragging')
}
view.addEventListener('pointerup',endPointer);view.addEventListener('pointercancel',endPointer);
view.addEventListener('wheel',e=>{e.preventDefault();const p=point(e);zoomAt(Math.exp(-Math.max(-200,Math.min(200,e.deltaY))*.0018),p.x,p.y)},{passive:false});
function specialClick(p){
 if(modes.mode==='links'){modes.select(p);return}
 const now=Date.now(),key=p.name.toLowerCase(),prev=clicks.get(key),n=prev&&now-prev.at<3000?prev.n+1:1;
 clicks.set(key,{at:now,n});
 if(p.name==='jeb_'&&n===3){recordSecret('egg_rainbow');if(!reduceMotion){rainbowUntil=now+10000;schedule()}clicks.delete(key)}
 if(key==='horvard'&&n===10){clicks.delete(key);secretPage('egg_horvard','file1.html?v=114')}
 if(key==='mokinas48888'&&n===10){clicks.delete(key);location.href='chess.html?training=1'}
 if(key==='topcaper'&&n===10){clicks.delete(key);secretPage('egg_topcaper','file2.html')}
 if(p.name==='AC/DC'){recordSecret('egg_acdc');window.open('https://www.youtube.com/@acdc','_blank','noopener,noreferrer')}
}
view.addEventListener('contextmenu',e=>{const p=hitPlayer(point(e));if(p){e.preventDefault();showPlayer(p)}});
view.addEventListener('dblclick',e=>{if(editing&&state.admin&&!hitPlayer(point(e)))addLocal(local(point(e)))});
for(const [id,m] of [['zoom-in',1.25],['zoom-out',.8]])$(id).onclick=()=>zoomAt(m,view.clientWidth/2,view.clientHeight/2);
$('center-map').onclick=centerD;$('fit-map').onclick=fitAll;
function updateEditor(){
 editor.hidden=!state.admin;
 if(!state.admin&&editing){editing=false;selected.clear();render()}
}
$('edit-mode').onclick=async()=>{try{stopCamera();if(!state.admin||!(await rpc('is_admin')))return;if(!editing)modes.set('normal');editing=!editing;$('edit-mode').textContent=editing?'Готово':'Редактировать';selected.clear();render();if(editing)toast('Перетаскивайте ники; Shift: выделение рамкой, Ctrl: без привязки')}catch(e){toast(e.message,'error')}};
$('new-player').onclick=()=>{if(state.admin)addLocal(local({x:view.clientWidth/2,y:view.clientHeight/2}))};
function addLocal(pos){
 if(!state.admin)return;const {body,close}=dialog('Новый ник');
 const n=field('Ник','input',{required:true,maxlength:32}),s=el('button',{class:'btn primary',type:'submit'},'Добавить для всех');
 const f=el('form',{class:'form-grid'},n.row,s);
 f.onsubmit=e=>{e.preventDefault();working(s,async()=>{const name=n.input.value.trim();if(!name||players.some(p=>p.name.toLowerCase()===name.toLowerCase()))throw Error('Такой ник уже есть или поле пустое');await rpc('admin_add_map',{p_name:name,p_x:pos.x,p_y:pos.y});close();await loadAdditions(true);toast('Ник добавлен на общую карту')})};body.append(f)
}
async function showPlayer(p){
 const {body,close,dialog:d}=dialog(p.name);
 installAliases(p,d.querySelector('h2'),body,key=>players.find(x=>x.name.toLowerCase()===key)?.name);
 body.append(el('div',{class:'row'},el('span',{class:'tag '+(String(p.color).toUpperCase()==='#FF0059'?'rose':'')},String(p.color).toUpperCase()==='#FF0059'?'Легенда проекта':userTag(p)?'Администрация':'Игрок SandPex'),p.pinned?el('span',{class:'tag'},'Закреплён'):null),el('p',{class:'item-text'},p.description||'Игрок SandPex.'));
 if(['horvard','mokinas48888'].includes(p.name.toLowerCase())&&p.description==='Спасибо за такой замечательный сайт ♥\n     - Пожалуйста :)'){const t=body.querySelector('.item-text');t.replaceChildren(el('span',{class:'owner-thanks'},'Спасибо за такой замечательный сайт ♥'),el('span',{class:'item-text'},'\n     - Пожалуйста :)'))}
 body.append(discoveryField(p));
 const date=p.created_at||((p.id>1e12&&p.id<Date.now())?new Date(p.id).toISOString():null);body.append(el('div',{class:'muted smalltext'},date?'Добавлен: '+dateText(date)+(p.created_at?'':' (по архивному ID)'):'Дата добавления неизвестна'));
 if(state.db){
   try{const {data}=await query(state.db.from('profiles').select('id,nickname,verified,role,avatar_path,last_seen_at,legend,appearance').eq('verified',true).ilike('nickname',p.name.replace(/[\%_]/g,'\\$&')).limit(3));const profile=data.find(q=>q.nickname.toLowerCase()===p.name.toLowerCase());if(profile)body.append(profileLabel(profile))}catch{}
 }
 if(state.staff){
  const tools=el('details',{class:'panel stack map-nick-tools'},el('summary',{class:'btn secondary'},'Редактировать ник'));
  if(state.admin){
   const desc=field('Описание','textarea',{maxlength:10000});desc.input.value=p.description||'';
   const col=field('Цвет','input',{value:p.color||'#000000',required:true,placeholder:'#FF0059 или #000000'});
   const presets=el('select',{class:'search','aria-label':'Быстрый выбор цвета'},el('option',{value:''},'Быстрый выбор оформления'),el('option',{value:'#000000'},'Обычный игрок'),el('option',{value:'#FF0059'},'Легенда'),el('option',{value:'red'},'Красный'),el('option',{value:'blue'},'Синий'));
   presets.onchange=()=>{if(presets.value)col.input.value=presets.value};
   const x=field('X','input',{type:'number',step:'any',min:-50000,max:50000,value:p.x,required:true}),y=field('Y','input',{type:'number',step:'any',min:-50000,max:50000,value:p.y,required:true}),layer=field('Слой','input',{type:'number',min:-10,max:90,step:1,value:p.layer??1,required:true});
   const pin=el('input',{type:'checkbox',checked:p.pinned}),save=el('button',{class:'btn primary',type:'submit'},'Сохранить для всех');
   const f=el('form',{class:'form-grid'},desc.row,presets,col.row,el('div',{class:'row'},x.row,y.row),layer.row,el('label',{class:'row'},pin,'Закрепить'),save);
   f.addEventListener('submit',e=>{e.preventDefault();working(save,async()=>{if(!state.admin)return;const color=col.input.value.trim(),next={...p,description:desc.input.value,color,x:Number(x.input.value),y:Number(y.input.value),layer:Number(layer.input.value),pinned:pin.checked,isLegend:color.toUpperCase()==='#FF0059'};await rpc('save_map',{p_changes:[mapChange(next)]});Object.assign(p,next);changedPlayers.delete(p.id);dirty=changedPlayers.size>0;close();render();toast('Изменения опубликованы')})});
   tools.append(f);
  }
  const hidden=remoteHidden.has(p.name.toLowerCase()),reason=field('Причина действия','textarea',{maxlength:1000,placeholder:'Не менее 3 символов'});
  const visibility=btn(hidden?'Восстановить ник':'Скрыть ник',()=>working(visibility,async()=>{if(!state.staff)return;const why=reason.input.value.trim();if(why.length<3)throw Error('Укажите причину');if(!hidden&&!window.confirm('Скрыть '+p.name+' с общей карты?'))return;await rpc('moderate_map',{p_name:p.name,p_hide:!hidden,p_reason:why});close();await loadAdditions(true);toast(hidden?'Ник восстановлен':'Ник скрыт')}),hidden?'secondary':'danger');
  const visibilityPanel=el('details',{class:'stack'},el('summary',{class:'smalltext muted'},hidden?'Восстановление с карты':'Видимость на карте'),reason.row,visibility);
  tools.append(visibilityPanel,el('a',{class:'textlink smalltext',href:'moderation.html?section=map&nick='+encodeURIComponent(p.name)},'Все инструменты модерации ↗'));
  body.append(tools);
 }
}
function mapChange(p){return {id:p.id,name:p.name,x:p.x,y:p.y,color:p.color||'#000000',description:p.description||'',pinned:!!p.pinned,layer:p.layer??1}}
$('download-map').onclick=()=>working($('download-map'),async()=>{if(!state.admin)return;const list=players.filter(p=>changedPlayers.has(p.id)).map(mapChange);if(!list.length){toast('Нет несохранённых перемещений');return}await rpc('save_map',{p_changes:list});changedPlayers.clear();dirty=false;toast('Карта сохранена для всех')});
$('add-nick').onclick=()=>openNickRequest(count);
// Fetch every page; the API may cap responses below the requested row count.
async function mapRows(table,columns,key){
 const all=[],pageSize=500;
 for(let offset=0;;offset+=pageSize){
  const {data}=await query(state.db.from(table).select(columns).order(key).range(offset,offset+pageSize-1));
  if(!Array.isArray(data))throw Error('Не удалось получить данные карты');
  all.push(...data);if(data.length<pageSize)return all;
 }
}
function mergeMapSnapshot(hidden,additions,overrides){
 const next=basePlayers.map(p=>({...p})),names=new Set(next.map(p=>p.name.toLowerCase())),ids=new Set(next.map(p=>p.id));
 for(const row of additions){const p={...row,id:Number(row.id),scale:1};if(safeData(p)&&!names.has(p.name.toLowerCase())&&!ids.has(p.id)){next.push(p);names.add(p.name.toLowerCase());ids.add(p.id)}}
 const byId=new Map(overrides.map(o=>[Number(o.player_id),o])),current=new Map(players.map(p=>[p.id,p]));
 const moving=new Set(gesture?.kind==='move'?gesture.group.map(x=>x.p.id):[]);
 for(const p of next){const o=byId.get(p.id);if(o)for(const f of ['x','y','color','description','pinned','layer'])if(o[f]!=null&&!(p.name.toLowerCase()==='magicogonb'&&['x','y','color','layer'].includes(f)))p[f]=o[f];p.isLegend=String(p.color).toUpperCase()==='#FF0059'}
 players=next.map(p=>{const old=current.get(p.id);if(!old)return p;if(changedPlayers.has(p.id)||moving.has(p.id))return old;Object.assign(old,p);return old});
 remoteHidden=new Set(hidden.map(p=>String(p.name).toLowerCase()));
 for(const id of selected)if(!ids.has(id))selected.delete(id);
 if(focus!==null&&!ids.has(focus))focus=null;
}
function resolveInitialNick(final=false){
 if(!pendingInitialNick)return;
 const nick=pendingInitialNick.toLowerCase(),p=players.find(p=>visible(p)&&p.name.toLowerCase()===nick);
 if(p){pendingInitialNick=null;search.value=p.name;look(p)}else if(final)pendingInitialNick=null
}
let lastMapLoadAt=0;
async function loadAdditions(force=false){
 if(!baseLoaded)return;
 if(!state.db){if(state.ready)statsUnavailable();return}
 if(remoteLoad){if(force===true)remoteQueued=true;return remoteLoad}
 if(force!==true&&Date.now()-lastMapLoadAt<12000)return;
 remoteLoad=(async()=>{
  try{
   const [hidden,additions,overrides]=await Promise.all([
    mapRows('map_hidden','name','name'),
    mapRows('map_additions','id,name,x,y,color,description,pinned,scale,layer,hidden,created_at','id'),
    mapRows('map_overrides','*','player_id')
   ]);
   mergeMapSnapshot(hidden,additions,overrides);
   lastMapLoadAt=Date.now();statsReady=statsFresh=true;render();resolveInitialNick(true);
  }catch(e){statsUnavailable();console.warn('Дополнительные ники недоступны',e.message)}
 })();
 try{await remoteLoad}finally{remoteLoad=null;if(remoteQueued){remoteQueued=false;queueMicrotask(()=>loadAdditions(true))}}
}
function refreshMapWhenVisible(){if(!document.hidden&&!editing&&!gesture&&!remoteLoad)loadAdditions()}
window.addEventListener('sandpex:moderated',()=>loadAdditions(true));
window.addEventListener('sandpex:db-ready',()=>loadAdditions());
window.addEventListener('online',refreshMapWhenVisible);window.addEventListener('focus',refreshMapWhenVisible);
document.addEventListener('visibilitychange',refreshMapWhenVisible);setInterval(refreshMapWhenVisible,30000);
window.addEventListener('pagehide',()=>{cancelSearchFeedback?.();cancelSearchFeedback=null});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
$('export-png').onclick=()=>working($('export-png'),async()=>{
 await fontReady;const list=players.filter(p=>!p.hidden&&!guide(p)&&!remoteHidden.has(p.name.toLowerCase()));if(!list.length)return;
 const l=Math.min(...list.map(p=>p.x))-40,t=Math.min(...list.map(p=>p.y))-40,r=Math.max(...list.map(p=>p.x+width(p)))+40,b=Math.max(...list.map(p=>p.y+FONT_SIZE))+40;
 const scale=Math.min(1,12000/(r-l),12000/(b-t),Math.sqrt(40e6/((r-l)*(b-t))));const out=document.createElement('canvas');out.width=Math.ceil((r-l)*scale);out.height=Math.ceil((b-t)*scale);const c=out.getContext('2d',{alpha:false});c.fillStyle=document.documentElement.dataset.theme==='dark'?'#131a24':'#fff';c.fillRect(0,0,out.width,out.height);c.font=FONT_SIZE*scale+'px '+FONT_FAMILY;c.textBaseline='top';for(const p of list){c.fillStyle=mapColor(p);c.fillText(p.name,(p.x-l)*scale,(p.y-t)*scale)}const file=await new Promise(ok=>out.toBlob(ok,'image/png'));if(!file)throw Error('Не удалось создать PNG');const u=URL.createObjectURL(file),a=el('a',{href:u,download:'SandPex-map.png'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000);toast('Карта сохранена');
});
window.addEventListener('sandpex:theme',schedule);document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()});
let chessAccessGeneration=0,chessAccessUser=null;
const accessHint='sandpex-chess-access-v175';
try{if(sessionStorage.getItem(accessHint))$('chess-link').hidden=false}catch{}
delete document.documentElement.dataset.chessAccessHint;
let chessReadAt=0,chessReadUser=null;
async function refreshChessAccess(){
 const link=$('chess-link'),id=state.profile?.id;
 if(!link)return;
 if(!state.ready||state.error&&!state.profile)return;
 if(id&&!state.profile?.restricted&&chessReadUser===id&&Date.now()-chessReadAt<10000)return;
 chessReadUser=id;chessReadAt=Date.now();const generation=++chessAccessGeneration;
 if(id!==chessAccessUser){chessAccessUser=id;try{link.hidden=sessionStorage.getItem(accessHint)!==id}catch{link.hidden=true}}
 if(!id||!state.db||state.profile?.restricted){link.hidden=true;try{sessionStorage.removeItem(accessHint)}catch{}return}
 try{
  const {data}=await query(state.db.from('chess_progress').select('cleared').eq('user_id',id).maybeSingle());
  if(generation===chessAccessGeneration&&id===state.profile?.id){link.hidden=data?.cleared!==3;try{if(link.hidden)sessionStorage.removeItem(accessHint);else sessionStorage.setItem(accessHint,id)}catch{}}
 }catch{if(generation===chessAccessGeneration)chessReadAt=0}
}
installHeader();subscribe(()=>{updateEditor();loadAdditions();refreshChessAccess()});
window.addEventListener('focus',refreshChessAccess);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshChessAccess()});
const hud=$('hud-content'),hudToggle=$('hud-toggle'),phoneHud=matchMedia('(max-width:850px)');
function hudKey(){return phoneHud.matches?'sandpex-hud-phone':'sandpex-hud'}
function setHud(open){hud.hidden=!open&&!phoneHud.matches;hud.classList.toggle('phone-stats-collapsed',phoneHud.matches&&!open);hudToggle.setAttribute('aria-expanded',String(open));hudToggle.textContent=phoneHud.matches?(open?'Статистика ▴':'Статистика ▾'):(open?'Скрыть панель ▴':'Показать панель ▾');try{localStorage.setItem(hudKey(),open?'open':'closed')}catch{}}
function restoreHud(){let open=!phoneHud.matches;try{const saved=localStorage.getItem(hudKey());if(saved)open=saved==='open'}catch{}setHud(open)}
restoreHud();phoneHud.addEventListener('change',restoreHud);hudToggle.onclick=()=>setHud(hudToggle.getAttribute('aria-expanded')!=='true');
document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()});
const fontReady=document.fonts?Promise.all([document.fonts.load(FONT),document.fonts.load(FONT_SIZE+'px '+fontOptions.minecraft)]).then(()=>{widths.clear();meter.font=FONT}).catch(()=>{}):Promise.resolve();
adjustShell();new ResizeObserver(adjustShell).observe(document.querySelector('.nav'));centerD(true);
window.addEventListener('resize',()=>{stopCamera();adjustShell();schedule()});document.addEventListener('visibilitychange',()=>{if(document.hidden){stopCamera();if(frame)cancelAnimationFrame(frame);frame=0}else schedule()});new ResizeObserver(schedule).observe(view);
(async()=>{try{const r=await fetch('players.json?v=115');if(!r.ok)throw Error('Не удалось загрузить карту');const d=await r.json();if(!Array.isArray(d))throw Error('Неверный формат карты');basePlayers=d.filter(safeData).map(p=>({...p,scale:1,description:p.description||(p.name.toLowerCase()==='mokinas48888'?'Спасибо за такой замечательный сайт ♥\n     - Пожалуйста :)':''),isLegend:String(p.color).toUpperCase()==='#FF0059'}));players=basePlayers.map(p=>({...p}));baseLoaded=true;render();centerD(true);fontReady.then(()=>{baseWidths.clear();render()});resolveInitialNick();await loadAdditions()}catch(e){statsUnavailable();toast(e.message,'error')}})();
init().then(()=>{if(baseLoaded&&!statsReady&&!remoteLoad)loadAdditions()});

window.addEventListener('sandpex:performance',()=>{if(lite!==(document.documentElement.dataset.performance==='low'))location.reload()});
