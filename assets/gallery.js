import {favoritePhoto,favoritePhotoStatus} from './profile-next.js?v=83';
import {uploadWithResume} from './resume-upload.js?v=82';
import {photoTagActions} from './community-next.js?v=83';
import {el,btn,dialog,field,notice,empty,toast,working,state,rpc,query,requireProfile,imageViewer,safeError,resolveSignedMedia,lazyMediaImage} from './common.js?v=78';
export const GALLERY_BUCKET='post-galleries',GALLERY_LIMIT=500;
export const photoMime={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
export const photoPath=/\.(jpe?g|png|webp|gif)$/i;
export const trustedPublisher=()=>!!(state.profile&&!state.profile.restricted&&((state.profile.verified&&state.profile.legend)||['admin','moder'].includes(state.profile.role)));
export const canCreateFolder=post=>trustedPublisher()&&post.status==='approved'&&post.author_id===state.profile?.id;
export function folderUrl(id,path=null){const u=new URL('gallery.html',location.href);u.searchParams.set('folder',id);if(path)u.searchParams.set('photo',path);return u.href}
export function imageReplyUrl(post,path,folder=null){const u=new URL('saddit.html',location.href);u.searchParams.set('post',post);u.searchParams.set('replyPhoto',path);if(folder)u.searchParams.set('replyFolder',folder);u.hash='discussion';return u.href}
export const folderLink=f=>el('a',{class:'folder-link',href:folderUrl(f.id)},el('span',{class:'folder-link-icon','aria-hidden':'true'},'📁'),el('span',{class:'folder-link-text'},el('strong',{},f.title),el('small',{class:'muted'},f.image_count+' фото · Открыть папку')),el('span',{class:'folder-link-arrow','aria-hidden':'true'},'›'));
export async function folderSummaries(ids){if(!ids.length)return {};const {data}=await query(state.db.from('post_folders').select('id,post_id,title,image_count,ref_key').in('post_id',ids).order('created_at'));const result={};for(const f of data||[])(result[f.post_id]??=[]).push(f);return result}
export const unlimitedGallery=()=>!!(state.profile?.role==='admin'&&!state.profile.restricted);
export function validateGalleryFiles(files,{unlimited=unlimitedGallery()}={}){
 const selected=[],skipped=[];for(const f of files){if(!photoMime[f.type]){skipped.push(f.name);continue}if(!f.size||f.size>15728640)throw Error('Фото «'+f.name+'» должно быть не больше 15 МБ');selected.push(f)}
 if(!unlimited&&selected.length>GALLERY_LIMIT)throw Error('До '+GALLERY_LIMIT+' фотографий в одной папке. Раздели подборку на несколько папок.');
 return {selected,skipped};
}
// A folder draft is deliberately local: selecting files, renaming or
// removing a folder never mutates the published post before Save.
export function folderEditPlan(entries){
 const plan={new:[],rename:[],remove:[]};
 for(const entry of entries){
  if(entry.removed){if(entry.id)plan.remove.push(entry.id);continue}
  const title=String(entry.title||'').trim();if(!title||title.length>120)throw Error('Укажи название каждой папки (до 120 символов)');
  if(entry.id){if(title!==entry.originalTitle)plan.rename.push({id:entry.id,title});continue}
  const {selected}=validateGalleryFiles(entry.files||[]);if(!selected.length)throw Error('Выбери фотографии для папки «'+title+'»');
  plan.new.push({title,files:selected,...(entry.ref_key?{ref_key:entry.ref_key}:{})});
 }
 if(plan.new.length>10)throw Error('За один раз можно добавить до 10 папок');
 return plan;
}
function chooseFolderDraft(onSave){
 const {body,dialog:d,close}=dialog('Добавить папку фотографий');const title=field('Название папки','input',{maxlength:120,required:true,placeholder:'Например, скриншоты 2018 года'}),files=el('input',{type:'file',multiple:true,accept:Object.keys(photoMime).join(',')}),directory=el('input',{type:'file',multiple:true,webkitdirectory:true,accept:Object.keys(photoMime).join(',')}),summary=el('div',{class:'gallery-upload-summary muted',role:'status'},'Фотографии ещё не выбраны');let selection=[];
 const save=el('button',{type:'submit',class:'btn primary',disabled:true},'Добавить к посту');
 const choose=input=>{try{const next=validateGalleryFiles([...input.files]);selection=next.selected.sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name,'ru',{numeric:true}));const bytes=selection.reduce((s,f)=>s+f.size,0);summary.textContent=selection.length+' фото · '+(bytes/1048576).toFixed(1)+' МБ'+(next.skipped.length?' · Пропущено других файлов: '+next.skipped.length:'');if(!title.input.value&&selection.length)title.input.value=(selection[0].webkitRelativePath?.split('/')[0]||'Фотографии').slice(0,120);save.disabled=!selection.length}catch(e){selection=[];summary.textContent=e.message;save.disabled=true}input.value=''};
 files.onchange=()=>choose(files);directory.onchange=()=>choose(directory);
 const form=el('form',{class:'form-grid'},title.row,el('div',{class:'gallery-upload-pickers'},el('label',{class:'field'},'Выбрать целую папку',directory),el('label',{class:'field'},'Или выбрать несколько фотографий',files)),summary,el('div',{class:'row spread'},btn('Отмена',close,'ghost'),save));
 body.append(notice((unlimitedGallery()?'Количество фотографий в папке не ограничено. До 15 МБ каждая.':'До 500 фотографий в папке, до 15 МБ каждая.')+' Файлы загрузятся только при сохранении поста. При сбое повтори сохранение; при перезагрузке выбери ту же папку с тем же названием. Действует общий лимит хранилища.'),form);
 form.onsubmit=e=>{e.preventDefault();if(!selection.length||!title.input.value.trim())return;onSave({title:title.input.value.trim(),files:[...selection],image_count:selection.length});close()};
}
export function folderEditor(post=null){
 const entries=[],list=el('div',{class:'folder-editor-list'}),hint=el('small',{class:'muted'}),add=btn('＋ Добавить папку',()=>chooseFolderDraft(entry=>{entries.push({...entry,ref_key:crypto.randomUUID()});render()}),'secondary',true);
 const element=el('section',{class:'album-editor folder-editor'},el('div',{class:'row spread'},el('strong',{},'Фотоархив'),add),hint,list);
 let ready=!post;const listeners=new Set();
 const emit=()=>{if(ready)for(const fn of listeners)fn(entries.filter(e=>!e.removed).map(({id,ref_key,title,image_count})=>({id,ref_key,title,image_count})))};
 function render(){
  add.disabled=!ready||entries.filter(e=>!e.id&&!e.removed).length>=10;hint.textContent=ready?'Папки сохраняются вместе с постом. В публикации будут только ссылки на галереи.':'Загружаем существующие папки…';
  list.replaceChildren();
  if(!entries.length&&ready)list.append(el('div',{class:'muted smalltext'},'Пока нет папок. Можно добавить целую подборку фотографий.'));
  for(const entry of entries){
   const info=el('div',{class:'folder-editor-details'}),name=el('input',{class:'search',type:'text',value:entry.title,maxlength:120,'aria-label':'Название папки',disabled:entry.removed===true});name.oninput=()=>{entry.title=name.value;emit()};
   info.append(name,el('small',{class:'muted'},entry.removed?'Будет удалена при сохранении':entry.image_count+' фото · '+(entry.id?'Сохранена':'Будет загружена')));
   const toggle=btn(entry.removed?'Вернуть':entry.id?'Удалить':'Убрать',()=>{if(entry.id)entry.removed=!entry.removed;else entries.splice(entries.indexOf(entry),1);render()},entry.removed?'secondary':'ghost',true);
   list.append(el('div',{class:'folder-editor-row'+(entry.removed?' folder-removed':'')},el('span',{class:'folder-link-icon','aria-hidden':'true'},'📁'),info,toggle));
  }
  emit();
 }
 render();
 return {element,onChange(fn){listeners.add(fn);emit()},async load(){if(!post)return;const data=(await folderSummaries([post.id]))[post.id]||[];entries.push(...data.map(f=>({...f,originalTitle:f.title})));ready=true;render()},hasFolders(){return entries.some(e=>!e.removed)},plan(){if(!ready)throw Error('Дождись загрузки папок');return folderEditPlan(entries)}};
}
const keyForPath=new Map();
async function transferKey(uid,folder,file){
 const first=await file.slice(0,32768).arrayBuffer(),last=await file.slice(Math.max(0,file.size-32768)).arrayBuffer(),meta=new TextEncoder().encode(JSON.stringify([uid,folder.title,file.webkitRelativePath||file.name,file.size,file.lastModified])),bytes=new Uint8Array(meta.length+first.byteLength+last.byteLength);bytes.set(meta);bytes.set(new Uint8Array(first),meta.length);bytes.set(new Uint8Array(last),meta.length+first.byteLength);
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));return 'sandpex-gallery:'+Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')
}
function getTransfer(key){try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}}
function saveTransfer(key,value){try{if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key)}catch{}}
export function clearGalleryTransfers(paths){for(const path of paths){const key=keyForPath.get(path);if(key){saveTransfer(key,null);keyForPath.delete(path)}}}
export async function uploadFolderPlan(plan,progress,attempted){
 const payload={new:[],rename:plan.rename,remove:plan.remove},total=plan.new.reduce((n,f)=>n+f.files.length,0);let done=0;
 const bucket=state.db.storage.from(GALLERY_BUCKET),uid=state.user.id;
 for(const folder of plan.new){
  const files=folder.files,names=files.map(f=>(f.webkitRelativePath?.split('/').slice(1).join('/')||f.name).slice(0,250)),paths=new Array(files.length);let next=0,failed=null;
  async function worker(){while(!failed&&next<files.length){const i=next++,file=files[i];try{
   const key=await transferKey(uid,folder,file);let transfer=getTransfer(key);
   if(!transfer||typeof transfer.path!=='string'||!transfer.path.startsWith(uid+'/')||transfer.created<Date.now()-86400000*5)transfer={path:uid+'/'+crypto.randomUUID()+'.'+photoMime[file.type],created:Date.now(),done:false};
   let {path}=transfer;keyForPath.set(path,key);
   if(transfer.done){const {error}=await bucket.createSignedUrl(path,60);if(error){transfer.done=false;transfer.path=uid+'/'+crypto.randomUUID()+'.'+photoMime[file.type];path=transfer.path;keyForPath.set(path,key)}}
   saveTransfer(key,transfer);
   if(!transfer.done){await uploadWithResume(GALLERY_BUCKET,path,file,{contentType:file.type,cacheControl:'3600',onProgress:(offset,totalBytes)=>{if(totalBytes>6291456)progress.textContent='Фотоархив: '+done+' / '+total+' · '+Math.floor(offset/totalBytes*100)+'%'}});transfer.done=true;saveTransfer(key,transfer)}
   attempted.push(path);paths[i]=path;progress.textContent='Фотоархив: '+(++done)+' / '+total+' фото';
  }catch(err){failed=err}}}
  await Promise.all(Array.from({length:Math.min(3,files.length)},worker));if(failed)throw failed;
  payload.new.push({title:folder.title,paths,names,...(folder.ref_key?{ref_key:folder.ref_key}:{})});
 }
 return payload;
}
export async function removeGalleryFiles(paths){const bucket=state.db.storage.from(GALLERY_BUCKET);for(let i=0;i<paths.length;i+=100){try{let {error}=await bucket.remove(paths.slice(i,i+100));if(error)console.warn('Очистка фотоархива:',error.message)}catch(e){console.warn('Очистка фотоархива:',e)}}}
export function galleryEntries(folder){
 return folder.media_paths.map((path,i)=>({path,alt:folder.file_names[i]||'Фото '+(i+1),filename:(folder.file_names[i]||'Фото '+(i+1)).split('/').at(-1),resolve(force=false){return resolveSignedMedia(GALLERY_BUCKET,path,{force})}}))
}
export function renderGallery(folder,post,target,initialPath=null){
 const entries=galleryEntries(folder),pageSize=matchMedia('(max-width:850px)').matches?18:30,count=entries.length,maxPage=Math.max(1,Math.ceil(count/pageSize));let current=Math.max(0,Math.floor(entries.findIndex(x=>x.path===initialPath)/pageSize));
 const grid=el('div',{class:'gallery-grid'}),label=el('span',{class:'muted',role:'status'}),prev=btn('‹ Предыдущая',()=>show(current-1),'secondary'),next=btn('Следующая ›',()=>show(current+1),'secondary'),pager=el('div',{class:'gallery-pager'},prev,label,next);
 const onReply=post.status==='approved'?entry=>{if(!requireProfile())return;location.href=imageReplyUrl(post.id,entry.path,folder.id)}:null;
 const view=index=>imageViewer(entries,index,{onReply,onFavorite:state.profile&&post.status==='approved'?entry=>favoritePhoto(post,entry.path,GALLERY_BUCKET):null,isFavorite:state.profile&&post.status==='approved'?entry=>favoritePhotoStatus(post,entry.path,GALLERY_BUCKET):null,...photoTagActions(post)});
 function show(page){current=Math.max(0,Math.min(maxPage-1,page));const start=current*pageSize,slice=entries.slice(start,start+pageSize);prev.disabled=current===0;next.disabled=current===maxPage-1;label.textContent='Страница '+(current+1)+' из '+maxPage+' · '+count+' фото';grid.replaceChildren();
  for(const [i,entry] of slice.entries()){
   const img=el('img',{class:'lazy-media-image',alt:entry.alt,loading:'lazy',decoding:'async'}),status=el('span',{class:'lazy-media-status',role:'status'},'Загрузка…'),tile=el('button',{class:'gallery-tile',type:'button',title:entry.alt},img,status,el('span',{class:'gallery-tile-number'},String(start+i+1)),el('span',{class:'gallery-tile-name'},entry.alt));
   const loader=lazyMediaImage(img,status,tile,force=>entry.resolve(force));tile.onclick=()=>{if(!loader.retry())view(start+i)};const cell=el('div',{class:'gallery-tile-wrap'},tile);const actions=photoTagActions(post);if(actions.onTag||actions.onManageTags){const row=el('div',{class:'photo-tag-actions'});if(actions.onTag)row.append(el('button',{class:'btn secondary small photo-tag-action',type:'button',onclick:()=>actions.onTag(entry)},'Отметить себя'));if(actions.onManageTags)row.append(el('button',{class:'btn ghost small photo-tag-admin-action',type:'button',onclick:()=>actions.onManageTags(entry)},'Отметки'));cell.append(row)}grid.append(cell)
  }
 }
 target.append(pager,grid,el('div',{class:'gallery-bottom'},btn('К началу страницы',()=>pager.scrollIntoView({block:'start'}),'ghost',true)));show(current);const selected=entries.findIndex(x=>x.path===initialPath);if(selected>=0)view(selected);
}
