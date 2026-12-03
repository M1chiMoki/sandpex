import {$,el,btn,field,dialog,notice,empty,toast,working,state,init,subscribe,installHeader,openNickRequest,query,rpc,profileLabel} from './common.js';
const view=$('map-view'),world=$('world'),search=$('map-search-input'),matches=$('matches'),selection=$('selection');
const editor=$('editor'),shown=new Map(),pointers=new Map();
let players=[],selected=new Set(),focus=null,editing=false,zoom=1,pan={x:0,y:0},gesture=null,dirty=false,baseLoaded=false;
const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.font='18px Arial';
const colorOf=p=>/^#[0-9a-f]{3,8}$/i.test(p.color||'')||['red','blue','gray','black','white','pink','green','purple','orange'].includes(p.color)?p.color:'#000000';
const guide=p=>p.name==='SANDPEX'&&p.color==='gray';
const visible=p=>!p.hidden||(editing&&!guide(p));
const count=()=>players.filter(p=>!guide(p)&&!p.hidden).length;
const width=p=>ctx.measureText(p.name).width*(Number(p.scale)||1);
const userTag=p=>p.color==='red'||p.color==='blue'||p.color==='#850000';
const safeData=p=>p&&Number.isFinite(Number(p.id))&&typeof p.name==='string'&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.scale||1)&&p.name.length<=100;
function position(p,t=shown.get(p.id)){if(!t)return;t.style.left=p.x+'px';t.style.top=p.y+'px';t.style.transform='scale('+(p.scale||1)+')'}
function transform(){
 world.style.transform='translate('+pan.x+'px,'+pan.y+'px) scale('+zoom+')';
 $('zoom-value').textContent=' · '+Math.round(zoom*100)+'%';
}
function counts(){
 $('nick-total').textContent=count().toLocaleString('ru-RU');$('legend-total').textContent=players.filter(p=>String(p.color).toLowerCase()==='#ff0059'&&!p.hidden).length+' легенд';
 $('admin-total').textContent=players.filter(p=>userTag(p)&&!p.hidden).length+' админов';
}
function applyHighlights(){
 const q=search.value.trim().toLowerCase();
 for(const p of players){const tag=shown.get(p.id);if(!tag)continue;tag.classList.toggle('dim',!!q&&!p.name.toLowerCase().includes(q));tag.classList.toggle('hit',p.id===focus);tag.classList.toggle('sel',selected.has(p.id))}
}
function render(){
 world.replaceChildren();shown.clear();
 const fragment=document.createDocumentFragment();
 for(const p of players){
  if(!visible(p))continue;
  const t=el('button',{class:'player-tag'+(p.hidden?' hidden-player':'')+(p.pinned?' pinned':''),type:'button','data-id':p.id,tabindex:-1,title:p.name},p.name);
  t.style.color=colorOf(p);t.style.zIndex=String(Math.max(-10,Math.min(90,p.layer??1)));position(p,t);shown.set(p.id,t);
  t.addEventListener('contextmenu',e=>{e.preventDefault();showPlayer(p)});t.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showPlayer(p)}});
  fragment.append(t);
 }
 world.append(fragment);world.classList.toggle('editing',editing);applyHighlights();counts()
}
function adjustShell(){const nav=document.querySelector('.nav');document.querySelector('.map-shell').style.top=nav.offsetHeight+'px'}
function centerD(){
 const r=view.getBoundingClientRect();
 zoom=Math.min(1,Math.max(.09,Math.min((r.width-60)/1500,(r.height-100)/1500)));
 pan={x:r.width/2,y:r.height/2};transform()
}
function fitAll(){
 const list=players.filter(p=>!p.hidden&&!guide(p));if(!list.length)return;
 const left=Math.min(...list.map(p=>p.x)),right=Math.max(...list.map(p=>p.x+width(p))),top=Math.min(...list.map(p=>p.y)),bottom=Math.max(...list.map(p=>p.y+(p.scale||1)*20));
 const r=view.getBoundingClientRect();zoom=Math.max(.006,Math.min((r.width-65)/(right-left),(r.height-90)/(bottom-top),1));
 pan={x:r.width/2-(left+right)/2*zoom,y:r.height/2-(top+bottom)/2*zoom};transform()
}
function zoomAt(mult,x,y){
 const orig=zoom;zoom=Math.max(.006,Math.min(20,zoom*mult));pan.x=x-(x-pan.x)*zoom/orig;pan.y=y-(y-pan.y)*zoom/orig;transform()
}
function look(p){
 focus=p.id;zoom=Math.min(3,Math.max(1.1,220/Math.max(80,width(p))));const r=view.getBoundingClientRect();
 pan={x:r.width/2-(p.x+width(p)/2)*zoom,y:r.height/2-(p.y+(p.scale||1)*10)*zoom};transform();applyHighlights();matches.hidden=true;
}
function findResults(){
 const q=search.value.trim().toLowerCase();focus=null;applyHighlights();matches.replaceChildren();matches.hidden=!q;
 if(!q)return;
 const found=players.filter(p=>visible(p)&&!guide(p)&&p.name.toLowerCase().includes(q)).slice(0,20);
 if(!found.length){matches.append(el('div',{class:'muted smalltext'},'Ничего не найдено'));return}
 for(const p of found){const b=btn(p.name,()=>{search.value=p.name;look(p)},'ghost',true);b.style.justifyContent='flex-start';matches.append(b)}
 const exact=found.find(p=>p.name.toLowerCase()===q);if(exact)look(exact)
}
search.addEventListener('input',findResults);search.addEventListener('keydown',e=>{if(e.key==='Enter'){const p=players.find(p=>visible(p)&&p.name.toLowerCase().includes(search.value.trim().toLowerCase()));if(p)look(p)}if(e.key==='Escape'){search.value='';findResults()}});
function point(e){const r=view.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
const local=q=>({x:(q.x-pan.x)/zoom,y:(q.y-pan.y)/zoom});
view.addEventListener('pointerdown',e=>{
 if(e.button!==0&&e.pointerType==='mouse')return;
 const q=point(e);pointers.set(e.pointerId,q);view.setPointerCapture(e.pointerId);
 if(pointers.size===2){
  const [a,b]=[...pointers.values()];gesture={kind:'pinch',distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),mid:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};return
 }
 const id=Number(e.target.closest('.player-tag')?.dataset.id),p=players.find(p=>p.id===id);
 if(editing&&state.admin&&e.shiftKey){if(!e.ctrlKey)selected.clear();gesture={kind:'select',start:q};selection.hidden=false;return}
 if(editing&&state.admin&&p&&!p.pinned){
  if(!selected.has(p.id)){if(!e.ctrlKey)selected.clear();selected.add(p.id)}applyHighlights();
  const group=players.filter(a=>selected.has(a.id)&&!a.pinned);
  gesture={kind:'move',start:q,origin:local(q),p,group:group.map(p=>({p,x:p.x,y:p.y})),moved:false};return
 }
 gesture={kind:'pan',start:q,pan:{...pan},p,moved:false};view.classList.add('dragging')
});
view.addEventListener('pointermove',e=>{
 if(!pointers.has(e.pointerId)||!gesture)return;
 const q=point(e);pointers.set(e.pointerId,q);
 if(pointers.size===2){
  const [a,b]=[...pointers.values()];const d=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  if(gesture.kind!=='pinch'){gesture={kind:'pinch',distance:d,mid};return}
  pan.x+=mid.x-gesture.mid.x;pan.y+=mid.y-gesture.mid.y;zoomAt(d/gesture.distance,mid.x,mid.y);gesture.distance=d;gesture.mid=mid;return
 }
 if(gesture.kind==='select'){
  const a=gesture.start,l=Math.min(a.x,q.x),t=Math.min(a.y,q.y),w=Math.abs(a.x-q.x),h=Math.abs(a.y-q.y);
  Object.assign(selection.style,{left:l+'px',top:t+'px',width:w+'px',height:h+'px'});
  for(const p of players){if(!visible(p))continue;const x=p.x*zoom+pan.x,y=p.y*zoom+pan.y;const hit=x<l+w&&x+width(p)*zoom>l&&y<t+h&&y+20*(p.scale||1)*zoom>t;if(hit)selected.add(p.id);else if(!e.ctrlKey)selected.delete(p.id)}applyHighlights();return
 }
 if(gesture.kind==='pan'){
  const d={x:q.x-gesture.start.x,y:q.y-gesture.start.y};if(Math.hypot(d.x,d.y)>4)gesture.moved=true;
  if(gesture.moved){pan={x:gesture.pan.x+d.x,y:gesture.pan.y+d.y};transform()}return
 }
 if(gesture.kind==='move'&&editing&&state.admin){
  const a=local(q),origin=gesture.origin;let dx=a.x-origin.x,dy=a.y-origin.y;
  if(Math.hypot(q.x-gesture.start.x,q.y-gesture.start.y)>4)gesture.moved=true;
  if(!gesture.moved)return;
  // Snap dragged group to pinned anchor lines unless Ctrl is held.
  if(!e.ctrlKey&&gesture.group.length===1){const original=gesture.group[0];for(const other of players){if(!other.pinned||other.id===original.p.id||other.hidden)continue;if(Math.abs((original.x+dx-other.x)*zoom)<8)dx=other.x-original.x;if(Math.abs((original.y+dy-other.y)*zoom)<8)dy=other.y-original.y}}
  for(const a of gesture.group){a.p.x=a.x+dx;a.p.y=a.y+dy;position(a.p)}dirty=true
 }
});
function endPointer(e){
 if(!pointers.has(e.pointerId))return;pointers.delete(e.pointerId);
 if(pointers.size){gesture=null;return}
 if(gesture&&!gesture.moved&&['pan','move'].includes(gesture.kind)&&gesture.p&&e.type!=='pointercancel')showPlayer(gesture.p);
 gesture=null;selection.hidden=true;view.classList.remove('dragging')
}
view.addEventListener('pointerup',endPointer);view.addEventListener('pointercancel',endPointer);
view.addEventListener('wheel',e=>{e.preventDefault();const p=point(e);zoomAt(Math.exp(-Math.max(-200,Math.min(200,e.deltaY))*.0018),p.x,p.y)},{passive:false});
view.addEventListener('dblclick',e=>{if(editing&&state.admin&&!e.target.closest('.player-tag'))addLocal(local(point(e)))});
for(const [id,m] of [['zoom-in',1.25],['zoom-out',.8]])$(id).onclick=()=>zoomAt(m,view.clientWidth/2,view.clientHeight/2);
$('center-map').onclick=centerD;$('fit-map').onclick=fitAll;
function updateEditor(){
 editor.hidden=!state.admin;
 if(!state.admin&&editing){editing=false;selected.clear();render()}
}
$('edit-mode').onclick=async()=>{try{if(!state.admin||!(await rpc('is_admin')))return;editing=!editing;$('edit-mode').textContent=editing?'Готово':'Редактировать';selected.clear();render();if(editing)toast('Перетаскивайте ники; Shift — рамка, Ctrl — без привязки')}catch(e){toast(e.message,'error')}};
$('new-player').onclick=()=>{if(state.admin)addLocal(local({x:view.clientWidth/2,y:view.clientHeight/2}))};
function addLocal(pos){
 if(!state.admin)return;
 const {body,close}=dialog('Новый ник · редактор карты');
 const n=field('Ник','input',{required:true,maxlength:32}),s=el('button',{class:'btn primary',type:'submit'},'Добавить на карту');
 const f=el('form',{class:'form-grid'},n.row,s);
 f.addEventListener('submit',e=>{e.preventDefault();const name=n.input.value.trim();if(!name||players.some(p=>p.name.toLowerCase()===name.toLowerCase())){toast('Такой ник уже есть или поле пустое','error');return}
 players.push({id:Date.now(),name,x:pos.x,y:pos.y,color:'#000000',description:'',pinned:false,scale:2.2,layer:1,hidden:false});dirty=true;close();render()});
 body.append(notice('Редактируется локальная копия. Скачайте JSON и замените файл в репозитории, чтобы опубликовать изменения.'),f)
}
async function showPlayer(p){
 const {body,close}=dialog(p.name);
 body.append(el('div',{class:'row'},el('span',{class:'tag '+(String(p.color).toUpperCase()==='#FF0059'?'rose':'')},String(p.color).toUpperCase()==='#FF0059'?'Легенда проекта':userTag(p)?'Администрация':'Игрок SandPex'),p.pinned?el('span',{class:'tag'},'Закреплён'):null),el('p',{class:'item-text'},p.description||'Однажды играл на SandPex.'));
 if(state.db){
   try{const {data}=await query(state.db.from('profiles').select('id,nickname,verified').eq('verified',true).ilike('nickname',p.name.replace(/[\%_]/g,'\\$&')).limit(3));const profile=data.find(q=>q.nickname.toLowerCase()===p.name.toLowerCase());if(profile)body.append(profileLabel(profile))}catch{}
 }
 if(state.admin){
  const desc=field('Описание','textarea',{maxlength:10000});desc.input.value=p.description||'';
  const col=field('Цвет','input',{value:p.color||'#000000',required:true});
  const scl=field('Масштаб','input',{type:'number',min:.1,max:500,step:.1,value:p.scale||1,required:true});
  const layer=field('Слой','input',{type:'number',min:-10,max:90,step:1,value:p.layer??1,required:true});
  const pin=el('input',{type:'checkbox',checked:p.pinned}),hide=el('input',{type:'checkbox',checked:p.hidden});
  const f=el('form',{class:'form-grid'},desc.row,col.row,scl.row,layer.row,el('label',{class:'row'},pin,'Закрепить'),el('label',{class:'row'},hide,'Скрыть'),el('button',{class:'btn primary',type:'submit'},'Сохранить локально'));
  f.addEventListener('submit',e=>{e.preventDefault();if(!state.admin)return;p.description=desc.input.value;p.color=col.input.value.trim();p.scale=Number(scl.input.value);p.layer=Number(layer.input.value);p.pinned=pin.checked;p.hidden=hide.checked;dirty=true;close();render()});
  body.append(el('div',{class:'divider'}),f,btn('Удалить из локальной карты',()=>{if(state.admin&&confirm('Удалить '+p.name+'?')){players=players.filter(a=>a.id!==p.id);dirty=true;close();render()}},'danger'))
 }
}
$('download-map').onclick=async()=>{try{if(!state.admin||!(await rpc('is_admin')))return;const file=new Blob([JSON.stringify(players,null,2)+'\n'],{type:'application/json'}),u=URL.createObjectURL(file),a=el('a',{href:u,download:'players.json'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);dirty=false;toast('players.json скачан. Загрузите его в GitHub.')}catch(e){toast(e.message,'error')}};
$('add-nick').onclick=()=>openNickRequest(count);
async function loadAdditions(){
 if(!state.db||!baseLoaded)return;
 try{const {data}=await query(state.db.from('map_additions').select('id,name,x,y,color,description,pinned,scale,layer,hidden').order('id').limit(1000));
 const ids=new Set(players.map(p=>p.id)),names=new Set(players.map(p=>p.name.toLowerCase()));
 for(const p of data){p.id=Number(p.id);p.scale=Number(p.scale);if(safeData(p)&&!ids.has(p.id)&&!names.has(p.name.toLowerCase())){players.push(p);ids.add(p.id);names.add(p.name.toLowerCase())}}render()}catch(e){console.warn('Дополнительные ники недоступны',e.message)}
}
window.addEventListener('sandpex:moderated',loadAdditions);
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
installHeader();subscribe(()=>{updateEditor();loadAdditions()});
adjustShell();new ResizeObserver(adjustShell).observe(document.querySelector('.nav'));centerD();
window.addEventListener('resize',()=>{adjustShell();if(!dirty)centerD()});
(async()=>{try{const r=await fetch('players.json',{cache:'no-store'});if(!r.ok)throw Error('Не удалось загрузить карту');const d=await r.json();if(!Array.isArray(d))throw Error('Неверный формат карты');players=d.filter(safeData);baseLoaded=true;render();await loadAdditions()}catch(e){toast(e.message,'error')}})();
init();
