import {renderProfile,topUsers,suggested} from './social.js?v=52';
import {richEditor,formattedPost} from './rich-editor.js?v=52';
import {styleText} from './preferences.js?v=52';
import {albumEditor} from './media-editor.js?v=52';
import {$,el,btn,field,dialog,notice,empty,toast,working,state,init,subscribe,installHeader,openAccount,requireProfile,requireDB,rpc,query,dateText,statusBadge,profileLabel,avatar,getProfiles,mediaGrid,loadNews,safeError,copyLink,openReport,getStats,enterToSend} from './common.js?v=52';
const feed=$('feed'),more=$('more'),sort=$('sort'),search=$('feed-search'),info=$('filter-info');
const params=new URLSearchParams(location.search);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let onlyPost=uuid.test(params.get('post')||'')?params.get('post'):null,onlyProfile=uuid.test(params.get('profile')||'')?params.get('profile'):null;
let ownMode=params.get('me')==='1';
let cursor=0,generation=0,searchTimer,loading=false,openedAnchor=false;
const limit=15;
const escapeLike=s=>s.replace(/[\\%_]/g,'\\$&');
function filterBy(tag){ownMode=false;onlyPost=null;onlyProfile=null;sort.value='new';search.value=tag;history.replaceState(null,'','saddit.html');loadFeed(true)}
function urlFor(post,comment){const u=new URL('saddit.html',location.href);u.searchParams.set('post',post);if(comment)u.hash='comment-'+comment;return u.href}
function richText(text,profiles={},allowLinks=true){
 const n=el('span',{class:'item-text'}),re=/(post:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|https?:\/\/[^\s]+|@[\p{L}\p{N}_-]{1,32}|#[\p{L}\p{N}_-]{1,60})/gu;
 let last=0;
 for(const m of String(text||'').matchAll(re)){
  n.append(document.createTextNode(text.slice(last,m.index)));const token=m[0];last=m.index+token.length;
  if(token.startsWith('#'))n.append(el('button',{class:'textlink',type:'button',onclick:()=>filterBy(token)},token));
  else if(token.startsWith('@')){
   const p=Object.values(profiles).find(p=>p.nickname.toLowerCase()===token.slice(1).toLowerCase()&&p.verified);
   if(p)n.append(el('a',{class:'textlink',href:'saddit.html?profile='+encodeURIComponent(p.id)},token));else n.append(el('span',{class:'muted'},token))
  }else if(token.startsWith('post:'))n.append(el('a',{class:'textlink',href:'saddit.html?post='+encodeURIComponent(token.slice(5))},'↗ Пост'));
  else if(!allowLinks)n.append(el('span',{},token));
  else{try{const u=new URL(token);n.append(el('a',{class:'textlink',href:u.href,target:'_blank',rel:'nofollow ugc noopener noreferrer'},token))}catch{n.append(token)}}
 }
 n.append(document.createTextNode(String(text||'').slice(last)));return n
}
async function mentionProfiles(texts,base={}){
 const names=[...new Set(texts.flatMap(s=>[...String(s||'').matchAll(/@([\p{L}\p{N}_-]{1,32})/gu)].map(m=>m[1])))].slice(0,30);
 for(const name of names){
  if(Object.values(base).some(p=>p.nickname.toLowerCase()===name.toLowerCase()))continue;
  const {data}=await query(state.db.from('profiles').select('id,nickname,verified').eq('verified',true).ilike('nickname',escapeLike(name)).limit(3));
  for(const p of data||[])base[p.id]=p
 }return base
}
function textComposer({placeholder,label,onSend,max=2000}){
 const input=field(label,'textarea',{required:true,maxlength:max,placeholder});
 const send=el('button',{type:'submit',class:'btn primary'},'Отправить');
 const f=el('form',{class:'form-grid'},input.row,send);
 f.addEventListener('submit',e=>{e.preventDefault();working(send,async()=>{if(!requireProfile())return;const text=input.input.value.trim();if(!text)throw Error('Напишите сообщение');await onSend(text);input.input.value=''})});
 enterToSend(input.input,f,send);return f
}
async function likedSet(table,col,ids){
 if(!state.profile||!ids.length)return new Set();
 try{const {data}=await query(state.db.from(table).select(col).eq('user_id',state.profile.id).in(col,ids));return new Set(data.map(r=>r[col]))}catch{return new Set()}
}
function likeButton(kind,id,count,liked){
 const b=btn((liked?'♥':'♡')+' '+count,async()=>working(b,async()=>{
  if(!requireProfile())return;
  const newCount=await rpc('toggle_like',{p_kind:kind,p_id:id});liked=!liked;b.classList.toggle('active',liked);b.textContent=(liked?'♥':'♡')+' '+newCount
 }),'secondary like'+(liked?' active':''),true);return b
}
async function commentsPanel(post){
 const {body}=dialog('Обсуждение');
 const commentList=el('div',{class:'stack'},notice('Загрузка…'));
 const postLink=el('a',{class:'textlink',href:urlFor(post.id)},'↗ '+post.title);
 body.append(postLink,commentList);
 let gen=0;
 const refresh=async()=>{
  const version=++gen;
  try{
   const {data:comments}=await query(state.db.from('comments').select('*').eq('post_id',post.id).order('created_at',{ascending:true}).limit(1000));
   let profiles=await getProfiles(comments.map(c=>c.author_id));profiles=await mentionProfiles(comments.map(c=>c.body),profiles);
   const likes=await likedSet('comment_likes','comment_id',comments.map(c=>c.id));
   if(version!==gen)return;
   commentList.replaceChildren();
   const children=new Map();for(const c of comments){const k=c.parent_id||null;const a=children.get(k)||[];a.push(c);children.set(k,a)}
   const card=(c,seen=new Set())=>{
    if(seen.has(c.id))return el('div');const next=new Set([...seen,c.id]);
    const p=profiles[c.author_id],box=el('div',{class:'comment',id:'comment-'+c.id},el('div',{class:'comment-meta'},profileLabel(p),el('span',{class:'muted'},dateText(c.created_at))),styleText(el('div',{class:'comment-body'},richText(c.body,profiles,false)),p?.appearance,'comment'));
    const actions=el('div',{class:'comment-actions'},likeButton('comment',c.id,c.like_count,likes.has(c.id)));
    if(c.depth<8)actions.append(btn('Ответить',()=>{if(!requireProfile())return;box.querySelector(':scope > .replybox')?.remove();const reply=el('div',{class:'replybox'},textComposer({label:'Ответ на комментарий',placeholder:'@ник - упомянуть игрока; #тема - хэштег',onSend:async text=>{await rpc('add_comment',{p_post:post.id,p_parent:c.id,p_body:text});await refresh();await loadFeed(true)}}),btn('Отмена',()=>reply.remove(),'ghost',true));box.insertBefore(reply,actions.nextSibling)},'ghost',true));
    actions.append(btn('Ссылка',()=>copyLink(urlFor(post.id,c.id)),'ghost',true));if(state.profile&&state.profile.id!==c.author_id)actions.append(btn('Пожаловаться',()=>openReport('Жалоба на комментарий к '+post.title,c.id),'ghost',true));
    if(state.staff){const remove=btn('Удалить ветку',()=>working(remove,async()=>{const reason=prompt('Причина удаления комментария и ответов');if(!reason||reason.trim().length<3)return;await rpc('moderate_comment',{p_id:c.id,p_reason:reason});await refresh();await loadFeed(true)}),'danger',true);actions.append(remove)}
    box.append(actions);for(const child of children.get(c.id)||[])box.append(card(child,next));return box
   };
   if(!comments.length)commentList.append(empty('Будьте первым, кто оставит комментарий'));
   for(const c of children.get(null)||[])commentList.append(card(c));
   if(location.hash.startsWith('#comment-'))requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView({block:'center'}));
  }catch(e){commentList.replaceChildren(notice(safeError(e),'error'))}
 };
 const add=textComposer({label:'Новый комментарий',placeholder:'Напишите комментарий. Можно использовать @ник, #тема или post:UUID.',onSend:async text=>{await rpc('add_comment',{p_post:post.id,p_parent:null,p_body:text});await refresh();await loadFeed(true)}});
 if(state.profile)body.insertBefore(add,commentList);else body.insertBefore(btn('Войти, чтобы комментировать',openAccount,'primary'),commentList);
 refresh()
}
async function card(post,profiles,liked){
 const p=profiles[post.author_id];
 const header=el('div',{class:'post-head'},avatar(p),el('div',{class:'post-meta'},profileLabel(p),el('div',{class:'muted smalltext'},dateText(post.created_at)+(post.edited_at?' · ред.':''))),post.pinned?el('span',{class:'tag gold'},'◆ Закреплено'):null,post.status!=='approved'?statusBadge(post.status):null);
 const n=el('article',{class:'post-card',id:'post-'+post.id},header,el('h2',{},post.title));
 const grid=await mediaGrid(post.media_paths);if(post.body)n.append(formattedPost(post,txt=>richText(txt,profiles),grid));if(grid.children.length)n.append(grid);
 if(post.status==='approved'){
  const actions=el('div',{class:'row'},likeButton('post',post.id,post.like_count,liked),btn('◉ '+post.comment_count+' · Обсудить',()=>commentsPanel(post),'secondary',true),btn('↗ Поделиться',()=>copyLink(urlFor(post.id)),'ghost',true));
  if(state.staff){
   const pin=btn(post.pinned?'Открепить':'Закрепить',()=>working(pin,async()=>{await rpc('set_post_pin',{p_id:post.id,p_pinned:!post.pinned});await loadFeed(true)}),'ghost',true);
   const del=btn('Удалить из ленты',()=>working(del,async()=>{const reason=prompt('Причина удаления поста из общей ленты');if(!reason||reason.trim().length<3)return;await rpc('moderate_post',{p_id:post.id,p_reason:reason});await loadFeed(true)}),'danger',true);
   actions.append(pin,del)
  }
  n.append(actions)
 }else n.append(post.reason?notice('Решение модерации: '+post.reason,'error'):notice('В рассмотрении. Пост виден только автору и модерации.','error'));
 const tools=el('div',{class:'row'});if(state.profile?.id===post.author_id){tools.append(btn('Редактировать',()=>editPost(post),'secondary',true));const del=btn('Удалить',()=>working(del,async()=>{if(confirm('Удалить пост из общей ленты?')){await rpc('delete_own_post',{p_id:post.id});await loadFeed(true)}}),'danger',true);tools.append(del)}else if(state.profile)tools.append(btn('Пожаловаться',()=>openReport('Жалоба на пост: '+post.title,post.id),'ghost',true));if(tools.childNodes.length)n.append(tools);
 return n
}
async function updateStats(){if(!state.db)return;try{const stats=await getStats();$('history-count').textContent=stats.posts??0;$('members-count').textContent=stats.profiles??0;const r=$('reputation-count'),f=$('followers-count');if(r)r.textContent=stats.reputation??0;if(f)f.textContent=stats.followers??0}catch{}}
async function loadFeed(reset=false){
 if(reset){generation++;cursor=0;loading=false;feed.replaceChildren()}
 if(loading)return;loading=true;const m=generation;
 more.hidden=true;
 if(!state.db){feed.replaceChildren(empty('Не удалось подключиться к Saddit.'));loading=false;return}
 try{
  info.replaceChildren();
  if(ownMode){
   onlyProfile=null;
   if(state.error&&!state.profile){info.append(notice('Не удалось загрузить профиль. Повторяем подключение.'),btn('Повторить',()=>location.reload()));feed.replaceChildren();return}if(!state.user||!state.profile){info.append(el('section',{class:'panel profile-panel'},el('h2',{},'Мой профиль'),btn(state.user?'Создать профиль':'Войти',openAccount,'primary'),btn('Все посты',()=>filterBy(''),'ghost')));feed.replaceChildren();return}
   onlyProfile=state.profile.id;
   const panel=await renderProfile(state.profile,true,()=>loadFeed(true));if(m!==generation)return;info.append(panel,btn('Все посты',()=>filterBy(''),'ghost',true));
  }else if(onlyProfile){
   const {data:p}=await query(state.db.from('profiles').select('*').eq('id',onlyProfile).maybeSingle());
   if(m!==generation)return;
   if(!p||(!state.user&&!p.verified)){feed.replaceChildren(empty('Профиль не найден.'));return}
   const panel=await renderProfile(p,p.id===state.profile?.id,()=>loadFeed(true));if(m!==generation)return;info.append(panel,btn('Все посты',()=>filterBy(''),'ghost',true));
  }
  if(onlyPost)info.append(el('div',{class:'row'},btn('← Все посты',()=>filterBy(''),'ghost'),el('span',{class:'tag rose'},'Прямая ссылка на пост')));
  const mine=sort.value==='mine';
  if(mine&&!state.profile){feed.replaceChildren(empty('Войдите, чтобы просмотреть свои заявки.'));loading=false;return}
  const text=search.value.trim();
  const base=()=>{
   let q=state.db.from('posts').select('*');
   if(onlyPost)return q.eq('id',onlyPost);
   q=mine?q.eq('author_id',state.profile.id):q.eq('status','approved');
   if(onlyProfile)q=q.eq('author_id',onlyProfile);
   return q.order('pinned',{ascending:false}).order(sort.value==='popular'?'like_count':'created_at',{ascending:false}).order('id',{ascending:false})
  };
  if(reset)feed.append(notice('Загрузка…'));
  let rows;
  if(text&&!onlyPost){
   const pat='%'+escapeLike(text)+'%';
   const [a,b]=await Promise.all([query(base().ilike('title',pat).range(cursor,cursor+limit-1)),query(base().ilike('body',pat).range(cursor,cursor+limit-1))]);
   rows=[...new Map([...a.data,...b.data].map(p=>[p.id,p])).values()];
   rows.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||(sort.value==='popular'?b.like_count-a.like_count:new Date(b.created_at)-new Date(a.created_at)));
  }else rows=(await query(onlyPost?base().limit(1):base().range(cursor,cursor+limit-1))).data;
  if(m!==generation)return;
  if(reset)feed.replaceChildren();
  if(!rows.length&&cursor===0){feed.append(empty(onlyPost?'Пост не найден или ещё не опубликован.':mine?'У вас пока нет публикаций и заявок.':text?'По запросу ничего не найдено.':'Пока нет опубликованных постов.'));return}
  const profiles=await mentionProfiles(rows.map(p=>p.body),await getProfiles(rows.map(p=>p.author_id)));
  const likes=await likedSet('post_likes','post_id',rows.map(p=>p.id));
  const cards=await Promise.all(rows.map(post=>card(post,profiles,likes.has(post.id))));if(m!==generation)return;for(const item of cards)if(!document.getElementById(item.id))feed.append(item)
  cursor+=limit;more.hidden=!!onlyPost||rows.length<limit;
  if(!openedAnchor&&onlyPost&&location.hash.startsWith('#comment-')&&rows[0]?.status==='approved'){openedAnchor=true;commentsPanel(rows[0])}
 }catch(e){if(m===generation)feed.replaceChildren(notice(safeError(e),'error'))}
 finally{if(m===generation)loading=false}
}
const mimeExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov'};
const extMime=Object.fromEntries(Object.entries(mimeExt).map(([k,v])=>[v,k]));
const isLegend=()=>state.profile?.verified&&state.profile?.legend&&!state.profile?.restricted;
async function setupLimit(album,label){try{const max=Number(await rpc('memory_limit'));if(max>0){album.setVideoLimit(max);label.textContent='До 15 фото (15 МБ каждое) и 2 видео ('+Math.floor(max/1048576)+' МБ каждое).'+(max<209715200?' Лимит видео зависит от тарифа хранилища.':'')}}catch{label.textContent='До 15 фото по 15 МБ и 2 видео по 25 МБ.'}}
async function existingMedia(paths){if(!paths?.length)return [];const {data,error}=await state.db.storage.from('memories').createSignedUrls(paths,1800);if(error)throw error;return paths.map((path,i)=>{const entry=data.find(r=>r.path===path),ext=path.split('.').at(-1).toLowerCase();if(!entry?.signedUrl)throw Error('Не удалось получить вложение '+(i+1));return {path,name:'Вложение '+(i+1)+'.'+ext,type:extMime[ext]||'image/jpeg',url:entry.signedUrl}})}
async function uploadAlbum(items,progress,created){const paths=[];for(const [i,item] of items.entries()){if(item.path){paths.push(item.path);continue}progress.textContent='Загрузка '+(i+1)+' из '+items.length+'…';const file=item.file,path=state.user.id+'/'+crypto.randomUUID()+'.'+mimeExt[file.type];const {error}=await state.db.storage.from('memories').upload(path,file,{contentType:file.type,upsert:false,cacheControl:'60'});if(error)throw error;created.push(path);paths.push(path)}return paths}
function postForm(post=null){
 if(!requireProfile())return;
 const {body,dialog:d,close}=dialog(post?'Редактировать пост':'Новый пост'),title=field('Заголовок','input',{required:true,maxlength:160,placeholder:'Что ты помнишь о SandPex?',value:post?.title||''}),text=richEditor(post?.body||'',post?.formatting||[]);
 const attach=field('Добавить фотографии и видео','input',{type:'file',multiple:true,accept:Object.keys(mimeExt).join(',')}),limitText=el('p',{class:'muted smalltext'},'Проверяем лимиты хранилища…'),album=albumEditor(attach.input),progress=el('div',{class:'muted smalltext',role:'status'}),legend=isLegend()&&post?.status!=='rejected',submit=el('button',{class:'btn primary',type:'submit'},post?'Сохранить изменения':legend?'Опубликовать':'Отправить на модерацию');
 const f=el('form',{class:'form-grid'},title.row,text.row,attach.row,limitText,album.element,progress,submit);
 body.append(notice(legend?'У твоего профиля двойная галочка: пост можно опубликовать сразу.':'Новые публикации проходят модерацию. Не публикуй личные данные без разрешения.',legend?'':'error'),f);
 d.addEventListener('close',album.dispose,{once:true});setupLimit(album,limitText);
 // Existing attachments load as signed previews; files are not reuploaded on text-only edits.
 if(post){submit.disabled=true;attach.input.disabled=true;existingMedia(post.media_paths).then(items=>{if(!d.isConnected)return;album.setExisting(items);if(/\[\[photo:/.test(post.body||''))album.setMode('special');text.bindAlbum(album);submit.disabled=false;attach.input.disabled=false}).catch(err=>{progress.textContent=safeError(err);progress.classList.add('error')})}else{text.bindAlbum(album)}
 f.addEventListener('submit',e=>{e.preventDefault();working(submit,async()=>{
  if(!state.profile)throw Error('Сначала войди в аккаунт');const items=await album.files(),bodyText=text.input.value,format=text.runs(),headline=title.input.value;
  if(!headline.trim()||(!bodyText.trim()&&!items.length))throw Error('Добавь текст или вложение');
  const created=[];let paths,changed=false;
  try{paths=await uploadAlbum(items,progress,created);changed=!!post&&JSON.stringify(paths)!==JSON.stringify(post.media_paths||[]);progress.textContent='Сохранение…';
   if(post)await rpc('edit_post_v4',{p_id:post.id,p_title:headline,p_body:bodyText,p_media:changed?paths:null,p_format:format});
   else await rpc('submit_post_v4',{p_title:headline,p_body:bodyText,p_media:paths,p_format:format});
  }catch(err){if(created.length)await state.db.storage.from('memories').remove(created);throw err}
  if(post&&changed){const unused=(post.media_paths||[]).filter(path=>!paths.includes(path));if(unused.length)await state.db.storage.from('memories').remove(unused)}
  close();toast(legend?'Пост сохранён':'Пост отправлен на модерацию');sort.value=legend?'new':'mine';if(!post){onlyPost=null;onlyProfile=null;search.value=''}await loadFeed(true)
 })});
}
function editPost(post){postForm(post)}
function compose(){postForm()}
$('compose').onclick=compose;sort.onchange=()=>{onlyPost=null;if(!ownMode&&sort.value==='mine')onlyProfile=null;loadFeed(true)};
search.oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{onlyPost=null;loadFeed(true)},250)};
more.onclick=()=>loadFeed(false);
window.addEventListener('sandpex:moderated',()=>{loadFeed(true);updateStats()});
installHeader();loadNews($('news-sidebar'));subscribe(()=>{if(!state.ready)return;loadFeed(true);updateStats();topUsers($('top-users'));suggested($('suggested-users'))});init();
