import {annualPost} from './yearly-content.js?v=107';
import {favoritePhoto,favoritePhotoStatus} from './profile-next.js?v=83';
import {uploadWithResume} from './resume-upload.js?v=82';
import {collabDialog,coauthorBlock} from './collab-media.js?v=91';
import {photoTagActions,selfTagButton,openPostFavorite,savedPosts,pollPanel,pollEditor,reactionBar,attachDraft,outline} from './community-next.js?v=83';
import {trustedPublisher,folderSummaries,folderLink,folderEditor,uploadFolderPlan,removeGalleryFiles,clearGalleryTransfers,imageReplyUrl,folderUrl,photoPath} from './gallery.js?v=83';
import {attachMentionPreview,closeMentionPreview} from './mention-preview.js?v=78';
import {renderProfile,topUsers,suggested,peopleDirectory,moderationDialog} from './social.js?v=100';
import {richEditor,formattedPost,postTokenRegex} from './rich-editor.js?v=112';
import {styleText} from './preferences.js?v=69';
import {albumEditor} from './media-editor.js?v=78';
import {$,el,btn,field,dialog,notice,empty,toast,working,state,init,subscribe,installHeader,updateHomeLink,openAccount,requireProfile,requireDB,rpc,query,dateText,statusBadge,profileLabel,avatar,getProfiles,mediaGrid,loadNews,safeError,copyLink,openReport,getStats,resolveSignedMedia,enterToSend,glyph,iconAction,editTextDialog,attachContext,copyText} from './common.js?v=79';
const feed=$('feed'),more=$('more'),sort=$('sort'),search=$('feed-search'),info=$('filter-info');
const params=new URLSearchParams(location.search);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let onlyPost=uuid.test(params.get('post')||'')?params.get('post'):null,onlyProfile=uuid.test(params.get('profile')||'')?params.get('profile'):null;
let ownMode=params.get('me')==='1',community=['posts','likes','members','subscriptions'].includes(params.get('community'))?params.get('community'):null,people=['friends','followers','following','likes'].includes(params.get('people'))?params.get('people'):null;
let cursor=0,generation=0,searchTimer,loading=false,renderedFeedKey=null;
function feedKey(){return JSON.stringify([onlyPost,ownMode?'me':onlyProfile,community,people,sort.value,search.value.trim(),state.user?.id||null,state.profile?.id||null,state.profile?.role,state.profile?.verified,state.profile?.legend,state.profile?.restricted,state.terms,state.confirmed,state.admin,state.staff,state.error])}
const limit=15;
const escapeLike=s=>s.replace(/[\\%_]/g,'\\$&');
function filterBy(tag){community=people=null;ownMode=false;onlyPost=null;onlyProfile=null;sort.value='new';search.value=tag;history.replaceState(null,'','saddit.html');updateHomeLink();loadFeed(true)}
function urlFor(post,comment){const u=new URL('saddit.html',location.href);u.searchParams.set('post',post);if(comment)u.hash='comment-'+comment;return u.href}
function richText(text,profiles={},allowLinks=true){
 const n=el('span',{class:'item-text'}),re=postTokenRegex();
 let last=0;
 for(const m of String(text||'').matchAll(re)){
  n.append(document.createTextNode(text.slice(last,m.index)));const token=m[0];last=m.index+token.length;
  if(token.startsWith('#'))n.append(attachMentionPreview(el('button',{class:'textlink',type:'button',onclick:()=>filterBy(token)},token),'tag',token));
  else if(token.startsWith('@')){
   const p=Object.values(profiles).find(p=>p.nickname.toLowerCase()===token.slice(1).toLowerCase()&&(p.verified||!!state.user));
   if(p)n.append(attachMentionPreview(el('a',{class:'textlink',href:'saddit.html?profile='+encodeURIComponent(p.id)},token),'profile',p.id));else n.append(el('span',{class:'muted post-inactive-mention'},token))
  }else if(token.toLowerCase().startsWith('post:')){const id=token.slice(5);n.append(attachMentionPreview(el('a',{class:'textlink',href:urlFor(id)},'↗ Пост'),'post',id))}
  else{try{const u=new URL(token),ownPage=new URL('saddit.html',location.href),postId=u.searchParams.get('post'),profileId=u.searchParams.get('profile');
   if(u.origin===ownPage.origin&&u.pathname===ownPage.pathname&&uuid.test(postId||'')){n.append(attachMentionPreview(el('a',{class:'textlink',href:u.href},'↗ Пост'),'post',postId))}
   else if(u.origin===ownPage.origin&&u.pathname===ownPage.pathname&&uuid.test(profileId||'')){n.append(attachMentionPreview(el('a',{class:'textlink',href:u.href},'↗ Профиль'),'profile',profileId))}
   else if(!allowLinks)n.append(el('span',{},token));
   else n.append(el('a',{class:'textlink',href:u.href,target:'_blank',rel:'nofollow ugc noopener noreferrer'},token))
  }catch{n.append(token)}}
 }
 n.append(document.createTextNode(String(text||'').slice(last)));return n
}
async function lookupMentionNames(names,base={}){
 const unique=[...new Set(names.map(n=>n.toLowerCase()))].slice(0,30).filter(name=>!Object.values(base).some(p=>p.nickname.toLowerCase()===name&&(p.verified||!!state.user)));
 if(unique.length){try{const rows=await rpc('find_mention_profiles',{p_names:unique});for(const p of rows||[])base[p.id]=p}catch{
  // Compatibility with a temporarily stale backend schema cache.
  await Promise.all(unique.map(async name=>{let q=state.db.from('profiles').select('id,nickname,verified').ilike('nickname',escapeLike(name)).limit(3);if(!state.user)q=q.eq('verified',true);const {data}=await query(q);for(const p of data||[])base[p.id]=p}))
 }}return base
}
async function mentionProfiles(texts,base={}){
 const names=texts.flatMap(s=>[...String(s||'').matchAll(postTokenRegex())].map(m=>m[0]).filter(t=>t.startsWith('@')).map(t=>t.slice(1)));
 return lookupMentionNames(names,base)
}
function textComposer({placeholder,label,onSend,max=2000}){
 const canPhoto=!!(state.profile?.verified&&state.profile?.legend&&!state.profile?.restricted),input=field(label,'textarea',{required:!canPhoto,maxlength:max,placeholder});
 const send=el('button',{type:'submit',class:'btn primary'},'Отправить'),files=el('input',{type:'file',multiple:true,accept:'image/jpeg,image/png,image/webp,image/gif',class:'visually-hidden',id:'comment-file-'+crypto.randomUUID()}),chosen=el('span',{class:'muted smalltext'},'');
 files.onchange=()=>{try{checkPhotos([...files.files]);chosen.textContent=files.files.length?files.files.length+' фото':''}catch(e){files.value='';chosen.textContent='';toast(e.message,'error')}};
 const picker=canPhoto?el('div',{class:'row comment-file-row'},el('label',{class:'btn ghost small comment-attach',for:files.id,title:'Добавить до 5 фото'},glyph('image'),'Фото'),files,chosen):null;
 const f=el('form',{class:'form-grid comment-composer'},input.row,el('div',{class:'row spread'},picker,send));
 f.addEventListener('submit',e=>{e.preventDefault();working(send,async()=>{if(!requireProfile())return;const text=input.input.value.trim(),photos=canPhoto?[...files.files]:[];checkPhotos(photos);if(!text&&!photos.length)throw Error('Напиши комментарий или добавь фото');await onSend(text,photos);input.input.value='';files.value='';chosen.textContent=''})});
 enterToSend(input.input,f,send);return f
}
function checkPhotos(photos){if(photos.length>5)throw Error('До 5 фотографий');for(const file of photos)if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||file.size>15728640||file.size<1)throw Error('Фото должно быть в формате JPG, PNG, GIF или WebP, до 15 МБ')}
async function sendComment(post,parent,text,photos,reply=null){const created=[];try{for(const file of photos){const path=state.user.id+'/'+crypto.randomUUID()+'.'+mimeExt[file.type];const {error}=await state.db.storage.from('memories').upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;created.push(path)}await rpc('add_comment_media_v2',{p_post:post,p_parent:parent,p_body:text,p_media:created,p_reply_path:reply?.path||null,p_reply_folder:reply?.folder||null});updateStats(true)}catch(e){if(created.length)await state.db.storage.from('memories').remove(created);throw e}}
async function likedSet(table,col,ids){
 if(!state.profile||!ids.length)return new Set();
 try{const {data}=await query(state.db.from(table).select(col).eq('user_id',state.profile.id).in(col,ids));return new Set(data.map(r=>r[col]))}catch{return new Set()}
}
function likeButton(kind,id,count,liked){
 const b=iconAction('heart','Нравится',()=>working(b,async()=>{if(!requireProfile())return;const n=await rpc('toggle_like',{p_kind:kind,p_id:id});liked=!liked;b.classList.toggle('active',liked);b.setAttribute('aria-pressed',String(liked));b.querySelector('.action-count').textContent=n;updateStats(true)}),count,liked);b.classList.add('like');b.setAttribute('aria-pressed',String(liked));return b
}
async function commentsPanel(post,target,folders=[]){
 const commentList=el('div',{class:'stack discussion-list'},notice('Загрузка…')),opened=new Set(),shownPhotos=new Set();let gen=0,replyTarget=null;
 const requestedPath=params.get('replyPhoto'),requestedFolder=params.get('replyFolder');
 if(onlyPost===post.id&&requestedPath&&photoPath.test(requestedPath)){if(!requestedFolder&&post.media_paths?.includes(requestedPath))replyTarget={path:requestedPath,folder:null,label:'Скриншот '+(post.media_paths.indexOf(requestedPath)+1)};else if(uuid.test(requestedFolder||'')){try{const {data:f}=await query(state.db.from('post_folders').select('id,title,media_paths,file_names').eq('id',requestedFolder).eq('post_id',post.id).maybeSingle());const i=f?.media_paths.indexOf(requestedPath)??-1;if(i>=0)replyTarget={path:requestedPath,folder:f.id,label:f.file_names[i]||'Фото '+(i+1)}}catch{}}}
 const replyBanner=el('div',{class:'image-reply-banner',hidden:!replyTarget});
 if(replyTarget)replyBanner.append(glyph('image'),el('span',{},'Ответ на изображение: ',el('strong',{},replyTarget.label)),btn('✕',()=>{replyTarget=null;replyBanner.hidden=true;const u=new URL(location.href);params.delete('replyPhoto');params.delete('replyFolder');u.searchParams.delete('replyPhoto');u.searchParams.delete('replyFolder');history.replaceState(null,'',u.href)},'ghost',true));
 target.replaceChildren(el('div',{class:'discussion-title'},el('h3',{},'Обсуждение'),el('button',{type:'button',class:'btn ghost small',onclick:()=>{target.hidden=true;target.previousElementSibling?.querySelector('.comment-btn')?.setAttribute('aria-expanded','false')}},'Свернуть')),commentList);
 const refresh=async()=>{
  const version=++gen;
  try{
   const {data:comments}=await query(state.db.from('comments').select('*').eq('post_id',post.id).order('created_at',{ascending:true}).limit(1000));
   let profiles=await getProfiles(comments.map(c=>c.author_id));profiles=await mentionProfiles(comments.map(c=>c.body),profiles);
   const likes=await likedSet('comment_likes','comment_id',comments.map(c=>c.id));
   if(version!==gen||!target.isConnected)return;
   const byId=new Map(comments.map(c=>[c.id,c])),anchor=location.hash.startsWith('#comment-')?location.hash.slice(9):null;let current=byId.get(anchor);while(current?.parent_id&&!opened.has(current.parent_id)){opened.add(current.parent_id);current=byId.get(current.parent_id)}
   commentList.replaceChildren();
   const children=new Map();for(const c of comments){const k=c.parent_id||null;const a=children.get(k)||[];a.push(c);children.set(k,a)}
   const card=(c,seen=new Set())=>{
    if(seen.has(c.id))return el('div');const next=new Set([...seen,c.id]),p=profiles[c.author_id];
    const box=el('div',{class:'comment comment-v53',id:'comment-'+c.id},el('div',{class:'comment-meta'},avatar(p),el('div',{},profileLabel(p),el('small',{class:'muted'},dateText(c.created_at)+(c.edited_at?' · ред.':'')))),c.body?styleText(el('div',{class:'comment-body'},richText(c.body,profiles,false)),p?.appearance,'comment'):null);
    if(c.reply_image_path){let href,label='Ответ на изображение';if(c.reply_folder_id){const folder=folders.find(f=>f.id===c.reply_folder_id);if(folder){href=folderUrl(c.reply_folder_id,c.reply_image_path);label='Ответ на фото · '+folder.title}}else{const i=post.media_paths?.indexOf(c.reply_image_path)??-1;if(i>=0){const u=new URL(urlFor(post.id));u.searchParams.set('photo',c.reply_image_path);href=u.href;label='Ответ на скриншот '+(i+1)}}
     const quote=href?el('a',{class:'image-reply-quote',href},glyph('image'),label,' ↗'):el('span',{class:'image-reply-quote muted'},glyph('image'),'Изображение удалено');box.insertBefore(quote,box.children[1]||null)}
    if(c.media_paths?.length){const pics=el('div',{class:'comment-pictures',hidden:!shownPhotos.has(c.id)}),toggleLabel=el('span',{},(shownPhotos.has(c.id)?'Скрыть':'Показать')+' фото ('+c.media_paths.length+')'),toggle=btn(toggleLabel,async()=>{if(!pics.hidden){pics.hidden=true;shownPhotos.delete(c.id);toggleLabel.textContent='Показать фото ('+c.media_paths.length+')';toggle.setAttribute('aria-expanded','false');return}pics.hidden=false;shownPhotos.add(c.id);toggleLabel.textContent='Скрыть фото ('+c.media_paths.length+')';toggle.setAttribute('aria-expanded','true');if(!pics.childNodes.length){pics.append(notice('Загрузка…'));try{pics.replaceChildren(await mediaGrid(c.media_paths))}catch(e){pics.replaceChildren(notice(safeError(e),'error'))}}},'ghost',true);toggle.prepend(glyph('image'));toggle.classList.add('comment-photo-toggle');toggle.setAttribute('aria-expanded',String(!pics.hidden));box.append(toggle,pics);if(shownPhotos.has(c.id))mediaGrid(c.media_paths).then(grid=>pics.append(grid)).catch(()=>{})}
    const actions=el('div',{class:'comment-actions'},likeButton('comment',c.id,c.like_count,likes.has(c.id)),reactionBar('comment',c.id));
    if(c.depth<8)actions.append(btn('Ответить',()=>{if(!requireProfile())return;const old=box.querySelector(':scope > .replybox');if(old){old.remove();return}const reply=el('div',{class:'replybox'},textComposer({label:'Ответ на комментарий',placeholder:'Напиши ответ…',onSend:async(text,photos)=>{await sendComment(post.id,c.id,text,photos);opened.add(c.id);await refresh()}}),btn('Отмена',()=>reply.remove(),'ghost',true));box.insertBefore(reply,actions.nextSibling)},'ghost',true));
    if(state.profile?.id===c.author_id)actions.append(iconAction('edit','Редактировать комментарий',()=>editTextDialog('Редактировать комментарий',c.body,async text=>{await rpc('edit_comment',{p_id:c.id,p_body:text});await refresh()},{allowEmpty:!!c.media_paths?.length})));
    actions.append(iconAction('link','Ссылка на комментарий',()=>copyLink(urlFor(post.id,c.id))));if(state.profile&&state.profile.id!==c.author_id)actions.append(iconAction('flag','Пожаловаться',()=>openReport('Жалоба на комментарий к '+post.title,c.id)));
    if(state.staff){const remove=iconAction('trash','Удалить ветку',()=>working(remove,async()=>{const reason=prompt('Причина удаления комментария и ответов');if(!reason||reason.trim().length<3)return;await rpc('moderate_comment',{p_id:c.id,p_reason:reason});await refresh();updateStats(true)}));remove.classList.add('danger-text');actions.append(remove)}
    box.append(actions);const replies=children.get(c.id)||[];if(replies.length){const branch=el('div',{class:'comment-branch',hidden:!opened.has(c.id)}),render=()=>{branch.replaceChildren(...replies.map(child=>card(child,next)))},toggle=btn(opened.has(c.id)?'Скрыть ответы':'Показать ответы ('+replies.length+')',()=>{if(branch.hidden){opened.add(c.id);branch.hidden=false;render();toggle.textContent='Скрыть ответы'}else{opened.delete(c.id);branch.hidden=true;branch.replaceChildren();toggle.textContent='Показать ответы ('+replies.length+')'}toggle.setAttribute('aria-expanded',String(!branch.hidden))},'ghost',true);toggle.classList.add('replies-toggle');toggle.setAttribute('aria-expanded',String(!branch.hidden));if(!branch.hidden)render();box.append(toggle,branch)}return attachContext(box,()=>[...(c.body?[['Скопировать текст','copy',()=>copyText(c.body)]]:[]),['Скопировать ссылку','link',()=>copyLink(urlFor(post.id,c.id))]])
   };
   if(!comments.length)commentList.append(empty('Будь первым, кто оставит комментарий'));
   for(const c of children.get(null)||[])commentList.append(card(c));
   const b=target.parentElement?.querySelector('.comment-btn .action-count');if(b)b.textContent=comments.length>=1000?post.comment_count:comments.length;
   if(anchor)requestAnimationFrame(()=>document.getElementById('comment-'+anchor)?.scrollIntoView({block:'center'}));
  }catch(e){commentList.replaceChildren(notice(safeError(e),'error'))}
 };
 const add=textComposer({label:'Новый комментарий',placeholder:'Напиши комментарий…',onSend:async(text,photos)=>{await sendComment(post.id,null,text,photos,replyTarget);replyTarget=null;replyBanner.hidden=true;const u=new URL(location.href);params.delete('replyPhoto');params.delete('replyFolder');u.searchParams.delete('replyPhoto');u.searchParams.delete('replyFolder');history.replaceState(null,'',u.href);await refresh()}});
 if(state.profile)target.append(replyBanner,add);else target.append(btn('Войти, чтобы комментировать',openAccount,'primary'));
 await refresh();if(replyTarget)requestAnimationFrame(()=>replyBanner.scrollIntoView({block:'center',behavior:document.documentElement.dataset.performance==='low'?'instant':'smooth'}))
}
function postCopyText(post){const body=String(post.body||'').replace(/\[\[(?:photo|video):(\d+):[^\]]+\]\]/g,'').replace(/\[\[shot:(\d+)\]\]/g,'[Фото $1]').replace(/\[\[folder:[^\]]+\]\]/g,'[Папка фотографий]').trim();return [post.title,body].filter(Boolean).join('\n\n')}
function postCopyActions(post){return [['Скопировать текст','copy',()=>copyText(postCopyText(post))],['Скопировать ссылку','link',()=>copyLink(urlFor(post.id))]]}
function excerpt(body){return String(body||'').replace(/\[\[(?:photo:[^\]]+|video:[^\]]+|shot:\d+|folder:[^\]]+)\]\]/g,'').replace(/\s*\n\s*/g,'\n').trim().slice(0,800)}
function repostButton(post,reposted){
 const b=iconAction('share','Поделиться или сделать репост',async()=>{const {body,close}=dialog('Поделиться'),recipients=el('div',{class:'share-recipients'}),link=el('button',{class:'share-person',type:'button',onclick:()=>copyLink(urlFor(post.id))},el('span',{class:'share-avatar share-copy'},'＋'),el('span',{},'Скопировать ссылку'));
 body.append(el('div',{class:'share-post-preview'},el('span',{class:'eyebrow'},'SADDIT · ПУБЛИКАЦИЯ'),el('strong',{},post.title)),el('h3',{},'Отправить в мессенджер'),recipients);recipients.append(link);
 if(state.profile){const uid=state.profile.id;try{const {data:recent}=await query(state.db.from('messages').select('sender_id,recipient_id,created_at').is('deleted_at',null).or('sender_id.eq.'+uid+',recipient_id.eq.'+uid).order('created_at',{ascending:false}).limit(150)),ids=[...new Set(recent.map(m=>m.sender_id===uid?m.recipient_id:m.sender_id))].filter(id=>id!==uid).slice(0,30),people=await getProfiles(ids);
 if(state.profile?.id===uid&&recipients.isConnected)for(const id of ids){const p=people[id];if(!p||p.restricted)continue;const tile=el('button',{type:'button',class:'share-person',title:p.nickname,onclick:()=>{try{sessionStorage.setItem('sandpex-repost-draft:'+uid+':'+id,'Репост публикации SandPex\npost:'+post.id)}catch{}location.href='messages.html?peer='+id+'&share='+post.id}},avatar(p),el('span',{},p.nickname));recipients.append(tile)}
 }catch{}const rep=btn(reposted?'Отменить репост':'Репост в мой профиль',()=>working(rep,async()=>{if(!requireProfile())return;const result=await rpc('toggle_repost',{p_post:post.id});reposted=result.active;b.classList.toggle('active',reposted);b.querySelector('.action-count').textContent=result.count;post.repost_count=result.count;close();toast(reposted?'Репост добавлен в твой профиль':'Репост отменён')}),'secondary');body.append(rep)}
 },post.repost_count||0,reposted);return b
}
async function moderatePostHere(post){
 if(!state.staff)return;const {body,close}=dialog('Модерация публикации'),who=(await getProfiles([post.author_id]))[post.author_id],reason=field('Причина / комментарий','textarea',{maxlength:1000,placeholder:'Укажите причину решения'}),actions=el('div',{class:'stack'});
 body.append(el('div',{class:'share-post-preview'},profileLabel(who),el('strong',{},post.title),statusBadge(post.status)),reason.row,actions);
 const apply=(label,fn,style='secondary')=>{const b=btn(label,()=>working(b,async()=>{if(!state.staff)throw Error('Недостаточно прав');await fn();close();window.dispatchEvent(new Event('sandpex:moderated'));toast('Решение сохранено')}),style);actions.append(b)};
 if(post.status==='pending'){apply('Одобрить',()=>rpc('review_post',{p_id:post.id,p_approve:true,p_reason:reason.input.value}),'primary');apply('Отказать',()=>rpc('review_post',{p_id:post.id,p_approve:false,p_reason:reason.input.value}),'danger')}
 if(post.status==='approved'){apply(post.pinned?'Открепить публикацию':'Закрепить публикацию',()=>rpc('set_post_pin',{p_id:post.id,p_pinned:!post.pinned}));apply('Скрыть публикацию',()=>{if(reason.input.value.trim().length<3)throw Error('Укажите причину (от 3 символов)');return rpc('moderate_post',{p_id:post.id,p_reason:reason.input.value})},'danger');try{const {data:rev}=await query(state.db.from('post_revisions').select('*').eq('post_id',post.id).eq('status','pending').maybeSingle());if(rev&&actions.isConnected){const grid=await mediaGrid(rev.media_paths,{sizes:rev.media_sizes});body.insertBefore(el('section',{class:'panel stack'},el('h3',{},'Предложенные правки'),el('strong',{},rev.title),formattedPost(rev,t=>document.createTextNode(t),grid,[]),grid),reason.row);apply('Одобрить правки',()=>rpc('review_post_revision',{p_id:post.id,p_approve:true,p_reason:reason.input.value,p_updated_at:rev.updated_at}),'primary');apply('Отклонить правки',()=>rpc('review_post_revision',{p_id:post.id,p_approve:false,p_reason:reason.input.value,p_updated_at:rev.updated_at}),'danger')}}catch{}}
 if(who)actions.append(btn('Модерация аккаунта',()=>{close();moderationDialog(who,()=>loadFeed(true))},'secondary'))
}
function postMenu(post){const choices=[];const item=(icon,label,fn,danger=false)=>{const b=el('button',{type:'button',class:'post-menu-item'+(danger?' danger-text':''),onclick:()=>{menu.open=false;working(b,fn)}},glyph(icon),label);choices.push(b)};
 for(const [label,icon,action] of postCopyActions(post))item(icon,label,action);
 if(post.status==='approved'&&state.profile)item('heart','В избранное',()=>openPostFavorite(post));
 if(state.staff)item('flag','Модерация',()=>moderatePostHere(post));
 if(state.profile?.id===post.author_id){item('edit','Редактировать',()=>editPost(post));item('trash','Удалить пост',async()=>{if(confirm('Удалить пост из общей ленты?')){await rpc('delete_own_post',{p_id:post.id});if(onlyPost===post.id){onlyPost=null;history.replaceState(null,'','saddit.html');updateHomeLink()}await loadFeed(true);updateStats(true);toast('Пост удалён')}},true)}else if(state.profile)item('flag','Пожаловаться',()=>openReport('Жалоба на пост: '+post.title,post.id));
 if(!choices.length)return null;const menu=el('details',{class:'post-menu'},el('summary',{class:'action-icon',title:'Действия с постом','aria-label':'Действия с постом'},glyph('dots')),el('div',{class:'post-menu-popover'},choices));return menu
}
document.addEventListener('pointerdown',e=>{document.querySelectorAll('.post-menu[open]').forEach(m=>{if(!m.contains(e.target))m.open=false})});
async function card(post,profiles,liked,reposted,folders=[],revision=null){
 const p=profiles[post.author_id],full=onlyPost===post.id;
 const header=el('div',{class:'post-head'},avatar(p),el('div',{class:'post-meta'},profileLabel(p),el('div',{class:'muted smalltext'},dateText(post.created_at)+(post.edited_at?' · ред.':''))),post.pinned?el('span',{class:'post-pin-indicator',title:'Закреплённый пост'},glyph('pin')):null,post.status!=='approved'?statusBadge(post.status):null,postMenu(post));
 const n=el('article',{class:'post-card '+(full?'post-full':'post-preview'),id:'post-'+post.id},onlyProfile&&post.author_id!==onlyProfile?el('div',{class:'repost-label'},glyph('share'),'Репост'):null,header,el('h2',{},full?post.title:el('a',{href:urlFor(post.id),class:'post-title-link'},post.title)));
 if(full){const coauthorSlot=el('div',{class:'profile-supplement'});n.append(coauthorSlot);coauthorBlock(post).then(x=>{if(x)coauthorSlot.append(x)}).catch(()=>{});const toc=outline(post);if(toc)n.append(toc);const grid=await mediaGrid(post.media_paths,{sizes:post.media_sizes,onFavorite:state.profile&&post.status==='approved'?entry=>favoritePhoto(post,entry.path,'memories'):null,isFavorite:state.profile&&post.status==='approved'?entry=>favoritePhotoStatus(post,entry.path,'memories'):null,...photoTagActions(post),onReply:post.status==='approved'?entry=>{if(requireProfile())location.href=imageReplyUrl(post.id,entry.path)}:null});if(post.body)n.append(formattedPost(post,txt=>richText(txt,profiles),grid,folders));if(grid.children.length)n.append(grid);
  const desired=params.get('photo'),i=post.media_paths?.indexOf(desired)??-1;if(i>=0)setTimeout(()=>n.querySelector('[data-media-index="'+(i+1)+'"] .media-zoom')?.click(),150);
 }
 else{const text=excerpt(post.body);n.append(el('a',{class:'post-excerpt',href:urlFor(post.id)},text||'Вложения к посту'));if(post.media_paths?.length)n.append(el('a',{class:'post-media-hint',href:urlFor(post.id)},glyph('image'),post.media_paths.length+' влож.'));n.append(el('a',{class:'post-open textlink',href:urlFor(post.id)},'Читать полностью'))}
 if(full){const pollSlot=el('div',{class:'profile-supplement'});n.append(pollSlot);pollPanel(post).then(x=>{if(x)pollSlot.append(x)}).catch(()=>{})}
 if(folders.length)n.append(el('section',{class:'post-folders'},...folders.map(folderLink)));
 if(revision)n.append(notice(revision.status==='pending'?'Правки ожидают проверки. Опубликованная версия сохранена.':'Правки отклонены. Опубликованная версия не изменена.'+(revision.reason?' Причина: '+revision.reason:'')));
 if(post.status==='approved'){
  const discussion=el('section',{class:'post-discussion',hidden:true}),comment=iconAction('chat','Обсуждение',()=>{if(!discussion.hidden){discussion.hidden=true;comment.setAttribute('aria-expanded','false');return}discussion.hidden=false;comment.setAttribute('aria-expanded','true');commentsPanel(post,discussion,folders)},post.comment_count||0);comment.classList.add('comment-btn');comment.setAttribute('aria-expanded','false');
  n.append(el('div',{class:'post-actions'},likeButton('post',post.id,post.like_count,liked),repostButton(post,reposted),comment,selfTagButton(post)),discussion);
  if(full&&(location.hash.startsWith('#comment-')||location.hash==='#discussion'||params.has('replyPhoto'))){discussion.hidden=false;comment.setAttribute('aria-expanded','true');setTimeout(()=>commentsPanel(post,discussion,folders),0)}
 }else n.append(post.reason?notice('Решение модерации: '+post.reason,'error'):notice('В рассмотрении. Пост виден только автору и модерации.','error'));
 return attachContext(n,()=>postCopyActions(post))
}
async function updateStats(force=false){if(!state.db)return;topUsers($('top-users'));try{const stats=await getStats(force);$('history-count').textContent=stats.posts??0;$('members-count').textContent=stats.profiles??0;const r=$('reputation-count'),f=$('followers-count');if(r)r.textContent=stats.reputation??0;if(f)f.textContent=stats.followers??0}catch{}}
async function loadFeed(reset=false){
 const key=feedKey(),retain=reset&&renderedFeedKey===key&&!!feed.querySelector('article.post-card');
 if(reset){closeMentionPreview();generation++;cursor=0;loading=false;if(!retain){renderedFeedKey=null;feed.replaceChildren()}}
 if(loading)return;loading=true;const m=generation;
 more.hidden=true;
 if(!state.db){feed.replaceChildren(empty('Не удалось подключиться к Saddit.'));loading=false;return}
 try{
  info.replaceChildren();const directoryMode=!!people||!!(community&&community!=='posts');search.hidden=directoryMode;sort.hidden=directoryMode;document.querySelector('.feed-head h2').textContent=directoryMode?(people?'Профиль':'Сообщество'):'Все посты';
  if(community&&community!=='posts'){feed.replaceChildren(peopleDirectory(community));return}
  if(ownMode){
   onlyProfile=null;
   if(state.error&&!state.profile){info.append(notice('Не удалось загрузить профиль. Повторяем подключение.'),btn('Повторить',()=>location.reload()));feed.replaceChildren();return}if(!state.user||!state.profile){info.append(el('section',{class:'panel profile-panel'},el('h2',{},'Мой профиль'),btn(state.user?'Создать профиль':'Войти',openAccount,'primary'),btn('Все посты',()=>filterBy(''),'ghost')));feed.replaceChildren();return}
   onlyProfile=state.profile.id;
   const panel=await renderProfile(state.profile,true,()=>loadFeed(true));if(m!==generation)return;info.append(panel,el('div',{class:'profile-feed-nav'},btn('Все посты',()=>filterBy(''),'ghost',true)));if(people){feed.replaceChildren(peopleDirectory(people,state.profile));return}
  }else if(onlyProfile){
   const {data:p}=await query(state.db.from('profiles').select('*').eq('id',onlyProfile).maybeSingle());
   if(m!==generation)return;
   if(!p||(!state.user&&!p.verified)){feed.replaceChildren(empty('Профиль не найден.'));return}
   const panel=await renderProfile(p,p.id===state.profile?.id,()=>loadFeed(true));if(m!==generation)return;info.append(panel,el('div',{class:'profile-feed-nav'},btn('Все посты',()=>filterBy(''),'ghost',true)));if(people){feed.replaceChildren(peopleDirectory(people,p));return}
  }
  if(onlyPost)info.append(el('div',{class:'row'},btn('← Все посты',()=>filterBy(''),'ghost'),el('span',{class:'tag rose'},'Прямая ссылка на пост')));
  const mine=sort.value==='mine';
  if(mine&&!state.profile){feed.replaceChildren(empty('Войдите, чтобы просмотреть свои заявки.'));loading=false;return}
  const text=search.value.trim();
  let repostIds=[];if(onlyProfile&&!mine){const {data}=await query(state.db.from('post_reposts').select('post_id').eq('user_id',onlyProfile).order('created_at',{ascending:false}).limit(100));if(m!==generation)return;repostIds=data.map(r=>r.post_id)}
  const base=()=>{
   let q=state.db.from('posts').select(onlyPost?'*':'id,author_id,title,body,media_paths,status,reason,pinned,created_at,edited_at,like_count,repost_count,comment_count').neq('reason','Удалено автором');
   if(onlyPost)return q.eq('id',onlyPost);
   q=mine?q.eq('author_id',state.profile.id):q.eq('status','approved');
   if(onlyProfile)q=repostIds.length?q.or('author_id.eq.'+onlyProfile+',id.in.('+repostIds.join(',')+')'):q.eq('author_id',onlyProfile);
   return q.order('pinned',{ascending:false}).order(sort.value==='popular'?'like_count':'created_at',{ascending:false}).order('id',{ascending:false})
  };
  if(reset&&!retain)feed.replaceChildren(el('div',{class:'feed-loading-shell','aria-label':'Загрузка публикаций'},el('div',{class:'skeleton-avatar'}),el('div',{class:'skeleton-copy'},el('span'),el('span'),el('span'))));
  let rows;
  if(text&&!onlyPost){
   const pat='%'+escapeLike(text)+'%';
   const [a,b]=await Promise.all([query(base().ilike('title',pat).range(cursor,cursor+limit-1)),query(base().ilike('body',pat).range(cursor,cursor+limit-1))]);
   rows=[...new Map([...a.data,...b.data].map(p=>[p.id,p])).values()];
   rows.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||(sort.value==='popular'?b.like_count-a.like_count:new Date(b.created_at)-new Date(a.created_at)));
  }else rows=(await query(onlyPost?base().limit(1):base().range(cursor,cursor+limit-1))).data;
  if(m!==generation)return;
  // Never paint raw, partially assembled post text. Keep the existing complete
  // card on a same-context refresh, or the neutral loading shell on navigation.
  if(!rows.length&&cursor===0){feed.replaceChildren(empty(onlyPost?'Пост не найден или ещё не опубликован.':mine?'У вас пока нет публикаций и заявок.':text?'По запросу ничего не найдено.':'Пока нет опубликованных постов.'));renderedFeedKey=key;return}
  const ids=rows.map(p=>p.id),own=state.profile?rows.filter(p=>p.author_id===state.profile.id).map(p=>p.id):[];
  // Independent queries share a round trip instead of waiting one after another.
  const [authors,mentions,likes,reposted,folders,revisionResult]=await Promise.all([
   getProfiles(rows.map(p=>p.author_id)),onlyPost?mentionProfiles(rows.map(p=>p.body)):Promise.resolve({}),
   likedSet('post_likes','post_id',ids),likedSet('post_reposts','post_id',ids),folderSummaries(ids).catch(error=>{console.warn('Saddit: folders unavailable; posts remain visible',error);return {}}),
   own.length?query(state.db.from('post_revisions').select('post_id,status,reason').in('post_id',own)):Promise.resolve({data:[]})
  ]);
  if(m!==generation)return;
  const profiles={...mentions,...authors},revisionById=new Map((revisionResult.data||[]).map(r=>[r.post_id,r]));
  const cards=await Promise.all(rows.map(post=>card(post,profiles,likes.has(post.id),reposted.has(post.id),folders[post.id],revisionById.get(post.id))));if(m!==generation)return;if(reset){feed.replaceChildren(...cards);renderedFeedKey=key}else{for(const item of cards)if(!document.getElementById(item.id))feed.append(item)}
  cursor+=limit;more.hidden=!!onlyPost||rows.length<limit;

 }catch(e){console.error('Saddit feed load failed',e);if(m===generation){renderedFeedKey=null;feed.replaceChildren(notice(safeError(e),'error'))}}
 finally{if(m===generation)loading=false}
}
const mimeExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov','video/x-msvideo':'avi'};
const extMime=Object.fromEntries(Object.entries(mimeExt).map(([k,v])=>[v,k]));
async function setupLimit(album,label){try{const max=Number(await rpc('memory_limit'));if(max>0){album.setVideoLimit(max);label.textContent=((state.admin||state.profile?.role==='admin')?'ADMIN: без ограничения количества вложений. Фото до 15 МБ, видео до ':'До 15 фото (15 МБ каждое) и 2 видео (')+Math.floor(max/1048576)+((state.admin||state.profile?.role==='admin')?' МБ.':' МБ каждое).')+(max<209715200?' Лимит видео зависит от тарифа хранилища.':'')}}catch{label.textContent=(state.admin||state.profile?.role==='admin')?'ADMIN: без ограничения количества, действуют лимиты хранилища.':'До 15 фото по 15 МБ и 2 видео по 25 МБ.'}}
async function existingMedia(paths,sizes={}){
 return Promise.all((paths||[]).map(async(path,i)=>{const url=await resolveSignedMedia('memories',path),ext=path.split('.').at(-1).toLowerCase();return {path,name:'Вложение '+(i+1)+'.'+ext,type:extMime[ext]||'image/jpeg',url,imageWidth:sizes?.[path]?.[0],imageHeight:sizes?.[path]?.[1]}}))
}
const albumUploadPaths=new WeakMap();
async function uploadAlbum(items,progress,created){const paths=[];for(const [i,item] of items.entries()){if(item.path){paths.push(item.path);continue}progress.textContent='Загрузка '+(i+1)+' из '+items.length+'…';const file=item.file,path=albumUploadPaths.get(file)||state.user.id+'/'+crypto.randomUUID()+'.'+mimeExt[item.type];albumUploadPaths.set(file,path);await uploadWithResume('memories',path,file,{contentType:item.type,cacheControl:'60',onProgress:(offset,total)=>{progress.textContent='Загрузка '+(i+1)+' / '+items.length+' · '+Math.floor(offset/total*100)+'%'}});albumUploadPaths.delete(file);created.push(path);paths.push(path)}return paths}
function matchPostEditorWidth(d){
 d.classList.add('post-editor-dialog');
 const measure=()=>{if(!feed.isConnected||!d.isConnected)return;let card=feed.querySelector('.post-card');const temporary=!card;if(!card){card=el('article',{class:'post-card',style:'position:absolute;visibility:hidden;pointer-events:none;inset:auto;'});feed.append(card)}const css=getComputedStyle(card),outer=temporary?feed.getBoundingClientRect().width:card.getBoundingClientRect().width,inner=outer-['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((sum,k)=>sum+(parseFloat(css[k])||0),0);if(temporary)card.remove();if(inner>0)d.style.setProperty('--post-content-width',inner+'px')};
 measure();const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;observer?.observe(feed);window.addEventListener('resize',measure,{passive:true});d.addEventListener('close',()=>{observer?.disconnect();window.removeEventListener('resize',measure)},{once:true})
}
function postForm(post=null,prefill=null){
 if(!requireProfile())return;
 const {body,dialog:d,close}=dialog(post?'Редактировать пост':'Новый пост'),title=field('Заголовок','input',{required:true,maxlength:160,placeholder:'Что ты помнишь о SandPex?',value:post?.title||prefill?.title||''}),text=richEditor(post?.body||prefill?.body||'',post?.formatting||[],{lookupMentions:names=>lookupMentionNames(names),renderPreviewText:(value,profiles)=>richText(value,profiles)});matchPostEditorWidth(d);
 const attach=field('Добавить фотографии и видео','input',{type:'file',multiple:true,accept:[...Object.keys(mimeExt),'.avi','video/avi','video/msvideo'].join(',')}),limitText=el('p',{class:'muted smalltext'},'Проверяем лимиты хранилища…'),album=albumEditor(attach.input,{unlimited:state.admin||state.profile?.role==='admin'}),progress=el('div',{class:'muted smalltext',role:'status'}),legend=trustedPublisher()&&post?.status!=='rejected'&&!(post?.status==='pending'&&post.reason),submit=el('button',{class:'btn primary',type:'submit'},post?'Сохранить изменения':legend?'Опубликовать':'Отправить на модерацию');
 const folders=legend?folderEditor(post):null,poll=pollEditor(post);
 if(folders)folders.onChange(text.bindFolders);else if(!post)text.bindFolders([]);
 attach.row.classList.add('photo-upload-drop');attach.row.append(el('small',{class:'upload-drop-hint'},'Можно перетащить файлы сюда'));
 const f=el('form',{class:'form-grid'},title.row,text.row,attach.row,limitText,album.element,folders?.element,poll.element,progress,submit);
 const evidence=new URLSearchParams(location.search).get('nickname');if(!post&&!prefill&&evidence)title.input.value='Первое появление '+evidence;
 const draft=!post?attachDraft(title.input,text,f):null;const stagedGalleryPaths=new Set();let publishedGallery=false;
 d.addEventListener('close',()=>{draft?.close();if(!publishedGallery&&stagedGalleryPaths.size){const paths=[...stagedGalleryPaths];clearGalleryTransfers(paths);removeGalleryFiles(paths)}},{once:true});
 if(!post)body.append(el('div',{class:'composer-tools composer-collab-tools'},el('button',{class:'composer-collab-card',type:'button',onclick:()=>collabDialog()},el('span',{class:'composer-collab-icon'},'✎'),el('span',{},el('strong',{},'Совместные черновики'),el('small',{},'Написать пост вместе · пригласить соавторов')),el('span',{},'›')),el('a',{class:'btn secondary small',href:'videos.html',target:'_blank',rel:'noopener'},'Видеоархив')));
 body.append(notice(legend?'Этот пост можно опубликовать сразу.':post?.status==='approved'?'Правки отправятся на проверку. Опубликованная версия останется в ленте.':'Новые публикации проходят модерацию. Не публикуй личные данные без разрешения.',legend?'':'error'),f);
 d.addEventListener('close',()=>{album.dispose();text.dispose()},{once:true});text.refreshMentions();setupLimit(album,limitText);
 let saving=false;const editorArea=text.row.querySelector('.rich-area');
 const fileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
 const nearUpload=e=>{const r=attach.row.getBoundingClientRect();return e.clientX>=r.left-24&&e.clientX<=r.right+24&&e.clientY>=r.top-65&&e.clientY<=r.bottom+65&&!editorArea.contains(e.target)};
 const collapseUpload=()=>attach.row.classList.remove('drop-expanded');
 d.addEventListener('dragover',e=>{if(!fileDrag(e))return;e.preventDefault();const near=!saving&&!attach.input.disabled&&nearUpload(e);attach.row.classList.toggle('drop-expanded',near);if(near)e.dataTransfer.dropEffect='copy'});
 d.addEventListener('dragleave',e=>{if(!d.contains(e.relatedTarget))collapseUpload()});
 d.addEventListener('drop',e=>{if(!fileDrag(e))return;e.preventDefault();const near=nearUpload(e);collapseUpload();if(saving||attach.input.disabled||!near)return;try{album.addFiles(e.dataTransfer.files)}catch(err){toast(err.message,'error')}});
 editorArea.addEventListener('drop',collapseUpload);d.addEventListener('dragend',collapseUpload);d.addEventListener('cancel',e=>{if(saving)e.preventDefault()});
 // Neither the album nor the folder editor may be saved before loading the existing data.
 if(post){submit.disabled=true;attach.input.disabled=true;editorArea.setAttribute('contenteditable','false');Promise.all([existingMedia(post.media_paths,post.media_sizes),folders?folders.load():folderSummaries([post.id]),poll.load()]).then(([items,loadedFolders])=>{if(!d.isConnected)return;album.setExisting(items);if(!folders)text.bindFolders(loadedFolders?.[post.id]||[]);if(/\[\[(?:photo|video):/.test(post.body||''))album.setMode('special');text.bindAlbum(album);submit.disabled=false;attach.input.disabled=false;editorArea.setAttribute('contenteditable','true')}).catch(err=>{progress.textContent=safeError(err);progress.classList.add('error')})}else{text.bindAlbum(album)}
 f.addEventListener('submit',e=>{e.preventDefault();working(submit,async()=>{
  if(!state.profile)throw Error('Сначала войди в аккаунт');const items=await album.files(),headline=title.input.value,plan=folders?.plan(),pollData=poll.value();let bodyText=text.input.value,format=text.runs();
  if(folders?.hasFolders()&&!bodyText.trim()&&!items.length){bodyText='Фотоархив';format=[]}
  if(pollData&&!bodyText.trim()&&!items.length)bodyText=pollData.question;
  if(!headline.trim()||(!bodyText.trim()&&!items.length))throw Error('Добавь текст, вложение или папку');
  const created=[],newGalleryFiles=[],controls=[...f.querySelectorAll('input,button,select,textarea')].map(n=>[n,n.disabled]);let paths,changed=false,saved;
  saving=true;f.setAttribute('aria-busy','true');for(const [n] of controls)n.disabled=true;editorArea.setAttribute('contenteditable','false');d.querySelector('.dialog-head button').disabled=true;
  try{
   paths=await uploadAlbum(items,progress,created);changed=!!post&&JSON.stringify(paths)!==JSON.stringify(post.media_paths||[]);
   const sizes=Object.fromEntries(items.flatMap((item,i)=>item.imageWidth>0&&item.imageHeight>0?[[paths[i],[item.imageWidth,item.imageHeight]]]:[]));
   const changes=plan?await uploadFolderPlan(plan,progress,newGalleryFiles):{};
   progress.textContent='Сохранение поста и папок…';
   if(post)saved=await rpc('edit_post_v7',{p_id:post.id,p_title:headline,p_body:bodyText,p_media:changed?paths:null,p_format:format,p_sizes:sizes,p_folders:changes,p_poll:pollData});
   else saved=await rpc('submit_post_v7',{p_title:headline,p_body:bodyText,p_media:paths,p_format:format,p_sizes:sizes,p_folders:changes,p_poll:pollData});
  }catch(err){
   if(created.length)try{await state.db.storage.from('memories').remove(created)}catch{}
   for(const path of newGalleryFiles)stagedGalleryPaths.add(path);
   progress.textContent='Не удалось сохранить пост. Выбранные файлы остались в редакторе.';throw err
  }finally{saving=false;f.removeAttribute('aria-busy');for(const [n,wasDisabled] of controls)n.disabled=wasDisabled;editorArea.setAttribute('contenteditable','true');if(d.isConnected)d.querySelector('.dialog-head button').disabled=false}
  // Only after the transaction succeeds can unreferenced storage objects be removed.
  if(post&&changed){const unused=(post.media_paths||[]).filter(path=>!paths.includes(path));if(unused.length)try{await state.db.storage.from('memories').remove(unused)}catch{}}
  if(saved.removed_gallery_paths?.length)await removeGalleryFiles(saved.removed_gallery_paths);
  const result=saved.status;publishedGallery=true;clearGalleryTransfers(newGalleryFiles);for(const path of newGalleryFiles)stagedGalleryPaths.delete(path);if(stagedGalleryPaths.size){const unused=[...stagedGalleryPaths];clearGalleryTransfers(unused);await removeGalleryFiles(unused)}draft?.finish();close();toast(result==='approved'?'Пост сохранён':result==='revision'?'Правки отправлены на проверку. Пост остался в ленте.':'Пост отправлен на модерацию');sort.value=result==='approved'||result==='revision'?'new':'mine';if(!post){onlyPost=null;onlyProfile=null;search.value=''}await loadFeed(true);updateStats(true)
 })});
}
async function editPost(post){const {data:latest}=await query(state.db.from('posts').select('*').eq('id',post.id).maybeSingle());if(!latest)throw Error('Пост недоступен');post=latest;let draft=null;if(post.status==='approved'){const {data}=await query(state.db.from('post_revisions').select('*').eq('post_id',post.id).maybeSingle());draft=data}postForm(draft?{...post,...draft,id:post.id,status:post.status,reason:post.reason}:post)}
function compose(){postForm()}
$('compose').onclick=compose;sort.onchange=()=>{community=people=null;onlyPost=null;if(!ownMode&&sort.value==='mine')onlyProfile=null;loadFeed(true)};
search.oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{community=people=null;onlyPost=null;loadFeed(true)},250)};
more.onclick=()=>loadFeed(false);
window.addEventListener('sandpex:moderated',()=>{loadFeed(true);updateStats(true)});
setInterval(()=>{if(!document.hidden&&state.ready)updateStats(false)},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.ready)updateStats(false)});
installHeader();let bookmarksRequested=params.get('bookmarks')==='1',composeRequested=new URLSearchParams(location.search).get('compose')==='1',draftRequested=new URLSearchParams(location.search).get('draft'),yearlyRequested=params.get('yearly');
 loadNews($('news-sidebar'));let lastFeedAuth=null,lastNewsAdmin=null;
subscribe(()=>{if(!state.ready)return;if(lastNewsAdmin!==state.admin){lastNewsAdmin=state.admin;loadNews($('news-sidebar'))}if(yearlyRequested&&state.profile&&state.terms&&state.confirmed){const year=Number(yearlyRequested);yearlyRequested=null;const url=new URL(location.href);url.searchParams.delete('yearly');history.replaceState(null,'',url);if(Number.isInteger(year)&&year>=2026)rpc('yearly_summary',{y:year}).then(data=>postForm(null,annualPost(data))).catch(e=>toast(e.message,'error'))}if(bookmarksRequested&&state.profile&&state.terms){bookmarksRequested=false;setTimeout(savedPosts,0)}if(draftRequested&&state.profile&&state.terms){const id=draftRequested;draftRequested=null;setTimeout(()=>collabDialog(id),0)}if(composeRequested&&state.profile&&state.terms){composeRequested=false;setTimeout(compose,0)}const p=state.profile,key=JSON.stringify([state.user?.id||null,p?.id,p?.nickname,p?.avatar_path,p?.verified,p?.legend,p?.role,p?.restricted,p?.appearance,p?.bio,state.terms,state.confirmed,state.staff,state.error]);if(key===lastFeedAuth)return;lastFeedAuth=key;loadFeed(true);updateStats(true);suggested($('suggested-users'))});init();
