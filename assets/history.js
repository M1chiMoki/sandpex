import {$,el,btn,field,dialog,notice,empty,toast,working,state,init,subscribe,installHeader,openAccount,requireProfile,requireDB,rpc,query,dateText,statusBadge,profileLabel,avatar,getProfiles,mediaGrid,loadNews,safeError,copyLink} from './common.js?v=64';
const feed=$('feed'),more=$('more'),sort=$('sort'),search=$('feed-search'),info=$('filter-info');
const params=new URLSearchParams(location.search);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let onlyPost=uuid.test(params.get('post')||'')?params.get('post'):null,onlyProfile=uuid.test(params.get('profile')||'')?params.get('profile'):null;
let ownMode=params.get('me')==='1';
let cursor=0,generation=0,searchTimer,loading=false,openedAnchor=false;
const limit=15;
const escapeLike=s=>s.replace(/[\\%_]/g,'\\$&');
function filterBy(tag){ownMode=false;onlyPost=null;onlyProfile=null;sort.value='new';search.value=tag;history.replaceState(null,'','history.html');loadFeed(true)}
function urlFor(post,comment){const u=new URL('history.html',location.href);u.searchParams.set('post',post);if(comment)u.hash='comment-'+comment;return u.href}
function richText(text,profiles={}){
 const n=el('span',{class:'item-text'}),re=/(post:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|https?:\/\/[^\s]+|@[\p{L}\p{N}_-]{1,32}|#[\p{L}\p{N}_-]{1,60})/gu;
 let last=0;
 for(const m of String(text||'').matchAll(re)){
  n.append(document.createTextNode(text.slice(last,m.index)));const token=m[0];last=m.index+token.length;
  if(token.startsWith('#'))n.append(el('button',{class:'textlink',type:'button',onclick:()=>filterBy(token)},token));
  else if(token.startsWith('@')){
   const p=Object.values(profiles).find(p=>p.nickname.toLowerCase()===token.slice(1).toLowerCase()&&p.verified);
   if(p)n.append(el('a',{class:'textlink',href:'history.html?profile='+encodeURIComponent(p.id)},token));else n.append(el('span',{class:'muted'},token))
  }else if(token.startsWith('post:'))n.append(el('a',{class:'textlink',href:'history.html?post='+encodeURIComponent(token.slice(5))},'↗ Пост'));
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
 return f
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
    const p=profiles[c.author_id],box=el('div',{class:'comment',id:'comment-'+c.id},el('div',{class:'comment-meta'},profileLabel(p),el('span',{class:'muted'},dateText(c.created_at))),el('div',{class:'comment-body'},richText(c.body,profiles)));
    const actions=el('div',{class:'comment-actions'},likeButton('comment',c.id,c.like_count,likes.has(c.id)));
    if(c.depth<8)actions.append(btn('Ответить',()=>{if(!requireProfile())return;box.querySelector(':scope > .replybox')?.remove();const reply=el('div',{class:'replybox'},textComposer({label:'Ответ на комментарий',placeholder:'@ник - упомянуть игрока; #тема - хэштег',onSend:async text=>{await rpc('add_comment',{p_post:post.id,p_parent:c.id,p_body:text});await refresh();await loadFeed(true)}}),btn('Отмена',()=>reply.remove(),'ghost',true));box.insertBefore(reply,actions.nextSibling)},'ghost',true));
    actions.append(btn('Ссылка',()=>copyLink(urlFor(post.id,c.id)),'ghost',true));
    if(state.admin)actions.append(btn('Удалить ветку',async()=>{if(confirm('Удалить комментарий и его ответы?'))await working(actions.lastElementChild,async()=>{await rpc('remove_comment',{p_id:c.id});await refresh();await loadFeed(true)})},'danger',true));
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
 const header=el('div',{class:'post-head'},avatar(p),el('div',{class:'post-meta'},profileLabel(p),el('div',{class:'muted smalltext'},dateText(post.created_at))),post.pinned?el('span',{class:'tag gold'},'◆ Закреплено'):null,post.status!=='approved'?statusBadge(post.status):null);
 const n=el('article',{class:'post-card',id:'post-'+post.id},header,el('h2',{},post.title));
 if(post.body)n.append(el('p',{},richText(post.body,profiles)));
 if(post.media_paths?.length)n.append(await mediaGrid(post.media_paths));
 if(post.status==='approved'){
  const actions=el('div',{class:'row'},likeButton('post',post.id,post.like_count,liked),btn('◉ '+post.comment_count+' · Обсудить',()=>commentsPanel(post),'secondary',true),btn('↗ Поделиться',()=>copyLink(urlFor(post.id)),'ghost',true));
  if(state.admin){
   const pin=btn(post.pinned?'Открепить':'Закрепить',()=>working(pin,async()=>{await rpc('set_post_pin',{p_id:post.id,p_pinned:!post.pinned});await loadFeed(true)}),'ghost',true);
   const del=btn('Скрыть пост',()=>{if(confirm('Снять публикацию с общего доступа?'))working(del,async()=>{await rpc('remove_post',{p_id:post.id});await loadFeed(true)})},'danger',true);
   actions.append(pin,del)
  }
  n.append(actions)
 }else n.append(post.reason?notice('Решение модерации: '+post.reason):notice('Эта запись видна только автору и модераторам.'));
 return n
}
async function updateStats(){
 if(!state.db)return;
 try{const [p,u]=await Promise.all([query(state.db.from('posts').select('id',{count:'exact',head:true}).eq('status','approved')),query(state.db.from('profiles').select('id',{count:'exact',head:true}))]);$('history-count').textContent=p.count??0;$('members-count').textContent=u.count??0}catch{}
}
async function loadFeed(reset=false){
 if(reset){generation++;cursor=0;loading=false;feed.replaceChildren()}
 if(loading)return;loading=true;const m=generation;
 more.hidden=true;
 if(!state.db){feed.replaceChildren(empty('Не удалось подключиться к Сэддиту.'));loading=false;return}
 try{
  info.replaceChildren();
  if(ownMode){
   onlyProfile=null;
   if(!state.user){info.append(el('section',{class:'panel profile-panel'},el('h2',{},'Мой профиль'),btn('Войти',openAccount,'primary'),btn('Все посты',()=>filterBy(''),'ghost')));feed.replaceChildren();return}
   if(!state.profile){info.append(el('section',{class:'panel profile-panel'},el('h2',{},'Мой профиль'),el('p',{class:'muted'},'Укажите свой игровой ник.'),el('div',{class:'row'},btn('Создать профиль',openAccount,'primary'),btn('Все посты',()=>filterBy(''),'ghost'))));feed.replaceChildren();return}
   onlyProfile=state.profile.id;
   const p=state.profile;
   info.append(el('section',{class:'panel profile-panel'},el('div',{class:'row'},avatar(p),el('div',{},el('div',{class:'muted smalltext'},'Мой профиль'),el('h2',{},profileLabel(p,{links:false})))),el('div',{class:'row'},btn('Настройки профиля',openAccount,'primary'),btn('Мои заявки',()=>{sort.value='mine';loadFeed(true)}),btn('Все посты',()=>filterBy(''),'ghost'))));
  }else if(onlyProfile){
   const {data:p}=await query(state.db.from('profiles').select('id,nickname,verified').eq('id',onlyProfile).eq('verified',true).maybeSingle());
   if(m!==generation)return;
   if(!p){feed.replaceChildren(empty('Подтверждённый профиль не найден.'));return}
   info.append(el('div',{class:'panel row spread profile-panel'},el('div',{class:'row'},avatar(p),profileLabel(p)),el('div',{class:'row'},btn('Написать',()=>openChats(p)),btn('Все посты',()=>filterBy(''),'ghost'))))
  }
  if(onlyPost)info.append(el('div',{class:'row'},btn('← Все истории',()=>filterBy(''),'ghost'),el('span',{class:'tag rose'},'Прямая ссылка на пост')));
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
  for(const post of rows){const item=await card(post,profiles,likes.has(post.id));if(m!==generation)return;if(!document.getElementById('post-'+post.id))feed.append(item)}
  cursor+=limit;more.hidden=!!onlyPost||rows.length<limit;
  if(!openedAnchor&&onlyPost&&location.hash.startsWith('#comment-')&&rows[0]?.status==='approved'){openedAnchor=true;commentsPanel(rows[0])}
 }catch(e){if(m===generation)feed.replaceChildren(notice(safeError(e),'error'))}
 finally{if(m===generation)loading=false}
}
const mimeExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov'};
function compose(){
 if(!requireProfile())return;
 const {body,close}=dialog('Новая история');
 const title=field('Заголовок','input',{required:true,maxlength:160,placeholder:'Что ты помнишь о SandPex?'});
 const text=field('Текст','textarea',{maxlength:10000,placeholder:'Напишите воспоминание, добавьте #хэштег или @ник'});
 const attach=field('Скриншоты / видеоролики (до 4 файлов по 25 МБ)','input',{type:'file',multiple:true,accept:Object.keys(mimeExt).join(',')});
 const progress=el('div',{class:'muted smalltext',role:'status'});
 const submit=el('button',{type:'submit',class:'btn primary'},'Отправить на модерацию');
 const f=el('form',{class:'form-grid'},title.row,text.row,attach.row,progress,submit);
 f.addEventListener('submit',e=>{e.preventDefault();working(submit,async()=>{
  if(!state.profile)throw Error('Сначала войдите в аккаунт');
  const files=[...attach.input.files];if(files.length>4)throw Error('Можно прикрепить не более четырёх файлов');
  for(const f of files){if(!mimeExt[f.type]||f.size>26214400)throw Error('Разрешены изображения и видео до 25 МБ')}
  if(!title.input.value.trim()||(!text.input.value.trim()&&!files.length))throw Error('Добавьте текст или вложение');
  const paths=[];
  try{for(const [i,file] of files.entries()){
   progress.textContent='Загрузка '+(i+1)+' из '+files.length+'…';
   const path=state.user.id+'/'+crypto.randomUUID()+'.'+mimeExt[file.type];
   const {error}=await state.db.storage.from('memories').upload(path,file,{contentType:file.type,upsert:false,cacheControl:'60'});if(error)throw error;paths.push(path)
  }
  progress.textContent='Отправка заявки…';
  await rpc('submit_post',{p_title:title.input.value,p_body:text.input.value,p_media:paths});}catch(err){if(paths.length)await state.db.storage.from('memories').remove(paths);throw err;}close();toast('История отправлена на модерацию');sort.value='mine';onlyPost=null;onlyProfile=null;search.value='';await loadFeed(true)
 })});
 body.append(notice('Публикацию увидят другие только после одобрения. Не публикуйте личные данные, пароли, переписки без согласия или чужие материалы.'),f)
}
async function openChats(initial=null){
 if(!requireProfile())return;
 const {body,dialog:d}=dialog('Личные сообщения');
 const target=field('Ник собеседника','input',{maxlength:32,placeholder:'Введите точный ник',value:initial?.nickname||''});
 const inbox=el('div',{class:'row'}),conversation=el('div',{class:'chat-list'},notice('Выберите собеседника')),current=el('div',{class:'row'});let peer=initial,refreshing=false;
 const form=textComposer({label:'Сообщение',placeholder:'Написать…',onSend:async text=>{if(!peer)throw Error('Выберите собеседника');await rpc('send_message',{p_recipient:peer.id,p_body:text});await refresh()}});
 form.hidden=!peer;
 const find=btn('Найти',()=>working(find,async()=>{
  const name=target.input.value.trim();const {data}=await query(state.db.from('profiles').select('id,nickname,verified').ilike('nickname',escapeLike(name)).limit(5));
  const q=data.find(p=>p.nickname.toLowerCase()===name.toLowerCase());if(!q||q.id===state.user.id)throw Error('Собеседник не найден');await selectPeer(q)
 }));
 const selectPeer=async p=>{if(!p)return;peer=p;target.input.value=p.nickname;form.hidden=false;current.replaceChildren(avatar(p),profileLabel(p));await refresh()};
 let generation=0;
 const refresh=async()=>{
  if(refreshing||!d.open||!state.user)return;refreshing=true;const ver=++generation;
  try{
   const {data:messages}=await query(state.db.from('messages').select('*').order('created_at',{ascending:false}).limit(250));
   const otherIds=[...new Set(messages.map(m=>m.sender_id===state.user.id?m.recipient_id:m.sender_id))];const pp=await getProfiles(otherIds);if(ver!==generation)return;
   inbox.replaceChildren(...otherIds.map(id=>btn(pp[id]?.nickname||'Профиль',()=>selectPeer(pp[id]),peer?.id===id?'primary':'secondary',true)));
   if(!peer)return;
   const focused=peer.id;
   const {data:conversationRows}=await query(state.db.from('messages').select('*').or('and(sender_id.eq.'+state.user.id+',recipient_id.eq.'+focused+'),and(sender_id.eq.'+focused+',recipient_id.eq.'+state.user.id+')').order('created_at',{ascending:false}).limit(100));
   if(peer?.id!==focused)return;
   conversation.replaceChildren(...conversationRows.reverse().map(m=>el('div',{class:'chatline'+(m.sender_id===state.user.id?' mine':'')},m.body,el('small',{},new Date(m.created_at).toLocaleString('ru-RU')))));
   if(!conversationRows.length)conversation.append(empty('Начните диалог'));
   conversation.scrollTop=conversation.scrollHeight;
  }catch(e){conversation.replaceChildren(notice(safeError(e),'error'))}
  finally{refreshing=false}
 };
 body.append(notice('Личные сообщения доступны только отправителю и получателю. Не передавайте пароли или личную информацию.'),el('div',{class:'row'},target.row,find),inbox,current,conversation,form,btn('Обновить',refresh,'ghost',true));
 if(peer)await selectPeer(peer);else await refresh();
 const timer=setInterval(refresh,6000);d.addEventListener('close',()=>clearInterval(timer),{once:true})
}
$('compose').onclick=compose;$('chat').onclick=()=>openChats();sort.onchange=()=>{onlyPost=null;if(!ownMode&&sort.value==='mine')onlyProfile=null;loadFeed(true)};
search.oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{onlyPost=null;loadFeed(true)},250)};
more.onclick=()=>loadFeed(false);
window.addEventListener('sandpex:moderated',()=>{loadFeed(true);updateStats()});
installHeader();loadNews($('news-sidebar'));subscribe(()=>{loadFeed(true);updateStats()});init();
