import {createMediaSigner} from './media-cache.js?v=78';
import {initEvents,setEventAdmin,refreshEventNews} from './events.js?v=69';
import { CONFIG } from './config.js';
import { preference,styleText } from './preferences.js?v=69';

export const $=(id)=>document.getElementById(id);
export function el(tag, attrs={}, ...children){
  const n=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){
    if(v===null||v===undefined||v===false)continue;
    if(k==='class')n.className=v;
    else if(k==='text')n.textContent=v;
    else if(k.startsWith('on')&&typeof v==='function')n.addEventListener(k.slice(2),v);
    else if(k==='checked')n.checked=!!v;
    else n.setAttribute(k,v===true?'':String(v));
  }
  for(const child of children.flat(Infinity)) if(child!==null&&child!==undefined)n.append(child instanceof Node?child:document.createTextNode(String(child)));
  return n;
}
export function btn(label,fn,style='secondary',small=false){
 return el('button',{type:'button',class:'btn '+style+(small?' small':''),onclick:fn},label);
}
export function glyph(name,cls=''){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','glyph '+cls);
 const paths={'zoom-in':['M10.5 10.5m-6.5 0a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0','M15.5 15.5L21 21','M7.5 10.5h6M10.5 7.5v6'],'zoom-out':['M10.5 10.5m-6.5 0a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0','M15.5 15.5L21 21','M7.5 10.5h6'],maximize:['M9 3H3v6M15 3h6v6M21 15v6h-6M3 15v6h6'],minimize:['M3 9h6V3M21 9h-6V3M15 21v-6h6M9 21v-6H3'],'user-tag':['M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8','M2 21v-3a5 5 0 0 1 5-5h4a5 5 0 0 1 3.2 1.2','M15 18l2 2 5-5'],copy:['M8 8h12v12H8z','M16 8V4H4v12h4'],home:['M3 11l9-8 9 8','M5 10v10h5v-6h4v6h5V10'],block:['M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0','M6 6l12 12'],arrow:['M20 12H4','M11 5l-7 7 7 7'],smile:['M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0','M8 14.5q4 4 8 0','M9 9h.01M15 9h.01'],check:['M5 12l4 4L19 6'],double:['M2 12l4 4L16 6','M10 15l1 1L21 6'],heart:['M20.8 9.5c0-5-6-6.5-8.8-2.2C9.2 3 3.2 4.5 3.2 9.5c0 3.3 4.3 7 8.8 10.3 4.5-3.3 8.8-7 8.8-10.3Z'],chat:['M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2 1.5-6A7.5 7.5 0 1 1 20 11.5Z'],share:['M17 3l4 4-4 4','M21 7H9a5 5 0 0 0-5 5','M7 21l-4-4 4-4','M3 17h12a5 5 0 0 0 5-5'],dots:['M5 12h.01M12 12h.01M19 12h.01'],pin:['M16 3l5 5-4 1-3 3v4l-2 2-6-6 2-2h4l3-3 1-4','M9 15l-6 6'],edit:['M4 20l5-1 11-11-4-4L5 15l-1 5Z','M14 6l4 4'],trash:['M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5'],flag:['M5 21V4m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0'],image:['M4 4h16v16H4z','M7 16l4-4 3 3 2-2 4 4','M9 8h.01'],link:['M10 13l4-4M8 16l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M14 8l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0']};
 for(const d of paths[name]||[]){const node=document.createElementNS(svg.namespaceURI,'path');node.setAttribute('d',d);if(name==='dots')node.setAttribute('stroke-width','3.3');svg.append(node)}return svg;
}
export function iconAction(name,label,fn,count=null,active=false){return el('button',{type:'button',class:'btn ghost action-icon'+(active?' active':''),title:label,'aria-label':label,onclick:fn},glyph(name),count===null?null:el('span',{class:'action-count'},count))}
const emojiGroups=[['Часто используемые','😊 😂 ❤️ 😍 👍 🔥 😎 😭 🥹 🫶 ✨ 💖 🤣 🙏 💕 🎉 💀 🤔 👀 💯'],['Лица','😀 😃 😄 😁 😆 😅 🙂 🙃 😉 😇 🥰 😘 😋 😜 🤪 🤨 😐 😑 😶 🙄 😏 😒 😔 😴 😬 😮 😱 😢 😤 😡 🤯 🥳 🤩 🫡 🤭 🤫 🤗 🤝'],['Жесты и символы','👋 ✌️ 🤞 🤟 🤘 🤙 👌 🤌 👏 🙌 👐 🤲 💪 🫂 👎 🤍 🩷 💜 💙 💚 💛 🧡 🖤 💔 💫 ⭐ 🌟 ⚡ 💥 ✅ ❌ ❗ ❓ 🎈 🎁 🏆'],['Игры и предметы','🎮 🕹️ ⛏️ 🗡️ 🛡️ 🧱 💎 🪓 🏹 🧭 🗺️ 📸 🎵 🎧 🐱 🐶 🐷 🐸 🐔 🌈 ☀️ 🌙 🌸 🍀 ☕ 🍕 🍉']];
export function emojiPicker(insert){const toggle=el('button',{class:'emoji-toggle',type:'button',title:'Эмодзи','aria-label':'Эмодзи','aria-expanded':'false'},glyph('smile')),panel=el('div',{class:'emoji-panel',hidden:true,role:'group','aria-label':'Выбор эмодзи'});const wrap=el('div',{class:'emoji-picker'},toggle,panel);const show=open=>{panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open))};toggle.addEventListener('pointerdown',e=>e.preventDefault());toggle.onclick=()=>{const open=panel.hidden;document.querySelectorAll('.emoji-panel:not([hidden])').forEach(n=>{if(n!==panel){n.hidden=true;n.previousElementSibling?.setAttribute('aria-expanded','false')}});show(open)};panel.onkeydown=e=>{if(e.key==='Escape'){show(false);toggle.focus()}};for(const [title,values] of emojiGroups){const group=el('div',{class:'emoji-grid'});for(const char of values.split(' ')){const b=el('button',{type:'button',title:char,'aria-label':char},char);b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{insert(char);show(false)};group.append(b)}panel.append(el('small',{},title),group)}wrap.addEventListener('focusout',e=>{if(!wrap.contains(e.relatedTarget))show(false)});return wrap}
document.addEventListener('pointerdown',e=>{for(const panel of document.querySelectorAll('.emoji-panel:not([hidden])'))if(!panel.parentElement.contains(e.target)){panel.hidden=true;panel.previousElementSibling?.setAttribute('aria-expanded','false')}});
export function field(label,tag='input',attributes={}){
 const x=el(tag,attributes);if(tag!=='textarea')return {row:el('label',{class:'field'},label,x),input:x};
 x.id ||= 'field-'+Math.random().toString(36).slice(2);
 const picker=emojiPicker(char=>{const a=x.selectionStart??x.value.length,b=x.selectionEnd??a;if(x.maxLength>=0&&x.value.length-(b-a)+char.length>x.maxLength)return;x.setRangeText(char,a,b,'end');x.focus();x.dispatchEvent(new Event('input',{bubbles:true}))});
 return {row:el('div',{class:'field'},el('label',{for:x.id},label),el('div',{class:'emoji-editor'},x,picker)),input:x};
}
export function enterToSend(input,form,send){
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!e.repeat&&!send.disabled)form.requestSubmit(send)}});
}
export const timeText=iso=>new Date(iso).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
export function dayGroups(rows,render){let last='';const items=[];for(const [i,row] of rows.entries()){const day=new Date(row.created_at).toDateString();if(day!==last){last=day;const today=new Date(),yesterday=new Date();yesterday.setDate(today.getDate()-1);const text=day===today.toDateString()?'Сегодня':day===yesterday.toDateString()?'Вчера':dateText(row.created_at);items.push(el('div',{class:'chat-date'},el('span',{},text)))}items.push(render(row,i))}return items}
export function notice(text,kind=''){return el('div',{class:'notice '+kind},text)}
export function empty(text){return el('div',{class:'empty'},text)}
let toastTimer,toastNode;
export function toast(text,kind=''){
 if(toastNode){try{toastNode.hidePopover()}catch{}toastNode.remove()}
 const n=el('div',{class:'toast '+kind,role:kind==='error'?'alert':'status',popover:'manual'},text);
 const top=[...document.querySelectorAll('dialog[open]')].at(-1);(top||document.body).append(n);toastNode=n;try{n.showPopover()}catch{n.removeAttribute('popover');const top=[...document.querySelectorAll('dialog[open]')].at(-1);if(top)top.append(n)}
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>{try{n.hidePopover()}catch{}n.remove();if(toastNode===n)toastNode=null},4200);
}
const awardQueue=[];let awardShowing=false;
export function showAchievementToast(title='Новое достижение',icon='🏆',test=false){
 awardQueue.push({title,icon,test});if(awardShowing)return;const next=()=>{const a=awardQueue.shift();if(!a){awardShowing=false;return}awardShowing=true;const fill=el('span'),bar=el('div',{class:'award-timebar'},fill),box=el('aside',{class:'award-toast',role:'status',popover:'manual'},el('span',{class:'award-toast-icon'},a.icon),el('div',{class:'award-toast-copy'},el('small',{},a.test?'ТЕСТ · SANDPEX':'ДОСТИЖЕНИЕ ПОЛУЧЕНО'),el('strong',{},a.title)),bar);
 const top=[...document.querySelectorAll('dialog[open]')].at(-1);(top||document.body).append(box);try{box.showPopover()}catch{box.removeAttribute('popover')}let tick=0;if(document.documentElement.dataset.performance==='low')tick=setInterval(()=>{fill.style.width=Math.max(0,100-(performance.now()-start)/30)+'%'},1000);const start=performance.now();setTimeout(()=>{clearInterval(tick);try{box.hidePopover()}catch{}box.remove();next()},3000)};next()
}
export function notificationStatus(value){const text=String(value||''),m=text.match(/(?:\s*[:·—–]\s*|\s+)(одобрено|одобрен[ао]?|отказано|отклонен[ао]?|отклонён[ао]?|принят[ао]?|подтвержден[ао]?|подтверждён[ао]?|на модерации|ожидает|закрыто|решено|в рассмотрении)[.!]?$/iu);if(!m)return {text,badge:null};const v=m[1].toLowerCase(),status=/отказ|отклон/.test(v)?'rejected':/модерации|ожидает|рассмотрении/.test(v)?'pending':'approved';return {text:text.slice(0,m.index).trim(),badge:el('span',{class:'tag status-'+status},v.charAt(0).toUpperCase()+v.slice(1))}}
let installPrompt=null;
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event});
export async function installSandPex(){if(matchMedia('(display-mode: standalone)').matches||navigator.standalone===true){toast('SandPex уже открыт как приложение');return}if(installPrompt){const p=installPrompt;installPrompt=null;await p.prompt();return}const {body}=dialog('Установить SandPex');body.append(el('div',{class:'share-post-preview'},el('img',{src:'assets/pwa-heart-192.png?v=114',width:48,height:48,alt:''}),el('strong',{},'SandPex')),el('p',{},/iPhone|iPad|iPod/.test(navigator.userAgent)?'Открой меню «Поделиться» и выбери «На экран Домой».':'Открой меню браузера и выбери «Установить приложение» или «Добавить на главный экран». Если пункт недоступен, проверь, поддерживает ли браузер установку сайтов.'))}
let invalidNoticeAt=0;document.addEventListener('invalid',e=>{e.preventDefault();if(Date.now()-invalidNoticeAt<250)return;invalidNoticeAt=Date.now();toast(e.target.validationMessage||'Проверь заполнение поля','error');e.target.focus()},true);
export function dialog(title){
 const body=el('div',{class:'dialog-body'}),d=el('dialog',{class:'dialog'});
 d.append(el('div',{class:'dialog-head'},el('h2',{},title),btn('✕',()=>d.close(),'ghost',true)),body);
 document.body.append(d);d.showModal();if(toastNode?.isConnected){try{toastNode.hidePopover();d.append(toastNode);toastNode.showPopover()}catch{d.append(toastNode)}}d.addEventListener('close',()=>d.remove(),{once:true});
 return {body,dialog:d,close:()=>d.close()};
}
export function editTextDialog(title,value,onSave,{allowEmpty=false}={}){const {body,close}=dialog(title),text=field('Текст','textarea',{maxlength:2000,required:!allowEmpty,value}),save=el('button',{class:'btn primary',type:'submit'},'Сохранить'),f=el('form',{class:'form-grid'},text.row,save);text.input.value=value||'';f.onsubmit=e=>{e.preventDefault();working(save,async()=>{if(!allowEmpty&&!text.input.value.trim())throw Error('Напиши текст');await onSave(text.input.value);close();toast('Изменения сохранены')})};enterToSend(text.input,f,save);body.append(f);text.input.focus();text.input.setSelectionRange(text.input.value.length,text.input.value.length)}
export function safeError(e){return String(e?.message||e||'Не удалось выполнить действие').slice(0,320)}
export async function working(button,fn){
 if(button.disabled)return;button.disabled=true;
 try{return await fn()}catch(e){toast(safeError(e),'error')}finally{button.disabled=false}
}
export const state={db:null,user:null,profile:null,admin:false,staff:false,canGrantAdmin:false,mfa:false,mfaEnrolled:false,owner:false,terms:false,ready:false,error:null,confirmed:false,hasPassword:false,stats:null};
const callbacks=new Set();let authGeneration=0;let initialization=null;
export function subscribe(fn){callbacks.add(fn);return()=>callbacks.delete(fn)}
function changed(){signer.sync();for(const f of callbacks){try{f(state)}catch(e){console.error(e)}}}
export function pageUrl(){const u=new URL(location.href);u.search='';u.hash='';return u.href}
export function configured(){
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(CONFIG.supabaseUrl))return false;
 const k=CONFIG.supabasePublicKey;
 if(k.startsWith('sb_publishable_'))return true;
 try{return JSON.parse(atob(k.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='anon'}catch{return false}
}
export function requireDB(){
 if(!state.db){toast('Сервис аккаунтов ещё не подключён к базе данных. Карта доступна без входа.','error');return false}return true
}
export async function rpc(name,args={}){
 if(!state.db)throw Error('Сервис базы данных не настроен');
 const {data,error}=await state.db.rpc(name,args);if(error)throw error;return data
}
export async function query(q){
 const {data,error,count}=await q;if(error)throw error;return {data,count}
}
// Share expensive achievement refreshes across the header and the profile.
let awardRefresh=null,awardRefreshUser=null,awardRefreshAt=0;
export function refreshAchievementsOnce(){
 const uid=state.profile?.id;if(!uid||!state.terms||state.profile.restricted)return Promise.resolve();
 if(awardRefreshUser===uid){if(awardRefresh)return awardRefresh;if(Date.now()-awardRefreshAt<35000)return Promise.resolve()}
 awardRefreshUser=uid;const task=deadline(rpc('refresh_my_achievements'),6000,'Не удалось обновить достижения').then(()=>{if(awardRefreshUser===uid){awardRefreshAt=Date.now();refreshNotifications(false)}}).catch(()=>{});
 awardRefresh=task;task.finally(()=>{if(awardRefresh===task)awardRefresh=null});return task;
}
function deadline(task,ms,label){
 let timer;return Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),ms)})]).finally(()=>clearTimeout(timer));
}
// Only read requests are bounded. Uploads and mutations retain their own lifecycle.
const quickReadRPC=new Set(['account_bootstrap','dashboard_stats','profile_stats','constellation_snapshot','achievement_catalog_page','achievement_stats','activity_top','constellation_pending','site_clock']);
function boundedReadFetch(input,options={}){
 let url;try{url=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href)}catch{return fetch(input,options)}
 const method=String(options.method||input?.method||'GET').toUpperCase(),rpcName=url.pathname.match(/\/rest\/v1\/rpc\/([^/]+)$/)?.[1];
 if(url.origin!==CONFIG.supabaseUrl||!url.pathname.startsWith('/rest/v1/')||!(method==='GET'||method==='HEAD'||quickReadRPC.has(rpcName)))return fetch(input,options);
 const controller=new AbortController(),parent=options.signal||input?.signal,abort=()=>controller.abort(parent?.reason);
 if(parent?.aborted)abort();else parent?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>controller.abort(new DOMException('Сервер долго отвечает. Попробуйте ещё раз.','TimeoutError')),14000);
 return fetch(input,{...options,signal:controller.signal}).finally(()=>{clearTimeout(timer);parent?.removeEventListener('abort',abort)});
}
let heartbeatAt=0,heartbeatUser=null;
export function pulseIfNeeded(){
 if(!state.profile||!state.terms||document.hidden)return Promise.resolve();
 const uid=state.profile.id,key='sandpex-pulse:'+uid,now=Date.now();if(heartbeatUser!==uid){heartbeatUser=uid;heartbeatAt=0}let previous=heartbeatAt;
 try{previous=Math.max(previous,Number(sessionStorage.getItem(key))||0)}catch{}
 if(now-previous<45000)return Promise.resolve();heartbeatAt=now;try{sessionStorage.setItem(key,String(now))}catch{}
 return rpc('pulse').catch(()=>{if(heartbeatAt===now)heartbeatAt=0;try{if(sessionStorage.getItem(key)===String(now))sessionStorage.removeItem(key)}catch{}});
}

let authTask=null,lastToken=null,activeAuthToken=null,authQueued=false,retryTimer=0,retries=0;
const headerHintKey='sandpex-header-v1';
const authStorageKey='sb-'+new URL(CONFIG.supabaseUrl).hostname.split('.')[0]+'-auth-token';
// This is a visual hint only. It never sets state.profile, permissions, session or MFA.
function readHeaderHint(){
 try{const h=JSON.parse(sessionStorage.getItem(headerHintKey)||'null'),stored=JSON.parse(localStorage.getItem(authStorageKey)||'null');return h&&stored?.user?.id===h.id&&Date.now()-h.at<86400000?h:null}catch{return null}
}
function saveHeaderHint(){
 try{const p=state.profile;if(!state.user||!p||p.id!==state.user.id){sessionStorage.removeItem(headerHintKey);return}
 sessionStorage.setItem(headerHintKey,JSON.stringify({id:p.id,nickname:p.nickname,avatar_path:p.avatar_path||null,staff:state.staff||state.owner||['admin','moder'].includes(p.role),at:Date.now()}))}catch{}
}
function eraseHeaderHint(){try{sessionStorage.removeItem(headerHintKey)}catch{}}
function hintAvatar(h){const a=el('span',{class:'avatar','aria-hidden':'true'},String(h.nickname||'?').slice(0,2));if(/^[0-9a-f-]+\/[0-9a-f-]+\.(png|jpg|webp)$/.test(h.avatar_path||'')){const img=el('img',{src:CONFIG.supabaseUrl+'/storage/v1/object/public/avatars/'+h.avatar_path,alt:'',decoding:'async'});img.onerror=()=>img.remove();a.append(img)}return a}

function clearAccount(){Object.assign(state,{user:null,profile:null,admin:false,staff:false,canGrantAdmin:false,mfa:false,mfaEnrolled:false,owner:false,terms:false,confirmed:false,hasPassword:false,stats:null})}
export async function refreshAuth(force=true){
 if(authTask){if(force)authQueued=true;return authTask}
 authTask=(async()=>{
  if(!state.db){state.ready=true;changed();return}
  let session;const generation=authGeneration;
  try{
   const {data,error}=await deadline(state.db.auth.getSession(),14000,'Не удалось вовремя проверить сессию');if(error)throw error;
   if(generation!==authGeneration)return;session=data.session;const token=session?.access_token||null;activeAuthToken=token;
   if(!force&&state.ready&&!state.error&&token===lastToken)return;
   if(!session){eraseHeaderHint();try{sessionStorage.removeItem('sandpex-chess-access-v175')}catch{};clearAccount();lastToken=null;state.error=null}
   else{
    if(state.user?.id!==session.user.id){try{const hint=sessionStorage.getItem('sandpex-chess-access-v175');if(hint&&hint!==session.user.id)sessionStorage.removeItem('sandpex-chess-access-v175')}catch{};clearAccount();state.user=session.user}
    const {data:b,error:e}=await state.db.rpc('account_bootstrap');if(generation!==authGeneration)return;if(e)throw e;
    if(!b)throw Error('Не удалось проверить сессию');
    state.user=session.user;state.profile=b.profile||null;state.admin=b.admin===true;state.staff=b.staff===true;state.canGrantAdmin=b.can_grant_admin===true;state.mfa=b.mfa===true;state.mfaEnrolled=b.mfa_enrolled===true;state.owner=b.owner===true;state.terms=b.terms===true;state.confirmed=b.confirmed===true;state.hasPassword=b.has_password===true;
    if(!state.terms&&state.confirmed&&state.user.user_metadata?.saddit_signup_consent==='2026-12-08-v4'){const {error}=await state.db.rpc('accept_terms_version',{p_version:'2026-12-08-v4'});if(generation!==authGeneration)return;if(!error)state.terms=true}
    if(!state.profile&&state.confirmed&&state.terms&&['2026-12-03-v3','2026-12-08-v4'].includes(state.user.user_metadata?.saddit_signup_consent)&&state.user.user_metadata?.nickname){const {data:p,error}=await state.db.rpc('ensure_profile',{p_nickname:state.user.user_metadata.nickname});if(generation!==authGeneration)return;if(!error)state.profile=p||null}
    if(generation!==authGeneration)return;if(token!==lastToken)state.stats=null;lastToken=token;state.error=null;saveHeaderHint();
   }
   clearTimeout(retryTimer);retries=0;
  }catch(e){if(generation!==authGeneration)return;state.error=safeError(e);if(session?.user&&!state.user)state.user=session.user;clearTimeout(retryTimer);retryTimer=setTimeout(()=>refreshAuth(true),Math.min(30000,1500*2**Math.min(retries++,4)))}
  state.ready=true;changed();
 })();try{return await authTask}finally{authTask=null;activeAuthToken=null;if(authQueued){authQueued=false;setTimeout(()=>refreshAuth(true),0)}}
}
export async function init(){
 if(initialization)return initialization;
 initialization=(async()=>{
  if(!configured()){state.ready=true;changed();return state}
  try{
   const {createClient}=await deadline(import('./vendor/supabase-2.120.0.js'),15000,'Не удалось загрузить клиент базы. Проверьте подключение и повторите.');
   const url=new URL(location.href),hash=new URLSearchParams(url.hash.slice(1)),tokenHash=url.searchParams.get('token_hash'),emailConfirmation=url.searchParams.has('confirmed')||hash.get('type')==='signup';
   if(tokenHash){url.searchParams.delete('token_hash');url.searchParams.delete('type');history.replaceState(null,'',url.href)}
   state.db=createClient(CONFIG.supabaseUrl,CONFIG.supabasePublicKey,{global:{fetch:boundedReadFetch},auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
   window.dispatchEvent(new Event('sandpex:db-ready'));
   let confirmationError=null,verifiedNow=false;
   if(tokenHash){const {error}=await state.db.auth.verifyOtp({token_hash:tokenHash,type:'email'});confirmationError=error;verifiedNow=!error}
   else if(emailConfirmation){const {data,error}=await state.db.auth.getSession();verifiedNow=!!data?.session&&!error&&!hash.has('error')&&!url.searchParams.has('error');}
   state.db.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT'){authGeneration++;eraseHeaderHint();try{sessionStorage.removeItem('sandpex-chess-access-v175')}catch{};clearAccount();lastToken=null;state.error=null;state.ready=true;changed()}
    else if(session?.user&&state.user&&session.user.id!==state.user.id){authGeneration++;eraseHeaderHint();clearAccount();state.ready=false;changed()}
    setTimeout(()=>{if(event==='PASSWORD_RECOVERY'){resetPasswordDialog();refreshAuth(false)}else if(event==='SIGNED_OUT')refreshAuth(true);else if(authTask){if(activeAuthToken&&session?.access_token&&session.access_token!==activeAuthToken)authQueued=true}else refreshAuth(false)},0)
   });
   await refreshAuth(false);
   initEvents(()=>rpc('site_clock'));
   if(emailConfirmation||tokenHash){const u=new URL(location.href);u.searchParams.delete('confirmed');u.searchParams.delete('token_hash');u.searchParams.delete('type');history.replaceState(null,'',u.href);if(verifiedNow&&state.confirmed){toast('Gmail успешно подтверждён! Ты уже вошёл в SandPex.');const {body,close}=dialog('Gmail подтверждён');body.append(notice('Готово! Ты успешно подтвердил почту и вошёл в аккаунт.'),btn('Продолжить',()=>{close();if(!state.profile)openAccount()},'primary'));}else if(confirmationError||!verifiedNow)toast('Не удалось подтвердить Gmail. Открой свежее письмо или запроси его повторно.','error')}
   addEventListener('online',()=>refreshAuth(true));document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.error)refreshAuth(true)});
   if(state.user&&!state.profile&&state.confirmed&&!document.querySelector('dialog[open]'))openAccount();
  }catch(e){state.error=safeError(e);state.ready=true;changed()}
  return state
 })();return initialization
}
export function requireProfile(){
 if(!requireDB())return false;
 if(!state.user||!state.profile||!state.terms||!state.confirmed){openAccount();return false}
 if(state.profile.restricted){toast('Профиль ограничен. Обратитесь в поддержку.','error');return false}
 return true
}
export const dateText=(iso)=>{const d=new Date(iso);return Number.isNaN(+d)?String(iso):d.toLocaleDateString('ru-RU',{year:'numeric',month:'short',day:'numeric'})}
export const statusLabel=s=>({pending:'На модерации',approved:'Одобрено',rejected:'Отклонено'}[s]||s);
export function statusBadge(s){return el('span',{class:'tag status-'+s},statusLabel(s))}
export function verifiedBadge(legend=false){
 return el('button',{class:'verified '+(legend?'legend-verified':''),type:'button',title:legend?'Легенда проекта':'Верифицированный профиль','aria-label':'Информация о подтверждённом профиле',onclick:()=>{
 const {body}=dialog(legend?'Легенда проекта':'Верифицированный профиль');body.append(el('div',{class:'row'},el('span',{class:'tag green'},legend?'✓✓ Легенда проекта':'✓ Подтверждён SandPex')),el('p',{},'Администрация проверила, что этот человек действительно владел указанным игровым ником на сервере SandPex. Галочка подтверждает игровой ник, а не личность за пределами проекта.'))
 }},glyph(legend?'double':'check','badge-check'))
}
export function profileLabel(p,{links=true}={}){
 const n=p?.nickname||'Удалённый профиль';
 const label=el('span',{class:'profile-label'},p?.id&&links&&(state.user||p.verified)?el('a',{class:'profile-link',href:'saddit.html?profile='+encodeURIComponent(p.id)},n):el('span',{},n),p?.verified?verifiedBadge(p.legend):null,p?.role==='admin'?el('span',{class:'role-tag admin'},'ADMIN'):p?.role==='moder'?el('span',{class:'role-tag moder'},'MODER'):null);styleText(label.firstChild,p?.appearance,'nick');return label
}
export function avatar(p){const a=el('div',{class:'avatar','aria-hidden':'true'},(p?.nickname||'?').slice(0,2));if(p?.avatar_path&&state.db){const path=p.avatar_path;if(/^[0-9a-f-]+\/[0-9a-f-]+\.(png|jpg|webp)$/.test(path)){const img=el('img',{src:state.db.storage.from('avatars').getPublicUrl(path).data.publicUrl,alt:'',loading:'lazy'});img.onerror=()=>img.remove();a.append(img)}}if(p?.show_online!==false&&p?.last_seen_at&&Date.now()-Date.parse(p.last_seen_at)<180000&&!p.restricted)a.append(el('span',{class:'online-dot',title:'В сети'}));return a}
export async function googleLogin(){
 if(!requireDB())return;
 const {error}=await state.db.auth.signInWithOAuth({provider:'google',options:{redirectTo:new URL('index.html',location.href).href,queryParams:{prompt:'select_account'}}});
 if(error)throw error;
}
function resetPasswordDialog(){
 const {body,close}=dialog('Новый пароль');
 const p=field('Новый пароль (от 6 символов)','input',{type:'password',minlength:6,autocomplete:'new-password',required:true});
 const form=el('form',{class:'form-grid'},p.row,el('button',{class:'btn primary',type:'submit'},'Сменить пароль'));
 form.addEventListener('submit',e=>{e.preventDefault();working(form.querySelector('button'),async()=>{const {error}=await state.db.auth.updateUser({password:p.input.value});if(error)throw error;close();toast('Пароль изменён');await refreshAuth()})});body.append(form)
}
export async function openMfa(after){
 if(!state.user||!state.db)return;
 const {body,close}=dialog('Двухфакторная защита');
 try{
  const {data,error}=await state.db.auth.mfa.listFactors();if(error)throw error;
  const existing=data.totp.find(f=>f.status==='verified');
  let factorId=existing?.id;
  if(!factorId){
    const {data:e,error:err}=await state.db.auth.mfa.enroll({factorType:'totp',friendlyName:'SandPex'});
    if(err)throw err;factorId=e.id;
    body.append(notice('Отсканируйте QR-код в приложении-аутентификаторе и введите текущий шестизначный код. Никому не передавайте резервный секрет.'));
    const qr=e.totp?.qr_code;if(typeof qr==='string'&&qr.startsWith('data:image/svg+xml'))body.append(el('img',{src:qr,alt:'QR-код настройки TOTP',width:200,height:200}));
    if(e.totp?.secret)body.append(el('div',{class:'notice'},'Ключ для ручного ввода: ',el('code',{},e.totp.secret)));
  }else body.append(notice('Введите код из приложения-аутентификатора, чтобы подтвердить текущую сессию.'));
  const code=field('Код аутентификатора','input',{required:true,inputmode:'numeric',pattern:'[0-9]{6}',maxlength:6,autocomplete:'one-time-code'}),send=el('button',{class:'btn primary',type:'submit'},'Подтвердить');
  const f=el('form',{class:'form-grid'},code.row,send);
  f.addEventListener('submit',ev=>{ev.preventDefault();working(send,async()=>{
   const {data:c,error:e}=await state.db.auth.mfa.challenge({factorId});if(e)throw e;
   const {error:v}=await state.db.auth.mfa.verify({factorId,challengeId:c.id,code:code.input.value});if(v)throw v;
   await refreshAuth();close();toast('Двухфакторная защита подтверждена');if(typeof after==='function'&&state.mfa)after();
  })});body.append(f)
 }catch(e){body.append(notice(safeError(e),'error'))}
}
function registrationTheme(){
 let chosen=preference('theme')==='light'?'light':'dark';
 const options=el('div',{class:'registration-themes',role:'group','aria-label':'Тема оформления'}),lights=el('button',{type:'button',class:'theme-option light-option'},el('span',{class:'theme-sample'},el('i'),el('i'),el('i')),el('strong',{},'Светлая')),dark=el('button',{type:'button',class:'theme-option dark-option'},el('span',{class:'theme-sample'},el('i'),el('i'),el('i')),el('strong',{},'Тёмная'),el('small',{},'Рекомендуем'));
 const update=(theme,apply=true)=>{chosen=theme;for(const [b,key] of [[lights,'light'],[dark,'dark']]){b.classList.toggle('selected',key===theme);b.setAttribute('aria-pressed',String(key===theme))}if(apply)applyTheme(theme)};
 lights.onclick=()=>update('light');dark.onclick=()=>update('dark');options.append(lights,dark);update(chosen,false);
 return {row:el('section',{class:'registration-theme'},el('strong',{},'Выбери тему оформления'),el('p',{class:'muted smalltext'},'Рекомендуем тёмную тему. Позже её можно изменить в настройках.'),options),apply:()=>applyTheme(chosen)};
}
export function openPasswordRecovery(){const {body,close}=dialog('Восстановление пароля'),e=field('Ваш Gmail','input',{type:'email',required:true,value:state.user?.email||''}),send=el('button',{class:'btn primary',type:'submit'},'Отправить ссылку'),f=el('form',{class:'form-grid'},e.row,send);f.onsubmit=ev=>{ev.preventDefault();working(send,async()=>{const {error}=await state.db.auth.resetPasswordForEmail(e.input.value.trim(),{redirectTo:new URL('index.html',location.href).href});if(error)throw error;close();toast('Если адрес зарегистрирован, письмо будет отправлено')})};body.append(f)}
export function openAccount(){
 if(!requireDB())return;
 if(state.error&&!state.profile){const {body,close}=dialog('Проверка сессии');body.append(notice('Не удалось загрузить профиль. Попробуем ещё раз.','error'),btn('Повторить',async()=>{await refreshAuth(true);close();openAccount()},'primary'));return}
 const {body,close}=dialog(state.user&&!state.terms?'Правила SandPex':state.user?'Ваш профиль':'Вход в SandPex');
 if(state.user){
  if(!state.confirmed){body.append(notice('Подтвердите Gmail по ссылке из письма.','error'));const b=btn('Отправить письмо повторно',()=>working(b,async()=>{const {error}=await state.db.auth.resend({type:'signup',email:state.user.email,options:{emailRedirectTo:new URL('index.html?confirmed=1',location.href).href}});if(error)throw error;toast('Письмо отправлено')}),'primary');body.append(b);return}
  if(!state.terms){body.append(termsForm(async()=>{close();await refreshAuth();openAccount()}));return}
  if(!state.profile){
   const nick=field('Ваш игровой ник','input',{value:state.user.user_metadata?.nickname||'',maxlength:32,required:true,autocomplete:'nickname'});
   const theme=registrationTheme();const f=el('form',{class:'form-grid'},notice('Укажите игровой ник.'),nick.row,theme.row,el('button',{class:'btn primary',type:'submit'},'Создать профиль'));
   f.addEventListener('submit',e=>{e.preventDefault();working(f.querySelector('button[type=submit]'),async()=>{await rpc('ensure_profile',{p_nickname:nick.input.value.trim()});theme.apply();await refreshAuth();close();toast('Профиль создан')})});
   body.append(f);
  }else{
   body.append(el('div',{class:'row'},avatar(state.profile),profileLabel(state.profile),state.admin?el('span',{class:'tag rose'},'Администратор'):null),el('p',{class:'muted smalltext'},'Gmail скрыт от других пользователей. Ник и галочка видны всем.'));
   if(!state.profile.verified){
    body.append(btn('Запросить галочку',()=>{close();openVerification()},'primary'));
   }
   body.append(el('a',{class:'btn secondary',href:'messages.html?tab=support'},'Мои обращения'),el('a',{class:'btn secondary',href:'settings.html'},'Настройки'));
   if(state.profile.verified)body.append(el('a',{class:'btn secondary',href:'saddit.html?profile='+encodeURIComponent(state.profile.id)},'Открыть публичный профиль'));
  }
  if(!state.admin){const g=btn('Вход администратора через Google',()=>working(g,googleLogin),'ghost');body.append(g)}
  body.append(btn('Двухфакторная защита (TOTP)',()=>{close();openMfa()},'ghost'));
  body.append(btn('Выйти из аккаунта',async()=>{await state.db.auth.signOut();await refreshAuth();close();toast('Вы вышли')},'danger'));
  return;
 }
 let signup=false;
 const render=()=>{
  body.replaceChildren();
  const tabs=el('div',{class:'row'},btn('Вход',()=>{signup=false;render()},signup?'secondary':'primary'),btn('Регистрация',()=>{signup=true;render()},signup?'primary':'secondary'));
  const email=field('Gmail','input',{type:'email',required:true,autocomplete:'email',placeholder:'name@gmail.com'});
  const pw=field('Пароль','input',{type:'password',required:true,minlength:signup?6:1,autocomplete:signup?'new-password':'current-password'});
  const nick=field('Игровой ник','input',{maxlength:32,required:true,autocomplete:'nickname',placeholder:'Ваш ник на SandPex'});
  const submit=el('button',{class:'btn primary',type:'submit'},signup?'Зарегистрироваться':'Войти');
  let accepted=false;
  const consentStatus=el('span',{class:'muted smalltext'},'Условия ещё не приняты.');
  const acceptRules=btn('Прочитать условия',()=>{const {body:b,close:c}=dialog('Перед регистрацией');const check=el('input',{type:'checkbox'}),agree=btn('Принимаю условия',()=>{if(!check.checked){toast('Отметь согласие','error');return}accepted=true;consentStatus.textContent='✓ Условия приняты';acceptRules.textContent='Условия приняты';c()},'primary');b.append(el('div',{class:'panel stack'},el('h3',{},'Добро пожаловать в SandPex'),el('p',{},'Мы сохраняем историю сообщества. Уважай других, не публикуй личные данные без разрешения. Модерация может проверять обращения и конкретные переписки для безопасности с записью в журнал.'),el('a',{class:'textlink',href:'terms.html',target:'_blank',rel:'noopener'},'Полное пользовательское соглашение и конфиденциальность')),el('label',{class:'consent-row'},check,'Я прочитал(а) и принимаю условия'),agree)},'secondary');
  const theme=signup?registrationTheme():null;const f=el('form',{class:'form-grid'},signup?nick.row:null,email.row,pw.row,theme?.row,signup?el('div',{class:'consent-card'},consentStatus,acceptRules):null,submit);

  f.addEventListener('submit',e=>{e.preventDefault();working(submit,async()=>{
   if(signup&&!accepted){acceptRules.click();return}const address=email.input.value.trim().toLowerCase();
   if(!/@(gmail|googlemail)\.com$/.test(address))throw Error('Введите действующий адрес Gmail');
   const result=signup?await state.db.auth.signUp({email:address,password:pw.input.value,options:{data:{nickname:nick.input.value.trim(),saddit_signup_consent:'2026-12-08-v4'},emailRedirectTo:new URL('index.html?confirmed=1',location.href).href}}):await state.db.auth.signInWithPassword({email:address,password:pw.input.value});
   if(result.error)throw result.error;
   if(theme)theme.apply();close();
   if(signup&&!result.data.session){toast('Письмо отправлено. Открой ссылку: вход произойдёт автоматически.');return}
   await refreshAuth();
   if(state.user&&(!state.profile||!state.terms))openAccount();else toast('Вы вошли');
  })});
  const google=btn('Продолжить через Google',()=>working(google,async()=>{if(theme)theme.apply();await googleLogin()}),'secondary');
  body.append(tabs,notice(signup?'После регистрации открой письмо и подтверди Gmail. Условия принимаются только один раз.':'Войди через Google или подтверждённый Gmail и пароль.'),f,google);
  if(!signup)body.append(btn('Забыли пароль?',()=>{close();openPasswordRecovery()},'ghost'));
 };
 render()
}
export function openVerification(){
 if(!requireProfile())return;
 if(!state.mfa){toast('Для верификации подключи и подтверди 2FA');openMfa(openVerification);return}
 const {body,close}=dialog('Подтвердить игровой ник');
 const e=field('Доказательства владения ником','textarea',{maxlength:2000,minlength:5,required:true,placeholder:'Например, когда играли, что строили, ссылки на старые скриншоты. Не указывайте пароли или личные данные.'});
 const photos=photoField();const f=el('form',{class:'form-grid'},notice('Заявку видят только вы и модерация.','error'),e.row,photos.row,el('button',{class:'btn primary',type:'submit'},'Отправить на проверку'));
 f.addEventListener('submit',ev=>{ev.preventDefault();working(f.querySelector('button'),async()=>{const id=await rpc('request_verification',{p_evidence:e.input.value});await attachRequest('verification',id,photos.input.files);close();toast('Заявка на галочку отправлена')})});
 body.append(f)
}
export async function openMyRequests(){
 if(!requireProfile())return;
 const {body}=dialog('Мои заявки');body.append(notice('Загрузка…'));
 try{
 const [n,v,p]=await Promise.all([
 query(state.db.from('nick_requests').select('*').eq('author_id',state.user.id).order('created_at',{ascending:false}).limit(100)),
 query(state.db.from('verification_requests').select('*').eq('author_id',state.user.id).order('created_at',{ascending:false}).limit(100)),
 query(state.db.from('posts').select('id,title,status,reason,created_at').eq('author_id',state.user.id).order('created_at',{ascending:false}).limit(100))
 ]);
 body.replaceChildren();
 for(const [title,rows,getName] of [['Ники',n.data,r=>r.nickname],['Верификация',v.data,()=>state.profile.nickname],['Истории',p.data,r=>r.title]]){
  body.append(el('h3',{},title));
  if(!rows.length)body.append(empty('Нет заявок'));
  for(const r of rows)body.append(el('div',{class:'queue-card'},el('div',{class:'row spread'},el('strong',{},getName(r)),statusBadge(r.status)),el('span',{class:'muted smalltext'},dateText(r.created_at)),r.reason?el('p',{class:'item-text'},r.reason):null))
 }
 }catch(e){body.replaceChildren(notice(safeError(e),'error'))}
}
// Public release versions are independent of asset cache-busting revisions.
function releaseVersion(value){return /^\d+\.\d+(?:\.\d+|[a-z])?$/.test(String(value||''))?String(value):null}
function sortReleases(data){
 return [...data].sort((a,b)=>{
  const av=releaseVersion(a.version),bv=releaseVersion(b.version);
  if(av&&bv){const parts=v=>{const m=v.match(/^(\d+)\.(\d+)(?:\.(\d+)|([a-z]))?$/);return [+m[1],+m[2],m[3]?+m[3]:m[4]?m[4].charCodeAt(0)-96:0]}; const aa=parts(av),bb=parts(bv);for(let i=0;i<3;i++){if(aa[i]!==bb[i])return bb[i]-aa[i]}}
  return String(b.date||'').localeCompare(String(a.date||''))
 });
}
function renderRelease(n){
 const version=releaseVersion(n.version),title=String(n.title||'Обновление');
 const block=el('article',{class:'news-item'},el('span',{class:'muted smalltext'},dateText(n.date)),el('strong',{},version?'Версия '+version+': '+title:title),el('div',{class:'item-text smalltext'},String(n.body||'')));
 if(n.url){try{const u=new URL(n.url,location.href);if(u.protocol==='https:'||u.origin===location.origin)block.append(el('a',{class:'textlink',href:u.href,target:'_blank',rel:'noopener noreferrer'},'Подробнее'))}catch{}}
 return block
}
function openReleaseArchive(rows){
 const {body,dialog:archive}=dialog('Обновления');
 archive.classList.add('news-archive-dialog');archive.setAttribute('aria-label','Полный журнал обновлений');
 const version=releaseVersion(rows[0]?.version);
 body.append(el('div',{class:'news-archive-intro'},el('div',{class:'eyebrow'},'Журнал версий'),el('strong',{},version?'Текущая версия '+version:'Все обновления'),el('p',{class:'muted smalltext'},'Все изменения SandPex — от новых версий до небольших исправлений.')));
 body.append(el('div',{class:'news-archive-list'},rows.length?rows.map(renderRelease):empty('Пока нет обновлений')));
}
function openReleaseComposer(target){
 if(!state.admin||!state.db)return;
 const {body,close}=dialog('Новое обновление');
 const version=field('Версия','input',{required:true,maxlength:24,placeholder:'2.0a'});
 const date=field('Дата','input',{type:'date',required:true,value:new Date().toISOString().slice(0,10)});
 const title=field('Название обновления','input',{required:true,maxlength:180,placeholder:'Например, Большое обновление'});
 const content=field('Список изменений','textarea',{required:true,maxlength:20000,rows:14,placeholder:'Подробно перечисли все изменения…'});
 const save=el('button',{class:'btn primary',type:'submit'},'Опубликовать обновление');
 const form=el('form',{class:'form-grid'},version.row,date.row,title.row,content.row,save);
 form.onsubmit=e=>{e.preventDefault();working(save,async()=>{
  const v=version.input.value.trim(),d=date.input.value,t=title.input.value.trim(),b=content.input.value.trim();
  if(!/^\\d+\\.\\d+(?:\\.\\d+|[a-z])?$/.test(v))throw Error('Проверь формат версии, например 2.0a');
  if(!d||!t||!b)throw Error('Заполни все поля');
  const {error}=await state.db.from('release_notes').insert({version:v,release_date:d,title:t,body:b,created_by:state.user.id});
  if(error)throw error;
  close();toast('Обновление добавлено в журнал');loadNews(target);
 })};
 body.append(form);
}
export async function loadNews(target){
 if(!target)return;
 const heading=$('news-open'),versionBadge=$('news-version'),add=$('news-add');
 if(heading){heading.disabled=true;heading.onclick=null}
 if(add){add.hidden=!state.admin;add.onclick=()=>openReleaseComposer(target)}
 if(versionBadge)versionBadge.hidden=true;
 try{
  const response=await fetch('news.json?v=78');if(!response.ok)throw Error();
  const data=await response.json();if(!Array.isArray(data))throw Error();
  let rows=data.filter(n=>n&&typeof n==='object');
  if(state.db){
   const {data:stored,error}=await state.db.from('release_notes').select('version,release_date,title,body,created_at').order('release_date',{ascending:false}).order('created_at',{ascending:false});
   if(error)throw error;
   rows=[...rows,...(stored||[]).map(n=>({version:n.version,date:n.release_date,title:n.title,body:n.body}))];
  }
  const unique=new Map();for(const n of rows)unique.set(String(n.version)+'|'+String(n.title),n);
  rows=sortReleases([...unique.values()]);
  const version=releaseVersion(rows[0]?.version);
  const recent=el('div',{class:'news-recent'},rows.length?rows.slice(0,3).map(renderRelease):el('p',{class:'muted smalltext'},'Пока нет обновлений'));
  target.replaceChildren(recent);
  if(heading){heading.disabled=false;heading.onclick=()=>openReleaseArchive(rows)}
  if(add)add.hidden=!state.admin;
  if(versionBadge&&version){versionBadge.textContent=version;versionBadge.hidden=false}
  if(rows.length>3){const all=el('button',{class:'news-all',type:'button','aria-haspopup':'dialog',onclick:()=>openReleaseArchive(rows)},'Все обновления · '+rows.length,el('span',{'aria-hidden':'true'},'›'));target.append(all)}
  refreshEventNews()
 }catch{
  target.replaceChildren(el('p',{class:'muted smalltext'},'Новости пока недоступны'),btn('Повторить',()=>loadNews(target),'ghost',true));
  if(heading){heading.disabled=false;heading.onclick=()=>loadNews(target)}
  if(add)add.hidden=!state.admin;
  refreshEventNews();
 }
}
export function openNickRequest(getCount){
 const {body,close}=dialog('Добавить ник');
 body.append(el('div',{class:'panel'},el('div',{class:'eyebrow'},'Всего на карте'),el('div',{class:'stat-line'},el('b',{},String(getCount())),el('span',{class:'muted'},'игровых ников'))));
 if(!state.db)body.append(notice('Приём заявок станет доступен после подключения базы данных.'));
 else if(!state.profile||!state.terms)body.append(notice('Отправить заявку может каждый игрок с подтверждённым Gmail. Это защищает карту от спама.'),btn('Войти / зарегистрироваться',()=>{close();openAccount()},'primary'));
 else{
  const n=field('Игровой ник','input',{required:true,maxlength:32,placeholder:'Ник игрока на SandPex'});
  const note=field('Комментарий (необязательно)','textarea',{maxlength:1000,placeholder:'Например, когда этот игрок играл на сервере'});
  const s=el('button',{class:'btn primary',type:'submit'},'Отправить запрос');
  const photos=photoField();const f=el('form',{class:'form-grid'},n.row,note.row,photos.row,s);
  f.addEventListener('submit',ev=>{ev.preventDefault();working(s,async()=>{const id=await rpc('submit_nick',{p_nickname:n.input.value,p_note:note.input.value});await attachRequest('nick',id,photos.input.files);close();toast('Запрос отправлен модератору')})});
  body.append(f)
 }

}
export async function getProfiles(ids){
 const unique=[...new Set(ids.filter(Boolean))];const result={};
 if(!unique.length||!state.db)return result;
 const batches=[];for(let i=0;i<unique.length;i+=100)batches.push(unique.slice(i,i+100));
 for(let i=0;i<batches.length;i+=4){const rows=await Promise.all(batches.slice(i,i+4).map(ids=>query(state.db.from('profiles').select('*').in('id',ids))));for(const {data} of rows)for(const p of data||[])result[p.id]=p}return result
}
const videoExt=/\.(mp4|webm|mov|avi)$/i;
const signer=createMediaSigner({
 scope:()=>[state.user?.id||'anon',state.profile?.id||'',state.staff,state.admin,state.profile?.restricted||false,lastToken||''].join(':'),
 sign:(bucket,paths)=>state.db.storage.from(bucket).createSignedUrls(paths,1800),
 validate:url=>{try{return new URL(url).origin===new URL(CONFIG.supabaseUrl).origin}catch{return false}}
});
export function resolveSignedMedia(bucket,path,options={}){return signer.resolve(bucket,path,options)}
let lazyObserver=null,lazyCleanup=null;const lazyTargets=new Map();
export function whenMediaVisible(node,load){
 if(typeof IntersectionObserver!=='function'){load();return}
 if(!lazyObserver){
  lazyObserver=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting&&entry.target.isConnected){const fn=lazyTargets.get(entry.target);lazyObserver.unobserve(entry.target);lazyTargets.delete(entry.target);fn?.()}},{rootMargin:'500px 0px'});
  // Avoid retaining a gallery or feed after navigation/rerendering.
  if(typeof MutationObserver==='function'){lazyCleanup=new MutationObserver(records=>{if(!records.some(r=>r.removedNodes.length))return;for(const [target] of lazyTargets)if(!target.isConnected&&records.some(r=>[...r.removedNodes].some(n=>n===target||n.contains?.(target)))){lazyObserver.unobserve(target);lazyTargets.delete(target)}});lazyCleanup.observe(document.body,{childList:true,subtree:true})}
 }
 lazyTargets.set(node,load);lazyObserver.observe(node)
}
export function lazyMediaImage(img,status,target,resolve){
 let pending=false,failed=false,ready=false;
 const setFailure=()=>{pending=false;failed=true;status.hidden=false;status.textContent='Не удалось загрузить. Нажми, чтобы повторить.';img.classList.remove('media-ready')};
 img.onload=()=>{pending=false;failed=false;ready=true;status.hidden=true;img.classList.add('media-ready')};img.onerror=setFailure;
 async function load(force=false){if(pending||ready&&!force)return;pending=true;failed=false;status.hidden=false;status.textContent='Загрузка…';try{const url=await resolve(force);img.src=url}catch{setFailure()}}
 whenMediaVisible(target,()=>load());return {retry(){if(failed){load(true);return true}return false},load}
}
export function videoAttachment(path,url,index,{local=false,editing=false}={}){
 const box=el('div',{class:'video-attachment'}),ext=path.split('.').at(-1).toLowerCase(),avi=ext==='avi',filename='Видео '+(index+1)+'.'+ext;
 const label=el('small',{class:'muted video-fallback',hidden:true},'Браузер не поддерживает воспроизведение этого видео. Можно скачать оригинал.');
 const video=el('video',{controls:!editing,preload:'none',playsinline:true,'aria-label':'Видео '+(index+1)});
 const download=btn('Скачать '+ext.toUpperCase(),()=>working(download,async()=>{if(editing)return;let signed;if(local&&url)signed=url;else{const {data,error}=await state.db.storage.from('memories').createSignedUrl(path,1800,{download:filename});if(error||!data?.signedUrl)throw Error('Не удалось скачать видео');signed=data.signedUrl;if(new URL(signed).origin!==new URL(CONFIG.supabaseUrl).origin)throw Error('Некорректная ссылка')}const a=el('a',{href:signed,download:filename});document.body.append(a);a.click();a.remove()}),'secondary',true);
 if(editing)download.disabled=true;
 const fallback=()=>{video.hidden=true;label.hidden=false;box.classList.add('video-download-card')};
 video.onerror=fallback;box.append(video,el('div',{class:'video-download-row'},el('span',{class:'muted smalltext'},'▶ '+ext.toUpperCase()),download),label);
 if(avi&&!video.canPlayType('video/x-msvideo')&&!video.canPlayType('video/avi'))fallback();
 else if(editing){video.classList.add('editor-video-placeholder');video.setAttribute('aria-label','Место вставки видео')}
 else if(url)video.src=url;else whenMediaVisible(box,async()=>{try{video.src=await resolveSignedMedia('memories',path)}catch{fallback()}});
 return box
}
export function imageViewer(items,index,{onReply=null,onTag=null,onManageTags=null,onFavorite=null,isFavorite=null,loadTags=null}={}){
 if(!items.length)return;
 const {body,dialog:d,close}=dialog('Просмотр фотографий');d.classList.add('image-viewer');const img=el('img',{alt:'',decoding:'async'}),stage=el('div',{class:'image-viewer-stage'},img),counter=el('span',{class:'viewer-counter'}),name=el('span',{class:'viewer-name'}),message=el('span',{class:'viewer-message',role:'status'});let zoom=false,seq=0,currentUrl=null;
 stage.append(message);
 const tagLayer=el('div',{class:'viewer-tag-layer','aria-label':'Игроки на фотографии',hidden:true});stage.append(tagLayer);
 let tagSequence=0;
 function placeTags(){
  if(img.hidden||!img.complete||!img.naturalWidth||!tagLayer.children.length){tagLayer.hidden=true;return}
  const a=img.getBoundingClientRect(),b=stage.getBoundingClientRect();
  tagLayer.style.left=(a.left-b.left+stage.scrollLeft-stage.clientLeft)+'px';tagLayer.style.top=(a.top-b.top+stage.scrollTop-stage.clientTop)+'px';
  tagLayer.style.width=a.width+'px';tagLayer.style.height=a.height+'px';tagLayer.hidden=false;
 }
 async function refreshTags(){
  const item=items[index],version=++tagSequence;tagLayer.replaceChildren();tagLayer.hidden=true;if(!loadTags)return;
  try{
   const tags=await loadTags(item);if(version!==tagSequence||!d.isConnected)return;
   for(const t of tags){
    const p=t.profile,wrap=el('div',{class:'viewer-tag-pin'+(t.x>.58?' pin-left':'')+(t.y>.55?' pin-above':'')});
    wrap.style.left=t.x*100+'%';wrap.style.top=t.y*100+'%';
    const dot=el('button',{class:'viewer-tag-dot',type:'button','aria-label':'Профиль '+p.nickname,'aria-expanded':'false'});
    const tip=el('div',{class:'viewer-tag-pop'},avatar(p),el('div',{class:'viewer-tag-copy'},profileLabel(p),el('small',{class:'muted'},p.legend?'Легенда SandPex':p.verified?'Подтверждённый игрок':'Игрок SandPex')));
    dot.onclick=e=>{e.stopPropagation();const active=!wrap.classList.contains('pin-open');for(const old of tagLayer.querySelectorAll('.pin-open')){old.classList.remove('pin-open');old.querySelector('button').setAttribute('aria-expanded','false')}wrap.classList.toggle('pin-open',active);dot.setAttribute('aria-expanded',String(active))};
    wrap.append(dot,tip);tagLayer.append(wrap)
   }placeTags()
  }catch{}
 }
 const tagObserver=typeof ResizeObserver==='function'?new ResizeObserver(placeTags):null;if(loadTags){tagObserver?.observe(img);tagObserver?.observe(stage)}
 const tagChanged=e=>{if(e.detail?.path===items[index]?.path)refreshTags()};
 if(loadTags)document.addEventListener('sandpex:photo-tags-change',tagChanged);
 d.addEventListener('close',()=>{tagSequence++;tagObserver?.disconnect();document.removeEventListener('sandpex:photo-tags-change',tagChanged)},{once:true});
 const setViewerIcon=(button,icon,label,pressed)=>{button.replaceChildren(glyph(icon));button.title=label;button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(pressed))};
 const prev=btn('‹',()=>show(index-1),'ghost'),next=btn('›',()=>show(index+1),'ghost'),zoomButton=btn(glyph('zoom-in'),()=>changeZoom(!zoom),'ghost'),full=btn(glyph('maximize'),()=>{const active=d.classList.toggle('viewer-fullscreen');setViewerIcon(full,active?'minimize':'maximize',active?'Выйти из полноэкранного режима':'На весь экран',active);if(zoom)changeZoom(true)},'ghost');
 zoomButton.classList.add('viewer-icon-button');full.classList.add('viewer-icon-button');
 setViewerIcon(zoomButton,'zoom-in','Увеличить',false);setViewerIcon(full,'maximize','На весь экран',false);
 const tag=onTag?btn(el('span',{class:'viewer-action-label'},glyph('user-tag'),'Отметить себя'),()=>onTag(items[index]),'primary'):null;
 if(tag)tag.classList.add('viewer-self-tag');
 const manageTags=onManageTags?btn(el('span',{class:'viewer-action-label'},glyph('edit'),'Отметки'),()=>onManageTags(items[index]),'secondary'):null;
 if(manageTags){manageTags.title='Редактировать отметки на этой фотографии';manageTags.classList.add('viewer-manage-tags')}
 const download=btn('Сохранить',()=>working(download,async()=>{const item=items[index],url=item.resolve?await item.resolve():item.src;if(!url)throw Error('Фото недоступно');const response=await fetch(url);if(!response.ok)throw Error('Не удалось скачать фото');const blob=await response.blob(),local=URL.createObjectURL(blob),a=el('a',{href:local,download:item.filename||item.alt||'photo'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(local),30000)}),'ghost');
 const heart=onFavorite?btn('♡ Любимые фото',async()=>{const item=items[index];await working(heart,async()=>{const saved=await onFavorite(item);if(saved!==undefined&&items[index]===item)setHeart(saved)})},'secondary'):null;
 function setHeart(saved){if(!heart)return;heart.textContent=saved?'♥ В любимых':'♡ В любимые';heart.classList.toggle('photo-favorite-active',saved);heart.setAttribute('aria-pressed',String(saved))}
 const reply=onReply?btn('Ответить на фото',()=>{const entry=items[index];close();onReply(entry)},'primary'):null;
 prev.title='Предыдущее фото';prev.setAttribute('aria-label','Предыдущее фото');next.title='Следующее фото';next.setAttribute('aria-label','Следующее фото');
 function changeZoom(value){zoom=value;stage.classList.toggle('zoomed',zoom);setViewerIcon(zoomButton,zoom?'zoom-out':'zoom-in',zoom?'Уменьшить':'Увеличить',zoom);img.style.width=zoom?Math.max(img.naturalWidth||0,stage.clientWidth*1.6)+'px':'';if(!zoom){stage.scrollLeft=0;stage.scrollTop=0}requestAnimationFrame(placeTags)}
 async function show(i){index=(i+items.length)%items.length;const item=items[index],version=++seq;refreshTags();changeZoom(false);currentUrl=null;img.hidden=true;img.removeAttribute('src');img.alt=item.alt;counter.textContent=(index+1)+' / '+items.length;name.textContent=item.alt||'';prev.hidden=next.hidden=items.length<2;zoomButton.disabled=download.disabled=true;message.hidden=false;message.textContent='Загрузка…';if(heart){setHeart(false);heart.disabled=!!isFavorite;if(isFavorite)Promise.resolve(isFavorite(item)).then(saved=>{if(seq===version&&d.isConnected)setHeart(saved)}).catch(()=>{}).finally(()=>{if(seq===version)heart.disabled=false})}
  try{const url=item.resolve?await item.resolve():item.src;if(version!==seq||!d.isConnected)return;if(!url||new URL(url,location.href).origin!==new URL(CONFIG.supabaseUrl).origin)throw Error('Фото недоступно');currentUrl=url;img.src=url;img.hidden=false;download.disabled=false}
  catch(e){if(version===seq){message.textContent=safeError(e);img.hidden=true}}
 }
 img.onclick=()=>changeZoom(!zoom);img.onload=()=>{if(!currentUrl)return;message.hidden=true;zoomButton.disabled=false;if(zoom)changeZoom(true);placeTags()};img.onerror=()=>{message.hidden=false;message.textContent='Не удалось загрузить фото';img.hidden=true;zoomButton.disabled=true};img.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();changeZoom(!zoom)}};img.tabIndex=0;
 d.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){e.preventDefault();show(index-1)}else if(e.key==='ArrowRight'){e.preventDefault();show(index+1)}});
 body.append(el('div',{class:'viewer-meta'},name,tag||manageTags?el('div',{class:'viewer-tag-actions'},tag,manageTags):null),stage,el('div',{class:'image-viewer-controls'},el('div',{class:'viewer-control-group'},prev,counter,next),el('div',{class:'viewer-control-group'},zoomButton,full,download),reply,heart));show(index)
}
export function mediaGrid(paths,{onReply=null,onTag=null,onManageTags=null,onFavorite=null,isFavorite=null,loadTags=null,sizes={}}={}){
 const grid=el('div',{class:'attachment-grid'}),images=[];
 for(const [i,path] of (paths||[]).entries()){
  const isVideo=videoExt.test(path),wrapper=el('div',{class:'media-item','data-media-index':i+1,'data-media-kind':isVideo?'video':'photo'});
  if(isVideo)wrapper.append(videoAttachment(path,null,i));
  else{
   const entry={path,alt:'Скриншот '+(i+1),filename:'Скриншот '+(i+1)+'.'+path.split('.').at(-1),resolve(force=false){return resolveSignedMedia('memories',path,{force})}},index=images.length;images.push(entry);
   const dim=sizes?.[path],known=Array.isArray(dim)&&dim.length===2&&dim.every(n=>Number.isInteger(n)&&n>0&&n<=99999),img=el('img',{class:'lazy-media-image',alt:entry.alt,loading:'lazy',decoding:'async',...(known?{width:dim[0],height:dim[1]}:{})});if(known)img.style.aspectRatio='auto '+dim[0]+' / '+dim[1];
   const status=el('span',{class:'lazy-media-status',role:'status'},'Загрузка…'),photo=el('button',{class:'media-zoom',type:'button',title:'Увеличить фотографию','aria-label':'Увеличить фотографию '+(i+1)},img,status);
   const loader=lazyMediaImage(img,status,photo,entry.resolve);photo.onclick=()=>{if(!loader.retry())imageViewer(images,index,{onReply,onTag,onManageTags,onFavorite,isFavorite,loadTags})};wrapper.append(photo);
  }grid.append(wrapper)
 }return grid
}
export async function openModeration(target=null){
 if(!state.staff||!state.db){toast('Доступ только модерации','error');return}
 const body=target instanceof HTMLElement?target:dialog('Запросы · модерация').body;let type='nick';
 const content=el('div',{class:'stack'}),tabs=el('div',{class:'row'});let renderVersion=0;
 const render=async()=>{const requestVersion=++renderVersion,viewType=type;
  tabs.replaceChildren(...[['nick','Ники'],['post','Посты'],['verification','Галочки']].map(([k,label])=>btn(label,()=>{type=k;render()},k===type?'primary':'secondary',true)));
  content.replaceChildren(notice('Загрузка…'));
  try{
   const table={nick:'nick_requests',post:'posts',verification:'verification_requests'}[type];
   const [pending,revisionResult]=await Promise.all([query(state.db.from(table).select('*').eq('status','pending').order('created_at').limit(100)),viewType==='post'?query(state.db.from('post_revisions').select('*,posts!inner(id,author_id,status,created_at)').eq('status','pending').eq('posts.status','approved').order('updated_at').limit(100)):Promise.resolve({data:[]})]);
   const rows=pending.data.concat(revisionResult.data.map(r=>({...r,id:r.post_id,author_id:r.posts.author_id,created_at:r.updated_at,revision:true})));
   if(requestVersion!==renderVersion)return;
   const folderTask=viewType==='post'?import('./gallery.js?v=78').then(m=>m.folderSummaries([...new Set(rows.map(r=>r.id))])):Promise.resolve({});
   const [profiles,ticketResult,foldersById,editorModule]=await Promise.all([getProfiles(rows.map(r=>r.author_id)),rows.length?query(state.db.from('support_tickets').select('id,reference').eq('category',viewType).in('reference',rows.map(r=>r.id))):Promise.resolve({data:[]}),folderTask,viewType==='post'?import('./rich-editor.js?v=78'):Promise.resolve(null)]);
   const tickets=ticketResult.data;
   if(requestVersion!==renderVersion)return;content.replaceChildren();
   if(!rows.length){content.append(empty('Новых запросов нет'));return}
   for(const r of rows){
    const choice=viewType==='verification'?el('select',{class:'search','aria-label':'Тип галочки'},el('option',{value:'single'},'✓ Обычная галочка'),el('option',{value:'double'},'✓✓ Двойная галочка'),el('option',{value:'auto'},'Автоматически по карте')):null;const reason=field('Причина отказа (необязательно)','input',{maxlength:1000,placeholder:'Комментарий модератора'});
    const card=el('div',{class:'queue-card'},el('div',{class:'row spread'},profileLabel(profiles[r.author_id]),el('span',{class:'muted smalltext'},dateText(r.created_at))),el('div',{class:'queue-title'},viewType==='nick'?r.nickname:viewType==='post'?r.title:'Подтверждение '+(profiles[r.author_id]?.nickname||'')),el('div',{class:'item-text'},viewType==='nick'?r.note:viewType==='post'?'':r.evidence));
    if(viewType==='post'){if(r.revision)card.append(notice('Правки к опубликованному посту. До принятия исходный пост остаётся в ленте.'));const {formattedPost}=editorModule;const grid=mediaGrid(r.media_paths,{sizes:r.media_sizes});const folders=foldersById[r.id]||[];card.append(formattedPost(r,text=>document.createTextNode(text),grid,folders));if(grid.children.length)card.append(grid);}
    let x,y;
    if(viewType==='nick'){
     x=field('X на карте (необязательно)','input',{type:'number',step:'any',placeholder:'Автоматически'});y=field('Y на карте','input',{type:'number',step:'any',placeholder:'Автоматически'});card.append(x.row,y.row)
    }
    const act=async(yes,b)=>working(b,async()=>{
      const args={p_id:r.id,p_approve:yes,p_reason:reason.input.value};
      if(viewType==='verification')args.p_badge=choice.value;
      if(viewType==='nick'){args.p_x=x.input.value===''?null:Number(x.input.value);args.p_y=y.input.value===''?null:Number(y.input.value)}
      if(r.revision){args.p_updated_at=r.updated_at;await rpc('review_post_revision',args)}else await rpc({nick:'review_nick',post:'review_post',verification:'review_verification_badge'}[viewType],args);toast(yes?'Запрос принят':'Запрос отклонён');window.dispatchEvent(new CustomEvent('sandpex:moderated'));await render()
    });
    const accept=btn(viewType==='verification'?'Выдать галочку':'Принять',()=>act(true,accept),'primary',true),reject=btn('Отказать',()=>act(false,reject),'danger',true);
    const ticket=tickets.find(t=>t.reference===r.id);card.append(...(choice?[choice]:[]),reason.row,el('div',{class:'row'},accept,reject,ticket?el('a',{class:'btn secondary small',href:'moderation.html?section=support&scope=all&ticket='+ticket.id},'Обращение #'+ticket.id):null));if(requestVersion!==renderVersion)return;content.append(card)
   }
  }catch(e){if(requestVersion===renderVersion)content.replaceChildren(notice(safeError(e),'error'))}
 };
 body.append(tabs,content);render()
}
export function applyTheme(theme){document.documentElement.dataset.theme=theme==='dark'?'dark':'light';preference('theme',document.documentElement.dataset.theme);document.documentElement.style.colorScheme=document.documentElement.dataset.theme;window.dispatchEvent(new Event('sandpex:theme'))}
document.documentElement.dataset.theme=preference('theme')==='dark'?'dark':'light';
export function termsForm(after){const check=el('input',{type:'checkbox',required:true}),submit=el('button',{class:'btn primary',type:'submit'},'Принять и продолжить'),f=el('form',{class:'form-grid'},notice('Прочитай действующую редакцию соглашения. Согласие сохранится в аккаунте.','error'),el('a',{class:'textlink',href:'terms.html',target:'_blank',rel:'noopener'},'Пользовательское соглашение и конфиденциальность'),el('label',{class:'consent-row'},check,'Я прочитал(а) и принимаю условия'),submit);f.onsubmit=e=>{e.preventDefault();working(submit,async()=>{if(!check.checked)return;await rpc('accept_terms_version',{p_version:'2026-12-08-v4'});state.terms=true;await after()})};return f}
export function photoField(){return field('Фотографии (до 4, до 5 МБ каждая)','input',{type:'file',multiple:true,accept:'image/jpeg,image/png,image/webp'})}
export async function uploadSupport(files){const result=[];const list=[...files];if(list.length>4)throw Error('До четырёх фотографий');for(const f of list){const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f.type];if(!ext||f.size>5242880)throw Error('JPG, PNG или WebP до 5 МБ')}
 try{for(const f of list){const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f.type],path=state.user.id+'/'+crypto.randomUUID()+'.'+ext;const {error}=await state.db.storage.from('support-media').upload(path,f,{contentType:f.type,upsert:false});if(error)throw error;result.push(path)}return result}catch(e){if(result.length)await state.db.storage.from('support-media').remove(result);throw e}}
export async function attachRequest(category,id,files){if(!files?.length)return;let paths=[];try{const {data:t}=await query(state.db.from('support_tickets').select('id').eq('category',category).eq('reference',id).single());paths=await uploadSupport(files);await rpc('send_support',{p_ticket:t.id,p_body:'Фотографии к заявке',p_files:paths})}catch(e){if(paths.length)await state.db.storage.from('support-media').remove(paths);toast('Заявка создана, но фото не загрузились. Добавьте их в разделе обращений.','error')}}
export async function supportImages(paths){const box=el('div',{class:'attachment-grid'});for(const path of paths||[]){const {data,error}=await state.db.storage.from('support-media').createSignedUrl(path,600);if(!error&&data?.signedUrl)box.append(el('img',{src:data.signedUrl,alt:'Фото обращения',loading:'lazy'}))}return box}
export function openReport(subject,reference=null){if(!state.user||!state.profile||!state.terms){openAccount();return}const {body,close}=dialog('Жалоба / обращение'),title=field('Тема','input',{required:true,maxlength:200,value:subject||''}),message=field('Что случилось?','textarea',{required:true,maxlength:3000}),photos=photoField(),submit=el('button',{class:'btn primary',type:'submit'},'Отправить'),f=el('form',{class:'form-grid'},notice('Обращение и фото видят только вы и модерация.','error'),title.row,message.row,photos.row,submit);f.onsubmit=e=>{e.preventDefault();working(submit,async()=>{const paths=await uploadSupport(photos.input.files);try{const id=await rpc('create_ticket',{p_category:reference?'report':'support',p_subject:title.input.value,p_body:message.input.value,p_reference:reference,p_files:paths});close();location.href='messages.html?tab=support&ticket='+id}catch(e){if(paths.length)await state.db.storage.from('support-media').remove(paths);throw e}})};body.append(f)}
const infoBadge=(button,n)=>{button.querySelector('.nav-count')?.remove();if(n>0)button.append(el('span',{class:'nav-count'},n>99?'99+':n))}
let statsPromise=null,statsAt=0;
export async function getStats(force=false){if(!state.db)return null;if(!force&&state.stats&&Date.now()-statsAt<60000)return state.stats;if(statsPromise)return statsPromise;statsPromise=rpc('dashboard_stats').then(s=>{state.stats=s;statsAt=Date.now();return s}).finally(()=>statsPromise=null);return statsPromise}
let notificationAt=0,lastUnreadMessages=null,notificationChannel=null,notificationUser=null,notificationPanel=null,notifyRows=[],constellationPending=[],notificationBusy=false,notificationQueued=false,lastNotificationId=null,notifyAudio=null,realtimeActive=false;
function unlockNotificationSound(){try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;notifyAudio ||= new AC();if(notifyAudio.state==='suspended')notifyAudio.resume().catch(()=>{})}catch{}}
document.addEventListener('pointerdown',unlockNotificationSound,{passive:true});document.addEventListener('keydown',unlockNotificationSound,{passive:true});
export function playNotificationSound(force=false){if(force&&(!notifyAudio||notifyAudio.state!=='running')){unlockNotificationSound();notifyAudio?.resume().then(()=>playNotificationSound(true)).catch(()=>{});return}if(!force&&preference('notification-sound')==='off')return;try{if(!notifyAudio||notifyAudio.state!=='running')return;const start=notifyAudio.currentTime;for(const [i,f] of [523.25,659.25].entries()){const o=notifyAudio.createOscillator(),g=notifyAudio.createGain(),t=start+i*.145;o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.045,t+.038);g.gain.exponentialRampToValueAtTime(.0001,t+.38);o.connect(g);g.connect(notifyAudio.destination);o.start(t);o.stop(t+.4)}}catch{}}
function renderNotificationList(){const p=notificationPanel;if(!p?.isConnected)return;p.replaceChildren();const pendingIds=new Set(constellationPending.map(q=>q.id));for(const q of constellationPending){const row=el('div',{class:'notification constellation-request unread'},el('div',{class:'constellation-request-heading'},el('span',{class:'constellation-request-star','aria-hidden':'true'},'✧'),el('div',{},el('strong',{},(q.sender||'Игрок')+' предлагает создать связь'),el('small',{class:'muted'},'Созвездие SandPex · '+dateText(q.created_at)))));const respond=async yes=>{const result=await rpc('constellation_respond',{request_id:q.id,accept_link:yes});window.dispatchEvent(new Event('sandpex:connections-changed'));await refreshNotifications(false);toast(result==='accepted'?'Связь подтверждена':result==='declined'?'Запрос отклонён':'Запрос уже закрыт')};const accept=btn('Принять',()=>working(accept,()=>respond(true)),'primary',true),decline=btn('Отклонить',()=>working(decline,()=>respond(false)),'ghost',true);row.append(el('div',{class:'row'},accept,decline));p.append(row)}
 for(const n of notifyRows){if(n.kind==='message')continue;if(n.kind==='constellation_request'&&pendingIds.has(n.link?.split('request=')[1]))continue;const link=/^(saddit|support|messages|chess|connections|achievements)\.html(?:[?#]|$)/.test(n.link)?n.link:'saddit.html';const content=notificationStatus(n.kind==='constellation_request'?n.text+' · запрос закрыт':n.text),item=el('a',{class:'notification '+(!n.read_at?'unread':''),href:link},el('div',{class:'notification-title'},el('strong',{},content.text),content.badge),el('small',{class:'muted'},dateText(n.created_at)+' · '+timeText(n.created_at)));item.onclick=async e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();try{if(!n.read_at){await rpc('read_notification',{p_id:n.id});n.read_at=new Date().toISOString();item.classList.remove('unread');await refreshNotifications(false)}location.href=link}catch(err){toast(safeError(err),'error')}};p.append(item)}if(!p.childNodes.length)p.append(empty('Нет уведомлений'))}
export async function refreshNotifications(sound=true,force=true){const id=state.profile?.id;if(!id||!state.db)return;if(!force&&(notificationBusy||Date.now()-notificationAt<10000))return;if(notificationBusy){notificationQueued=true;return}notificationBusy=true;try{
 const [rows,count,requests,unreadMessages]=await Promise.all([query(state.db.from('notifications').select('id,user_id,kind,text,link,read_at,created_at').eq('user_id',id).neq('kind','message').order('id',{ascending:false}).limit(75)),query(state.db.from('notifications').select('id',{count:'exact',head:true}).eq('user_id',id).neq('kind','message').is('read_at',null)),rpc('constellation_pending').catch(()=>null),query(state.db.from('messages').select('id',{count:'exact',head:true}).eq('recipient_id',id).is('read_at',null).is('deleted_at',null))]);
 if(state.profile?.id!==id)return;notificationAt=Date.now();notifyRows=rows.data||[];constellationPending=requests||[];
 const newest=notifyRows[0]?.id??0;const key='sandpex-last-notification-'+id;let stored=0;try{stored=Number(localStorage.getItem(key))||0}catch{}
 const previous=Math.max(lastNotificationId||0,stored);for(const n of notifyRows.slice().reverse())if(n.kind==='achievement'&&!n.read_at&&Number(n.id)>previous&&(previous>0||Date.now()-Date.parse(n.created_at)<120000)){const [icon,...parts]=n.text.split(' · ');showAchievementToast(parts.join(' · ')||n.text,parts.length?icon:'🏆')}
 if(lastNotificationId!==null&&newest>lastNotificationId){if(sound&&newest>stored&&notifyRows.some(n=>!n.read_at&&n.id>Math.max(lastNotificationId,stored)))playNotificationSound();window.dispatchEvent(new CustomEvent('sandpex:notification',{detail:notifyRows[0]}))}
 lastNotificationId=Math.max(newest,lastNotificationId||0,stored);try{localStorage.setItem(key,String(lastNotificationId))}catch{}
 if(lastUnreadMessages!==null&&(unreadMessages.count||0)>lastUnreadMessages){if(sound)playNotificationSound();window.dispatchEvent(new CustomEvent('sandpex:notification',{detail:{kind:'message'}}))}lastUnreadMessages=unreadMessages.count||0;if($('notifications'))infoBadge($('notifications'),count.count||0);if($('chat'))infoBadge($('chat'),lastUnreadMessages);renderNotificationList();
 }catch(e){console.warn('Уведомления временно недоступны')}finally{notificationBusy=false;if(notificationQueued){notificationQueued=false;setTimeout(()=>refreshNotifications(),0)}}}
function watchNotifications(){const id=state.profile?.id||null;if(id===notificationUser)return;if(notificationChannel&&state.db)state.db.removeChannel(notificationChannel);notificationChannel=null;notificationUser=id;notificationAt=0;lastNotificationId=null;lastUnreadMessages=null;notifyRows=[];constellationPending=[];realtimeActive=false;if(!id){if($('chat'))infoBadge($('chat'),0);return}setTimeout(()=>{if(notificationUser===id)refreshNotifications(false,false)},800);try{notificationChannel=state.db.channel('saddit-inbox-'+id).on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'user_id=eq.'+id},()=>refreshNotifications()).on('postgres_changes',{event:'UPDATE',schema:'public',table:'notifications',filter:'user_id=eq.'+id},()=>refreshNotifications(false)).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'recipient_id=eq.'+id},()=>refreshNotifications()).on('postgres_changes',{event:'UPDATE',schema:'public',table:'messages',filter:'recipient_id=eq.'+id},()=>refreshNotifications(false)).subscribe(status=>{if(notificationUser===id){realtimeActive=status==='SUBSCRIBED';if(realtimeActive)refreshNotifications(true,false)}})}catch{}}
export async function refreshBadges(force=false){try{if(state.profile)refreshNotifications(true,false);if(state.staff&&$('requests')){const s=await getStats(force===true);if(s){const {count}=await query(state.db.from('post_revisions').select('post_id',{count:'exact',head:true}).eq('status','pending'));infoBadge($('requests'),(s.requests||0)+(count||0))}}}catch(e){console.warn('Счётчики недоступны')}}
export async function openNotifications(){if(!state.profile){openAccount();return}const {body,dialog:d}=dialog('Уведомления');const list=el('div',{class:'stack'},notice('Загрузка…'));notificationPanel=list;const mark=btn('Отметить все прочитанными',()=>working(mark,async()=>{await rpc('read_notifications');await refreshNotifications(false)}),'secondary',true);const sound=btn(preference('notification-sound')==='off'?'🔇 Включить звук':'🔔 Звук включён',()=>{const on=preference('notification-sound')==='off';preference('notification-sound',on?'on':'off');sound.textContent=on?'🔔 Звук включён':'🔇 Включить звук';if(on){unlockNotificationSound();playNotificationSound(true)}},'ghost',true);body.append(el('div',{class:'row'},mark,sound),list);d.addEventListener('close',()=>{if(notificationPanel===list)notificationPanel=null});renderNotificationList();await refreshNotifications(false);try{const {data:suggested}=await query(state.db.from('profiles').select('*').neq('id',state.profile.id).eq('restricted',false).limit(4));if(suggested.length){body.append(el('h3',{},'Возможно, вы знакомы'));for(const p of suggested)body.append(el('div',{class:'row'},avatar(p),profileLabel(p)))}}catch(e){console.warn('Рекомендации недоступны')}}
export function updateHomeLink(){
 const nav=document.querySelector('.nav');if(!nav)return;
 const u=new URL(location.href),home=u.pathname.endsWith('/saddit.html')&&!['post','profile','me','community','people'].some(k=>u.searchParams.has(k));
 const existing=nav.querySelector('.nav-home');
 if(home||document.body.classList.contains('map-page')){existing?.remove();return}
 if(!existing)nav.prepend(el('a',{class:'nav-home',href:'saddit.html',title:'На главную: воспоминания'},glyph('arrow'),el('span',{},'На главную')));
}
// Keep the full set of site actions without letting the phone header wrap.
function installPhoneNavigation(nav){
 if(!nav||nav.classList.contains('phone-ready'))return;
 const query=matchMedia('(max-width: 850px)'),menu=el('details',{class:'phone-nav'}),summary=el('summary',{'aria-label':'Меню сайта',title:'Меню сайта'}),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 for(const y of [6,12,18]){const line=document.createElementNS(svg.namespaceURI,'path');line.setAttribute('d','M4 '+y+'h16');svg.append(line)}summary.append(svg);
 const panel=el('div',{class:'phone-nav-panel'}),settingsLink=el('a',{class:'btn ghost phone-settings',href:'settings.html'},'⚙ Настройки');
 const movable=[nav.querySelector('.navlinks'),$('add-nick'),$('chess-link'),$('requests')].filter(Boolean).map(node=>{const marker=document.createComment('phone-nav');node.before(marker);return {node,marker}});
 menu.append(summary,panel);nav.append(menu);
 function arrange(){menu.open=false;nav.classList.toggle('phone-ready',query.matches);if(query.matches){for(const {node} of movable)panel.append(node);panel.append(settingsLink)}else for(const {node,marker} of movable)marker.after(node)}
 arrange();query.addEventListener('change',arrange);
 panel.addEventListener('click',e=>{if(e.target.closest('a,button'))menu.open=false});
 document.addEventListener('pointerdown',e=>{if(menu.open&&!menu.contains(e.target))menu.open=false},true);
 menu.addEventListener('keydown',e=>{if(e.key==='Escape'){menu.open=false;summary.focus()}});
 if(!document.querySelector('link[href*="mobile.css"]'))document.head.append(el('link',{rel:'stylesheet',href:'assets/mobile.css?v=99'}));
}
let headerBadgeTimer=0;
function scheduleHeaderBadges(){if(headerBadgeTimer)return;headerBadgeTimer=setTimeout(()=>{headerBadgeTimer=0;if(state.staff&&!document.hidden)refreshBadges()},1800)}
export function installHeader(){
 const account=$('account'),requests=$('requests'),nav=document.querySelector('.nav'),spacer=nav?.querySelector('.navspacer');
 updateHomeLink();window.addEventListener('popstate',updateHomeLink);window.addEventListener('pageshow',updateHomeLink);
 if(account){account.disabled=true;account.textContent='…';account.onclick=()=>{if(!state.ready&&!state.error){if(readHeaderHint())location.href='saddit.html?me=1';return}if(state.error&&!state.db)location.reload();else if(state.user&&state.profile&&state.terms)location.href='saddit.html?me=1';else openAccount()}}
 if(requests){requests.textContent='Модерация';requests.onclick=()=>location.href='moderation.html';}
 const make=(id,title,icon,href,action)=>{let b=$(id);if(!b){b=href?el('a',{id,class:'btn ghost nav-icon',href,title,'aria-label':title},icon):el('button',{id,class:'btn ghost nav-icon',type:'button',title,'aria-label':title},icon);nav.insertBefore(b,account||null)}else{b.textContent=icon;b.title=title;b.setAttribute('aria-label',title);b.classList.add('nav-icon')}if(action)b.onclick=action;return b};
 const chats=make('chat','Сообщения','▱','messages.html',()=>location.href='messages.html');
 make('notifications','Уведомления','♧',null,openNotifications);
 const settings=make('settings','Настройки','⚙','settings.html',null);const mobile=matchMedia('(max-width: 850px)');const placeSettings=()=>{settings.classList.toggle('floating-settings',!mobile.matches);if(mobile.matches)nav.append(settings);else document.body.append(settings)};placeSettings();mobile.addEventListener('change',placeSettings);$('support-link')?.remove();installPhoneNavigation(nav);
 const update=()=>{
 const hint=(!state.ready||state.error)&&!state.profile?readHeaderHint():null,profile=state.profile||hint;
 if(account){account.disabled=!state.ready&&!hint;account.replaceChildren(profile?.avatar_path?(state.profile&&state.db?avatar(state.profile):hintAvatar(profile)):el('span',{class:'account-icon','aria-hidden':'true'}),el('span',{class:'account-name'},profile?.nickname||(state.error?'Повторить':!state.ready?'Подключение…':state.user?'Профиль':'Войти')));account.title=hint?'Проверяем профиль…':state.user?'Мой профиль':'Войти';account.dataset.signedIn=String(!!(profile&&(hint||state.terms)))}
 if(requests)requests.hidden=!(state.staff||state.owner||['admin','moder'].includes(state.profile?.role)||hint?.staff);setEventAdmin(state.admin);
 watchNotifications();if(state.user){if(state.staff&&$('requests'))scheduleHeaderBadges();}else{if($('notifications'))infoBadge($('notifications'),0);if(requests)infoBadge(requests,0)}
 };
 subscribe(update);update();
 if(!document.querySelector('link[href*="next.css"]'))document.head.append(el('link',{rel:'stylesheet',href:'assets/next.css?v=114'}));
 import('./community-next.js?v=83').then(m=>{m.installCommunityHeader();subscribe(()=>document.dispatchEvent(new Event('sandpex:next-auth')))}).catch(e=>console.warn('Community tools unavailable',e));
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js?v=81').catch(()=>{});
 let visitUser=null;
 const recordVisit=()=>{const uid=state.profile?.id;if(!uid||!state.terms||uid===visitUser)return;visitUser=uid;setTimeout(async()=>{
  if(state.profile?.id!==uid||!state.terms||document.hidden)return;pulseIfNeeded();
  const day=new Date().toISOString().slice(0,10),key='sandpex-visit:'+uid;let recorded=false;try{recorded=sessionStorage.getItem(key)===day}catch{}
  if(!recorded){try{await rpc('record_project_visit');sessionStorage.setItem(key,day)}catch{}}
  await refreshAchievementsOnce();
 },1800)};subscribe(recordVisit);recordVisit();

 if(!preference('cookies')){const box=el('aside',{class:'cookie-banner',role:'region','aria-label':'Файлы cookie'},el('div',{},el('strong',{},'Файлы cookie'),el('p',{},'Мы сохраняем тему и настройки на этом устройстве. Рекламных и аналитических cookie нет.')),el('a',{class:'textlink',href:'terms.html'},'Подробнее'));const ok=btn('Понятно',()=>{preference('cookies','essential');box.remove()},'primary',true);box.append(ok);document.body.append(box)}

 window.addEventListener('sandpex:moderated',()=>refreshBadges(true));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshNotifications(true,false)});window.addEventListener('focus',()=>refreshNotifications(true,false));window.addEventListener('online',()=>refreshNotifications(true,false));
 setInterval(()=>{if(!document.hidden&&state.profile&&!realtimeActive)refreshNotifications(true,false)},15000);
 setInterval(()=>{if(!document.hidden&&state.profile&&realtimeActive)refreshNotifications(true,false)},60000);
 setInterval(()=>{if(document.visibilityState==='visible'&&state.user){refreshBadges();if(state.profile&&state.terms)pulseIfNeeded()}},60000);
}
// Shared context actions: right click, keyboard or a deliberate touch hold.
let activeContextMenu=null;
export function closeContextMenu(){
 if(!activeContextMenu)return;
 try{activeContextMenu.hidePopover()}catch{}
 activeContextMenu.remove();activeContextMenu=null;
}
const isEditable=target=>!!target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
document.addEventListener('pointerdown',e=>{if(activeContextMenu&&!activeContextMenu.contains(e.target))closeContextMenu()},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeContextMenu){e.preventDefault();closeContextMenu()}});
window.addEventListener('resize',closeContextMenu);
window.addEventListener('pagehide',closeContextMenu);
document.addEventListener('contextmenu',e=>{
 if(!isEditable(e.target)&&matchMedia('(pointer: coarse), (hover: none)').matches)e.preventDefault();
});
function openContextMenu(x,y,actions,owner){
 closeContextMenu();
 if(!actions.length)return false;
 const selection=window.getSelection?.();
 if(selection?.anchorNode&&owner.contains(selection.anchorNode)&&!isEditable(selection.anchorNode.parentElement))selection.removeAllRanges();
 const menu=el('div',{class:'chat-context-menu',role:'menu','aria-label':'Действия',popover:'manual'});
 for(const [name,icon,action,danger=false] of actions){
  const b=el('button',{type:'button',role:'menuitem',class:'chat-menu-item'+(danger?' danger-text':''),onclick:()=>{closeContextMenu();working(b,action)}},glyph(icon),name);
  menu.append(b);
 }
 (owner.closest('dialog[open]')||document.body).append(menu);
 activeContextMenu=menu;
 try{menu.showPopover()}catch{menu.removeAttribute('popover')}
 const r=menu.getBoundingClientRect();
 menu.style.left=Math.max(8,Math.min(x,innerWidth-r.width-8))+'px';
 menu.style.top=Math.max(8,Math.min(y,innerHeight-r.height-8))+'px';
 menu.firstElementChild?.focus({preventScroll:true});
 return true;
}
export function attachContext(node,actions){
 node.dataset.contextTarget='';
 if(!node.matches('button,a,[tabindex]'))node.tabIndex=0;
 let timer=0,origin=null,held=false;
 const stop=()=>{clearTimeout(timer);timer=0;origin=null};
 const belongs=e=>e.target?.closest?.('[data-context-target]')===node&&!isEditable(e.target);
 const ownControl=e=>{const control=e.target.closest('button,summary,label,[role="button"]');return !control||control===node||control.matches('.pin-preview,.item-text button')};
 const show=(x,y)=>node.isConnected&&openContextMenu(x,y,actions(),node);
 node.addEventListener('contextmenu',e=>{
  if(!belongs(e)||!ownControl(e))return;
  e.preventDefault();e.stopPropagation();const touchHold=!!origin||e.pointerType==='touch'||e.pointerType==='pen';stop();
  if(held&&activeContextMenu)return;
  if(show(e.clientX,e.clientY)&&touchHold)held=true;
 });
 node.addEventListener('pointerdown',e=>{
  if(!belongs(e))return;
  stop();held=false;
  if((e.pointerType!=='touch'&&e.pointerType!=='pen')||e.isPrimary===false||e.button>0||!ownControl(e))return;
  origin={x:e.clientX,y:e.clientY,id:e.pointerId};
  timer=setTimeout(()=>{if(origin){held=show(origin.x,origin.y)}stop()},500);
 });
 node.addEventListener('pointermove',e=>{if(origin&&e.pointerId===origin.id&&Math.hypot(e.clientX-origin.x,e.clientY-origin.y)>12)stop()});
 for(const type of ['pointerup','pointercancel','pointerleave'])node.addEventListener(type,stop);
 node.addEventListener('click',e=>{if(belongs(e)&&ownControl(e)&&held){e.preventDefault();e.stopImmediatePropagation();held=false}},true);
 node.addEventListener('keydown',e=>{if(belongs(e)&&ownControl(e)&&(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')){e.preventDefault();e.stopPropagation();const r=node.getBoundingClientRect();show(r.left+12,r.top+12)}});
 return node;
}
export async function copyText(value,isLink=false){
 const text=String(value??'');
 try{await navigator.clipboard.writeText(text);toast(isLink?'Ссылка скопирована':'Текст скопирован');return}catch{}
 // The clipboard permission may be denied. Keep a selectable multiline fallback.
 const {body}=dialog(isLink?'Скопировать ссылку':'Скопировать текст');
 const input=el(isLink?'input':'textarea',{class:'search copy-fallback',readonly:true,'aria-label':isLink?'Ссылка':'Текст',rows:5});
 input.value=text;
 body.append(notice('Выдели текст и выбери «Копировать».', 'info'),input);
 input.focus();input.select();
}
export function copyLink(url){return copyText(url,true)}

