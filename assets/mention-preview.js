import {el,state,query,avatar,profileLabel,dateText,glyph} from './common.js?v=78';

// One lightweight preview at a time; it never intercepts the anchor's click or touch.
let active=null,openTimer=0,closeTimer=0,pending=null;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields='id,nickname,verified,legend,role,avatar_path,bio,last_seen_at,show_online,restricted,appearance,created_at';
const plain=(text,length=230)=>String(text||'').replace(/\[\[(?:photo:[^\]]+|video:[^\]]+|shot:\d+|folder:[^\]]+)\]\]/g,'').replace(/post:[0-9a-f-]{36}/gi,'↗ Пост').trim().slice(0,length);
export function closeMentionPreview(){
 clearTimeout(openTimer);clearTimeout(closeTimer);openTimer=closeTimer=0;pending=null;
 if(!active)return;
 const {anchor,box}=active;active=null;
 anchor.removeAttribute('aria-describedby');try{box.hidePopover()}catch{}box.remove();
}
function positionPreview(item){
 if(active!==item||!item.anchor.isConnected){if(active===item)closeMentionPreview();return}
 const a=item.anchor.getBoundingClientRect(),r=item.box.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight,gap=8;
 const x=Math.max(8,Math.min(a.left,vw-r.width-8));
 const below=a.bottom+gap,above=a.top-r.height-gap;
 const y=below+r.height<=vh-8?below:above>=8?above:Math.max(8,Math.min(below,vh-r.height-8));
 item.box.style.left=x+'px';item.box.style.top=y+'px';
}
async function profileFor(id){
 if(!state.db||!uuid.test(id))return null;
 const {data}=await query(state.db.from('profiles').select(fields).eq('id',id).maybeSingle());
 return data||null
}
function line(icon,n,label){return el('span',{class:'mention-preview-count',title:label},glyph(icon),String(n||0))}
function personHeader(p){return el('div',{class:'mention-preview-person'},avatar(p),el('div',{class:'mention-preview-identity'},p?profileLabel(p,{links:false}):el('strong',{},'Автор поста'),p?.show_online!==false&&p?.last_seen_at&&Date.now()-Date.parse(p.last_seen_at)<180000&&!p.restricted?el('small',{class:'mention-preview-online'},'В сети'):p?.verified?el('small',{class:'muted'},p.legend?'Легенда проекта':'Подтверждённый игрок'):null))}
async function contentFor(kind,key,options={}){
 if(kind==='tag')return [el('div',{class:'mention-preview-kicker'},'Тег'),el('strong',{class:'mention-preview-title'},key),el('p',{class:'mention-preview-description'},'Нажми на тег, чтобы открыть публикации по этой теме.')];
 if(kind==='profile'){
  const p=await profileFor(key);
  if(!p||p.restricted||!p.verified&&!(options.allowUnverified&&state.user))return [el('div',{class:'mention-preview-kicker'},'Профиль'),el('strong',{},'Профиль недоступен')];
  return [el('div',{class:'mention-preview-kicker'},'Игрок SandPex'),personHeader(p),el('p',{class:'mention-preview-description'},plain(p.bio,180)||'О себе пока ничего не написано.'),p.created_at?el('small',{class:'muted'},'На сайте с '+dateText(p.created_at)):null].filter(Boolean)
 }
 if(!state.db||!uuid.test(key))return [el('strong',{},'Пост недоступен')];
 // Even staff do not get previews of unpublished or removed material.
 const {data:p}=await query(state.db.from('posts').select('id,title,body,author_id,created_at,status,reason,like_count,comment_count,repost_count').eq('id',key).eq('status','approved').maybeSingle());
 if(!p||p.status!=='approved'||p.reason==='Удалено автором')return [el('div',{class:'mention-preview-kicker'},'Публикация'),el('strong',{},'Пост недоступен')];
 let author=null;try{author=await profileFor(String(p.author_id))}catch{}
 if(author?.restricted)author=null;
 return [el('div',{class:'mention-preview-kicker'},'Публикация'),author?personHeader(author):null,el('strong',{class:'mention-preview-title'},p.title||'Пост'),el('p',{class:'mention-preview-description'},plain(p.body)||'Вложения к посту'),el('div',{class:'mention-preview-footer'},el('small',{class:'muted'},dateText(p.created_at)),el('div',{class:'mention-preview-metrics'},line('heart',p.like_count,'Лайки'),line('chat',p.comment_count,'Комментарии'),line('share',p.repost_count,'Репосты')))].filter(Boolean)
}
async function showPreview(anchor,kind,key,options){
 closeMentionPreview();if(!anchor.isConnected)return;
 const box=el('div',{class:'mention-preview',id:'saddit-mention-preview',role:'tooltip',popover:'manual'},el('div',{class:'muted smalltext'},'Загрузка…'));
 const item={anchor,box};active=item;document.body.append(box);anchor.setAttribute('aria-describedby',box.id);
 try{box.showPopover()}catch{box.removeAttribute('popover')}positionPreview(item);
 try{const content=await contentFor(kind,key,options);if(active!==item)return;box.replaceChildren(...content);for(const node of box.querySelectorAll('a,button,input,textarea,select'))node.tabIndex=-1;positionPreview(item)}
 catch{if(active===item){box.replaceChildren(el('div',{class:'muted smalltext'},'Предпросмотр недоступен'));positionPreview(item)}}
}
export function attachMentionPreview(anchor,kind,key,options={}){
 function arm(delay=260){
  if(active?.anchor===anchor){clearTimeout(closeTimer);return}
  if(active)closeMentionPreview();
  clearTimeout(openTimer);clearTimeout(closeTimer);pending=anchor;
  openTimer=setTimeout(()=>{if(pending===anchor)showPreview(anchor,kind,key,options)},delay)
 }
 function leave(){
  if(pending===anchor){clearTimeout(openTimer);pending=null}
  if(active?.anchor===anchor){clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(active?.anchor===anchor)closeMentionPreview()},100)}
 }
 anchor.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'||e.pointerType==='pen'&&e.buttons===0)arm()});
 anchor.addEventListener('pointerleave',leave);
 anchor.addEventListener('focus',()=>{if(anchor.matches(':focus-visible'))arm(120)});
 anchor.addEventListener('blur',leave);
 return anchor
}
document.addEventListener('pointerdown',closeMentionPreview,true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMentionPreview()});
document.addEventListener('scroll',closeMentionPreview,true);
window.addEventListener('resize',closeMentionPreview);
window.addEventListener('pagehide',closeMentionPreview);
