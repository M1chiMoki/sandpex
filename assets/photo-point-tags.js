import {el,btn,dialog,field,notice,empty,toast,working,state,query,rpc,requireProfile,profileLabel,getProfiles,resolveSignedMedia} from './common.js?v=78';

const allowed=()=>!!state.profile&&!state.profile.restricted&&(state.profile.verified||state.profile.legend||state.staff);
const valid=(x,y)=>typeof x==='number'&&typeof y==='number'&&Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=1&&y>=0&&y<=1;
const change=(post,path)=>document.dispatchEvent(new CustomEvent('sandpex:photo-tags-change',{detail:{post:post.id,path}}));
const source=(post,path,entry)=>entry?.resolve?entry.resolve():resolveSignedMedia((post.media_paths||[]).includes(path)?'memories':'post-galleries',path);
function choosePoint(post,path,entry,initial=null){
 return new Promise(resolve=>{
  const {body,dialog:d,close}=dialog('Выберите место на фотографии');d.classList.add('photo-point-dialog');
  const img=el('img',{alt:'Нажмите на место, где находится игрок',decoding:'async'}),point=el('span',{class:'photo-point-pin',hidden:true,'aria-hidden':'true'}),frame=el('div',{class:'photo-point-frame'},img,point),status=el('small',{class:'muted',role:'status'},'Загрузка фотографии…');
  let chosen=null,result=null;
  const save=btn('Подтвердить отметку',()=>{result=chosen;close()},'primary');save.disabled=true;
  function set(x,y){chosen={x,y};point.style.left=x*100+'%';point.style.top=y*100+'%';point.hidden=false;save.disabled=false;status.textContent='Точка выбрана. Можно нажать в другом месте.'}
  img.addEventListener('click',e=>{const r=img.getBoundingClientRect();if(r.width&&r.height)set(Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height)))});
  img.tabIndex=0;img.onkeydown=e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key)){e.preventDefault();const p=chosen||{x:.5,y:.5};set(Math.max(0,Math.min(1,p.x+(e.key==='ArrowLeft'?-.025:e.key==='ArrowRight'?.025:0))),Math.max(0,Math.min(1,p.y+(e.key==='ArrowUp'?-.025:e.key==='ArrowDown'?.025:0))))}};
  img.onload=()=>{status.textContent='Нажмите на снимок, где нужно поставить отметку.';if(initial&&valid(initial.x,initial.y))set(initial.x,initial.y)};
  img.onerror=()=>{status.textContent='Не удалось открыть фото';save.disabled=true};
  body.append(el('p',{class:'muted'},'Отметка будет закреплена в выбранном месте снимка. Нажмите на кружок, чтобы увидеть профиль.'),el('div',{class:'photo-point-stage'},frame),status,save);
  d.addEventListener('close',()=>resolve(result),{once:true});
  source(post,path,entry).then(url=>{if(d.isConnected)img.src=url}).catch(()=>{status.textContent='Не удалось загрузить фото'});
 });
}
export async function selfTag(post,path='',entry=null){
 if(!requireProfile())return;
 if(!allowed()){toast('Отметки доступны подтверждённым игрокам, легендам и модерации','error');return}
 if(post.status!=='approved'||(!path&&post.author_id===state.profile.id)){toast('Эта отметка недоступна','error');return}
 const uid=state.profile.id;
 try{
  const {data:existing}=await query(state.db.from('photo_tags').select('status,x,y').eq('user_id',uid).eq('post_id',post.id).eq('photo_path',path).maybeSingle());
  let point=null;
  if(path){point=await choosePoint(post,path,entry,existing);if(!point)return}
  else if(!confirm('Отметить себя в этом воспоминании?'))return;
  if(!requireProfile()||!allowed()||state.profile.id!==uid)return;
  await rpc('set_self_photo_tag',{p_post:post.id,p_path:path,p_x:point?.x??null,p_y:point?.y??null});
  change(post,path);toast(existing?.status==='approved'?'Отметка обновлена':'Вы отмечены!');
  rpc('refresh_my_achievements').catch(()=>{});
 }catch(e){toast(e.message,'error')}
}
export function selfTagButton(post,path=''){return allowed()&&post.status==='approved'&&(path||post.author_id!==state.profile.id)?btn('Отметить себя',()=>selfTag(post,path),'ghost',true):null}
export function photoTagButton(post){
 if(!allowed()||post.status!=='approved')return null;
 const paths=(post.media_paths||[]).filter(p=>/\.(jpg|jpeg|webp|png|gif)$/i.test(p));if(!paths.length)return null;
 return btn('Отметить себя на фото',()=>{if(paths.length===1){selfTag(post,paths[0]);return}const {body,close}=dialog('Выберите фотографию');for(const [i,p] of paths.entries())body.append(btn('Фото '+(i+1),()=>{close();selfTag(post,p)},'secondary',true))},'ghost',true);
}
export function photoTagActions(post){
 const active=post?.status==='approved';
 return {onTag:active&&allowed()?entry=>selfTag(post,entry.path,entry):null,onManageTags:active&&state.admin?entry=>managePhotoTags(post,entry.path,entry):null,loadTags:active?async entry=>{
  const {data}=await query(state.db.from('photo_tags').select('user_id,x,y').eq('post_id',post.id).eq('photo_path',entry.path).eq('status','approved').limit(200));
  const rows=(data||[]).filter(r=>valid(r.x,r.y));if(!rows.length)return [];
  const profiles=await getProfiles(rows.map(r=>r.user_id));return rows.filter(r=>profiles[r.user_id]&&!profiles[r.user_id].restricted).map(r=>({...r,profile:profiles[r.user_id]}));
 }:null};
}
export async function managePhotoTags(post,path,entry=null){
 if(!state.admin||!requireProfile()||post.status!=='approved'||!path)return;
 const {body,dialog:d}=dialog('Отметки на фотографии');d.classList.add('photo-tag-manager');
 const nick=field('Ник игрока','input',{placeholder:'Введите точный ник',maxlength:100,required:true,autocomplete:'off'});
 const list=el('div',{class:'photo-tag-manager-list stack'},notice('Загрузка…'));
 const add=el('button',{class:'btn primary',type:'submit'},'Выбрать точку и добавить');
 const addForm=el('form',{class:'stack'},nick.row,add);
 addForm.onsubmit=e=>{e.preventDefault();working(add,async()=>{if(!state.admin||!requireProfile())return;const name=nick.input.value.trim();if(!name)throw Error('Введите ник');const point=await choosePoint(post,path,entry);if(!point)return;await rpc('admin_mark_photo_at',{p_post:post.id,p_path:path,p_nickname:name,p_x:point.x,p_y:point.y});nick.input.value='';change(post,path);toast('Отметка сохранена');await render()})};
 body.append(el('p',{class:'muted'},'Администратор может добавить, переместить или удалить отметку прямо на фотографии.'),addForm,el('h3',{},'Отметки на этом фото'),list);
 async function render(){
  const {data}=await query(state.db.from('photo_tags').select('id,user_id,status,x,y,created_at').eq('post_id',post.id).eq('photo_path',path).order('created_at'));
  const rows=data||[],profiles=await getProfiles(rows.map(r=>r.user_id));if(!d.isConnected)return;
  list.replaceChildren();if(!rows.length){list.append(empty('На фотографии пока никого не отметили'));return}
  for(const row of rows){
   const select=el('select',{'aria-label':'Статус отметки'},el('option',{value:'pending'},'На проверке'),el('option',{value:'approved'},'Одобрена'),el('option',{value:'rejected'},'Отклонена'));select.value=row.status;
   const save=btn('Сохранить',()=>working(save,async()=>{if(!state.admin||!requireProfile())return;await query(state.db.from('photo_tags').update({status:select.value}).eq('id',row.id).select('id').single());change(post,path);toast('Статус сохранён');await render()}),'secondary',true);
   const move=btn(valid(row.x,row.y)?'Переместить':'Поставить точку',()=>working(move,async()=>{if(!state.admin||!requireProfile())return;const point=await choosePoint(post,path,entry,row);if(!point)return;await query(state.db.from('photo_tags').update(point).eq('id',row.id).select('id').single());change(post,path);toast('Точка сохранена');await render()}),'secondary',true);
   const remove=btn('Удалить',()=>working(remove,async()=>{if(!state.admin||!requireProfile()||!confirm('Удалить эту отметку?'))return;await query(state.db.from('photo_tags').delete().eq('id',row.id).select('id').single());change(post,path);toast('Отметка удалена');await render()}),'danger',true);
   list.append(el('div',{class:'queue-card photo-tag-manager-row'},profileLabel(profiles[row.user_id]),el('div',{class:'photo-tag-edit-controls'},select,save,move,remove)))
  }
 }
 try{await render()}catch(e){if(d.isConnected)list.replaceChildren(notice(e.message,'error'))}
}
