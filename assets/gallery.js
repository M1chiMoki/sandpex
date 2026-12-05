import {el,btn,dialog,field,notice,empty,toast,working,state,rpc,query,requireProfile,imageViewer,safeError} from './common.js?v=73';
export const GALLERY_BUCKET='post-galleries',GALLERY_LIMIT=500;
export const photoMime={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
export const photoPath=/\.(jpe?g|png|webp|gif)$/i;
export const trustedPublisher=()=>!!(state.profile&&!state.profile.restricted&&((state.profile.verified&&state.profile.legend)||['admin','moder'].includes(state.profile.role)));
export const canCreateFolder=post=>trustedPublisher()&&post.status==='approved'&&post.author_id===state.profile?.id;
export function folderUrl(id,path=null){const u=new URL('gallery.html',location.href);u.searchParams.set('folder',id);if(path)u.searchParams.set('photo',path);return u.href}
export function imageReplyUrl(post,path,folder=null){const u=new URL('saddit.html',location.href);u.searchParams.set('post',post);u.searchParams.set('replyPhoto',path);if(folder)u.searchParams.set('replyFolder',folder);u.hash='discussion';return u.href}
export const folderLink=f=>el('a',{class:'folder-link',href:folderUrl(f.id)},el('span',{class:'folder-link-icon','aria-hidden':'true'},'📁'),el('span',{class:'folder-link-text'},el('strong',{},f.title),el('small',{class:'muted'},f.image_count+' фото · Открыть папку')),el('span',{class:'folder-link-arrow','aria-hidden':'true'},'›'));
export async function folderSummaries(ids){if(!ids.length)return {};const {data}=await query(state.db.from('post_folders').select('id,post_id,title,image_count').in('post_id',ids).order('created_at'));const result={};for(const f of data||[])(result[f.post_id]??=[]).push(f);return result}
export function validateGalleryFiles(files){
 const selected=[],skipped=[];for(const f of files){if(!photoMime[f.type]){skipped.push(f.name);continue}if(!f.size||f.size>15728640)throw Error('Фото «'+f.name+'» должно быть не больше 15 МБ');selected.push(f)}
 if(selected.length>GALLERY_LIMIT)throw Error('До '+GALLERY_LIMIT+' фотографий в одной папке. Раздели подборку на несколько папок.');
 return {selected,skipped};
}
export function openFolderUpload(post,onDone=()=>{}){
 if(!requireProfile()||!canCreateFolder(post)){toast('Папки доступны автору с двойной галочкой или администрации','error');return}
 const {body,dialog:d,close}=dialog('Новая папка фотографий');const title=field('Название папки','input',{maxlength:120,required:true,placeholder:'Например, скриншоты 2018 года'}),files=el('input',{type:'file',multiple:true,accept:Object.keys(photoMime).join(',')}),directory=el('input',{type:'file',multiple:true,webkitdirectory:true,accept:Object.keys(photoMime).join(',')}),summary=el('div',{class:'gallery-upload-summary muted',role:'status'},'Фотографии ещё не выбраны'),progress=el('progress',{max:1,value:0,hidden:true}),status=el('p',{class:'muted smalltext',role:'status'});let selection=[],busy=false;
 const choose=input=>{try{const next=validateGalleryFiles([...input.files]);selection=next.selected.sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name,'ru',{numeric:true}));const bytes=selection.reduce((s,f)=>s+f.size,0);summary.textContent=selection.length+' фото · '+(bytes/1048576).toFixed(1)+' МБ'+(next.skipped.length?' · Пропущено других файлов: '+next.skipped.length:'');if(!title.input.value&&selection[0]?.webkitRelativePath)title.input.value=selection[0].webkitRelativePath.split('/')[0].slice(0,120);save.disabled=!selection.length}catch(e){selection=[];summary.textContent=e.message;save.disabled=true}input.value=''};
 files.onchange=()=>choose(files);directory.onchange=()=>choose(directory);
 const save=el('button',{type:'submit',class:'btn primary',disabled:true},'Загрузить папку'),form=el('form',{class:'form-grid'},title.row,el('div',{class:'gallery-upload-pickers'},el('label',{class:'field'},'Выбрать целую папку',directory),el('label',{class:'field'},'Или выбрать несколько фотографий',files)),summary,progress,status,el('div',{class:'row spread'},btn('Отмена',()=>{if(!busy)close()},'ghost'),save));
 body.append(notice('Фотографии будут храниться в отдельной галерее, а не занимать место в тексте поста. До 500 фото в папке, до 15 МБ каждое. Доступный объём зависит от вашего хранилища.'),form);
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 form.onsubmit=e=>{e.preventDefault();working(save,async()=>{
  if(!selection.length||!title.input.value.trim())throw Error('Укажи название и выбери фотографии');
  const batch=[...selection],names=batch.map(f=>(f.webkitRelativePath?.split('/').slice(1).join('/')||f.name).slice(0,250)),paths=new Array(batch.length),created=[];let next=0,done=0,failed=null;
  busy=true;files.disabled=directory.disabled=title.input.disabled=true;d.querySelector('.dialog-head button').disabled=true;progress.hidden=false;progress.max=batch.length;progress.value=0;
  try{
   async function worker(){while(!failed&&next<batch.length){const i=next++,f=batch[i],path=state.user.id+'/'+crypto.randomUUID()+'.'+photoMime[f.type];try{created.push(path);const {error}=await state.db.storage.from(GALLERY_BUCKET).upload(path,f,{upsert:false,contentType:f.type,cacheControl:'3600'});if(error)throw error;paths[i]=path;progress.value=++done;status.textContent='Загружено '+done+' из '+batch.length+' фото'}catch(err){failed=err}}}
   await Promise.all(Array.from({length:Math.min(3,batch.length)},worker));if(failed)throw failed;
   status.textContent='Создаём папку…';const id=await rpc('create_post_folder',{p_post:post.id,p_title:title.input.value.trim(),p_paths:paths,p_names:names});close();toast('Папка создана: '+batch.length+' фото');try{await onDone(id)}catch(err){console.warn('Папка сохранена; обновление ленты не удалось',err)};
  }catch(err){if(created.length){for(let i=0;i<created.length;i+=100)await state.db.storage.from(GALLERY_BUCKET).remove(created.slice(i,i+100)).catch(()=>{})}status.textContent='Папка не создана. Можно повторить загрузку.';throw err}
  finally{busy=false;files.disabled=directory.disabled=title.input.disabled=false;if(d.isConnected)d.querySelector('.dialog-head button').disabled=false}
 })};
}
export function galleryEntries(folder){
 const bucket=state.db.storage.from(GALLERY_BUCKET);
 return folder.media_paths.map((path,i)=>{let cached=null,expires=0;return {path,alt:folder.file_names[i]||'Фото '+(i+1),filename:(folder.file_names[i]||'Фото '+(i+1)).split('/').at(-1),setSigned(url){cached=url;expires=Date.now()+25*60000},async resolve(){if(cached&&Date.now()<expires)return cached;const {data,error}=await bucket.createSignedUrl(path,1800);if(error||!data?.signedUrl)throw Error('Не удалось открыть фото');cached=data.signedUrl;expires=Date.now()+25*60000;return cached}}})
}
export function renderGallery(folder,post,target,initialPath=null){
 const entries=galleryEntries(folder),pageSize=36,count=entries.length,maxPage=Math.max(1,Math.ceil(count/pageSize));let current=Math.max(0,Math.floor(entries.findIndex(x=>x.path===initialPath)/pageSize)),generation=0;
 const grid=el('div',{class:'gallery-grid'}),label=el('span',{class:'muted',role:'status'}),prev=btn('‹ Предыдущая',()=>show(current-1),'secondary'),next=btn('Следующая ›',()=>show(current+1),'secondary'),pager=el('div',{class:'gallery-pager'},prev,label,next);
 const onReply=post.status==='approved'?entry=>{if(!requireProfile())return;location.href=imageReplyUrl(post.id,entry.path,folder.id)}:null;
 const view=index=>imageViewer(entries,index,{onReply});
 async function show(page){current=Math.max(0,Math.min(maxPage-1,page));const version=++generation,start=current*pageSize,slice=entries.slice(start,start+pageSize);prev.disabled=current===0;next.disabled=current===maxPage-1;label.textContent='Страница '+(current+1)+' из '+maxPage+' · '+count+' фото';grid.replaceChildren(notice('Загрузка фотографий…'));
  try{const {data,error}=await state.db.storage.from(GALLERY_BUCKET).createSignedUrls(slice.map(e=>e.path),1800);if(error)throw error;if(version!==generation||!grid.isConnected)return;const byPath=new Map((data||[]).map(x=>[x.path,x]));grid.replaceChildren();for(const [i,entry] of slice.entries()){const signed=byPath.get(entry.path);if(signed?.signedUrl)entry.setSigned(signed.signedUrl);const tile=el('button',{class:'gallery-tile',type:'button',title:entry.alt,onclick:()=>view(start+i)},signed?.signedUrl?el('img',{src:signed.signedUrl,alt:entry.alt,loading:'lazy',decoding:'async'}):el('span',{class:'muted'},'Фото недоступно'),el('span',{class:'gallery-tile-number'},String(start+i+1)),el('span',{class:'gallery-tile-name'},entry.alt));grid.append(tile)}}
  catch(e){if(version===generation)grid.replaceChildren(notice(safeError(e),'error'),btn('Повторить',()=>show(current),'secondary'))}
 }
 target.append(pager,grid,el('div',{class:'gallery-bottom'},btn('К началу страницы',()=>pager.scrollIntoView({block:'start'}),'ghost',true)));show(current);const selected=entries.findIndex(x=>x.path===initialPath);if(selected>=0)view(selected);
}
