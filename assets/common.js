import { CONFIG } from './config.js';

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
export function field(label,tag='input',attributes={}){
 const x=el(tag,attributes);return {row:el('label',{class:'field'},label,x),input:x};
}
export function notice(text,kind=''){return el('div',{class:'notice '+kind},text)}
export function empty(text){return el('div',{class:'empty'},text)}
let toastTimer;
export function toast(text,kind=''){
 document.querySelector('.toast')?.remove();const n=el('div',{class:'toast '+kind,role:'status'},text);
 document.body.append(n);clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.remove(),4200);
}
export function dialog(title){
 const body=el('div',{class:'dialog-body'}),d=el('dialog',{class:'dialog'});
 d.append(el('div',{class:'dialog-head'},el('h2',{},title),btn('✕',()=>d.close(),'ghost',true)),body);
 document.body.append(d);d.showModal();d.addEventListener('close',()=>d.remove(),{once:true});
 return {body,dialog:d,close:()=>d.close()};
}
export function safeError(e){return String(e?.message||e||'Не удалось выполнить действие').slice(0,320)}
export async function working(button,fn){
 if(button.disabled)return;button.disabled=true;
 try{return await fn()}catch(e){toast(safeError(e),'error')}finally{button.disabled=false}
}
export const state={db:null,user:null,profile:null,admin:false,ready:false,error:null};
const callbacks=new Set();let authGeneration=0;let initialization=null;
export function subscribe(fn){callbacks.add(fn);return()=>callbacks.delete(fn)}
function changed(){for(const f of callbacks){try{f(state)}catch(e){console.error(e)}}}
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
export async function refreshAuth(){
 const version=++authGeneration;
 if(!state.db){state.ready=true;changed();return}
 try{
 const {data,error}=await state.db.auth.getUser();
 if(version!==authGeneration)return;
 state.user=error?null:data?.user||null;state.profile=null;state.admin=false;
 if(state.user){
  const [p,a]=await Promise.all([state.db.from('profiles').select('id,nickname,verified,created_at').eq('id',state.user.id).maybeSingle(),state.db.rpc('is_admin')]);
  if(version!==authGeneration)return;
  state.profile=p.data||null;state.admin=a.data===true&&!a.error;
 }
 }catch(e){state.error=safeError(e);state.user=null;state.admin=false;state.profile=null}
 state.ready=true;changed();
}
export async function init(){
 if(initialization)return initialization;
 initialization=(async()=>{
  if(!configured()){state.ready=true;changed();return state}
  try{
   const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm');
   // The client receives only a publishable key. Authorization occurs in database RLS/RPC.
   state.db=createClient(CONFIG.supabaseUrl,CONFIG.supabasePublicKey,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
   // Never await network work inside the Supabase auth state callback.
   state.db.auth.onAuthStateChange((event)=>setTimeout(()=>{
      if(event==='PASSWORD_RECOVERY') resetPasswordDialog();
      else refreshAuth();
   },0));
   await refreshAuth();
  }catch(e){state.error=safeError(e);state.ready=true;changed()}
  return state
 })();
 return initialization
}
export function requireProfile(){
 if(!requireDB())return false;
 if(!state.user||!state.profile){openAccount();return false}
 return true
}
export const dateText=(iso)=>{const d=new Date(iso);return Number.isNaN(+d)?String(iso):d.toLocaleDateString('ru-RU',{year:'numeric',month:'short',day:'numeric'})}
export const statusLabel=s=>({pending:'На модерации',approved:'Одобрено',rejected:'Отклонено'}[s]||s);
export function statusBadge(s){return el('span',{class:'tag status-'+s},statusLabel(s))}
export function verifiedBadge(){
 return el('button',{class:'verified',type:'button',title:'Верифицированный профиль','aria-label':'Информация о подтверждённом профиле',onclick:()=>{
 const {body}=dialog('Верифицированный профиль');body.append(el('div',{class:'row'},el('span',{class:'tag green'},'✓ Подтверждён SandPex')),el('p',{},'Администрация проверила, что этот человек действительно владел указанным игровым ником на сервере SandPex. Галочка подтверждает игровой ник, а не личность за пределами проекта.'))
 }},'✓')
}
export function profileLabel(p,{links=true}={}){
 const n=p?.nickname||'Удалённый профиль';
 return el('span',{class:'profile-label'},p?.verified&&links?el('a',{class:'profile-link',href:'history.html?profile='+encodeURIComponent(p.id)},n):el('span',{},n),p?.verified?verifiedBadge():null)
}
export function avatar(p){return el('div',{class:'avatar','aria-hidden':'true'},(p?.nickname||'?').slice(0,2))}
export async function googleLogin(){
 if(!requireDB())return;
 const {error}=await state.db.auth.signInWithOAuth({provider:'google',options:{redirectTo:pageUrl(),queryParams:{prompt:'select_account'}}});
 if(error)throw error;
}
function resetPasswordDialog(){
 const {body,close}=dialog('Новый пароль');
 const p=field('Новый пароль (от 10 символов)','input',{type:'password',minlength:10,autocomplete:'new-password',required:true});
 const form=el('form',{class:'form-grid'},p.row,el('button',{class:'btn primary',type:'submit'},'Сменить пароль'));
 form.addEventListener('submit',e=>{e.preventDefault();working(form.querySelector('button'),async()=>{const {error}=await state.db.auth.updateUser({password:p.input.value});if(error)throw error;close();toast('Пароль изменён');await refreshAuth()})});body.append(form)
}
async function openMfa(){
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
   await refreshAuth();close();toast('Двухфакторная защита подтверждена');
  })});body.append(f)
 }catch(e){body.append(notice(safeError(e),'error'))}
}
export function openAccount(){
 if(!requireDB())return;
 const {body,close}=dialog(state.user?'Ваш профиль':'Вход в SandPex');
 if(state.user){
  if(!state.profile){
   const nick=field('Ваш игровой ник','input',{value:state.user.user_metadata?.nickname||'',maxlength:32,required:true,autocomplete:'nickname'});
   const f=el('form',{class:'form-grid'},notice('Укажите игровой ник.'),nick.row,el('button',{class:'btn primary',type:'submit'},'Создать профиль'));
   f.addEventListener('submit',e=>{e.preventDefault();working(f.querySelector('button'),async()=>{await rpc('ensure_profile',{p_nickname:nick.input.value.trim()});await refreshAuth();close();toast('Профиль создан')})});
   body.append(f);
  }else{
   body.append(el('div',{class:'row'},avatar(state.profile),profileLabel(state.profile),state.admin?el('span',{class:'tag rose'},'Администратор'):null),el('p',{class:'muted smalltext'},'Gmail скрыт от других пользователей. Ник и галочка видны всем.'));
   if(!state.profile.verified){
    body.append(btn('Запросить галочку',()=>{close();openVerification()},'primary'));
   }
   body.append(btn('Мои заявки',()=>{close();openMyRequests()}));
   if(state.profile.verified)body.append(el('a',{class:'btn secondary',href:'history.html?profile='+encodeURIComponent(state.profile.id)},'Открыть публичный профиль'));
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
  const pw=field('Пароль','input',{type:'password',required:true,minlength:signup?10:1,autocomplete:signup?'new-password':'current-password'});
  const nick=field('Игровой ник','input',{maxlength:32,required:true,autocomplete:'nickname',placeholder:'Ваш ник на SandPex'});
  const submit=el('button',{class:'btn primary',type:'submit'},signup?'Зарегистрироваться':'Войти');
  const f=el('form',{class:'form-grid'},signup?nick.row:null,email.row,pw.row,submit);
  f.addEventListener('submit',e=>{e.preventDefault();working(submit,async()=>{
   const address=email.input.value.trim().toLowerCase();
   if(!/@(gmail|googlemail)\.com$/.test(address))throw Error('Введите действующий адрес Gmail');
   const result=signup?await state.db.auth.signUp({email:address,password:pw.input.value,options:{data:{nickname:nick.input.value.trim()},emailRedirectTo:pageUrl()}}):await state.db.auth.signInWithPassword({email:address,password:pw.input.value});
   if(result.error)throw result.error;
   close();
   if(signup&&!result.data.session){toast('Письмо отправлено. Подтвердите Gmail, затем войдите.');return}
   await refreshAuth();
   if(state.user&&!state.profile)openAccount();else toast('Вы вошли');
  })});
  const google=btn('Продолжить через Google',()=>working(google,googleLogin),'secondary');
  body.append(tabs,notice(signup?'После регистрации подтвердите адрес по ссылке из письма. Пароль хранится в системе авторизации, не в профиле.':'Вход по Gmail и паролю. Модерация доступна только разрешённому Google-аккаунту.'),f,google);
  if(!signup)body.append(btn('Забыли пароль?',()=>{close();const {body:b,close:c}=dialog('Восстановление пароля');const e=field('Ваш Gmail','input',{type:'email',required:true});const s=el('button',{class:'btn primary',type:'submit'},'Отправить ссылку');const ff=el('form',{class:'form-grid'},e.row,s);ff.addEventListener('submit',ev=>{ev.preventDefault();working(s,async()=>{const {error}=await state.db.auth.resetPasswordForEmail(e.input.value.trim(),{redirectTo:pageUrl()});if(error)throw error;c();toast('Если адрес зарегистрирован, письмо будет отправлено')})});b.append(ff)},'ghost'));
 };
 render()
}
export function openVerification(){
 if(!requireProfile())return;
 const {body,close}=dialog('Подтвердить игровой ник');
 const e=field('Доказательства владения ником','textarea',{maxlength:2000,minlength:5,required:true,placeholder:'Например, когда играли, что строили, ссылки на старые скриншоты. Не указывайте пароли или личные данные.'});
 const f=el('form',{class:'form-grid'},notice('Заявка будет видна только вам и администрации. Модератор самостоятельно проверяет совпадение с ником на карте.'),e.row,el('button',{class:'btn primary',type:'submit'},'Отправить на проверку'));
 f.addEventListener('submit',ev=>{ev.preventDefault();working(f.querySelector('button'),async()=>{await rpc('request_verification',{p_evidence:e.input.value});close();toast('Заявка на галочку отправлена')})});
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
export async function loadNews(target){
 if(!target)return;
 try{
  const response=await fetch('news.json',{cache:'no-store'});if(!response.ok)throw Error();
  const data=await response.json();if(!Array.isArray(data))throw Error();
  target.replaceChildren();
  if(!data.length)target.append(el('p',{class:'muted smalltext'},'Пока нет обновлений'));
  for(const n of [...data].sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,12)){
   const block=el('div',{class:'news-item'},el('span',{class:'muted smalltext'},dateText(n.date)),el('strong',{},String(n.title||'Обновление')),el('div',{class:'item-text smalltext'},String(n.body||'')));
   if(n.url){try{const u=new URL(n.url,location.href);if(u.protocol==='https:'||u.origin===location.origin)block.append(el('a',{class:'textlink',href:u.href,target:'_blank',rel:'noopener noreferrer'},'Подробнее'))}catch{}}
   target.append(block)
  }
 }catch{target.replaceChildren(el('p',{class:'muted smalltext'},'Новости пока недоступны'))}
}
export function openNickRequest(getCount){
 const {body,close}=dialog('Добавить ник');
 body.append(el('div',{class:'panel'},el('div',{class:'eyebrow'},'Всего на карте'),el('div',{class:'stat-line'},el('b',{},String(getCount())),el('span',{class:'muted'},'игровых ников'))));
 if(!state.db)body.append(notice('Приём заявок станет доступен после подключения базы данных.'));
 else if(!state.profile)body.append(notice('Отправить заявку может каждый игрок с подтверждённым Gmail. Это защищает карту от спама.'),btn('Войти / зарегистрироваться',()=>{close();openAccount()},'primary'));
 else{
  const n=field('Игровой ник','input',{required:true,maxlength:32,placeholder:'Ник игрока на SandPex'});
  const note=field('Комментарий (необязательно)','textarea',{maxlength:1000,placeholder:'Например, когда этот игрок играл на сервере'});
  const s=el('button',{class:'btn primary',type:'submit'},'Отправить запрос');
  const f=el('form',{class:'form-grid'},n.row,note.row,s);
  f.addEventListener('submit',ev=>{ev.preventDefault();working(s,async()=>{await rpc('submit_nick',{p_nickname:n.input.value,p_note:note.input.value});close();toast('Запрос отправлен модератору')})});
  body.append(f)
 }
 const news=el('div');body.append(el('div',{class:'divider'}),el('h3',{},'Новости проекта'),news);loadNews(news)
}
export async function getProfiles(ids){
 const unique=[...new Set(ids.filter(Boolean))];const result={};
 if(!unique.length||!state.db)return result;
 for(let i=0;i<unique.length;i+=100){
  const {data}=await query(state.db.from('profiles').select('id,nickname,verified,created_at').in('id',unique.slice(i,i+100)));
  for(const p of data||[])result[p.id]=p;
 }return result
}
const videoExt=/\.(mp4|webm|mov)$/i;
export async function mediaGrid(paths){
 const grid=el('div',{class:'attachment-grid'});if(!paths?.length)return grid;
 for(const path of paths){
  const {data,error}=await state.db.storage.from('memories').createSignedUrl(path,600);
  if(error||!data?.signedUrl){grid.append(notice('Вложение недоступно'));continue}
  const url=new URL(data.signedUrl);if(url.origin!==new URL(CONFIG.supabaseUrl).origin)continue;
  if(videoExt.test(path))grid.append(el('video',{src:url.href,controls:true,preload:'metadata',playsinline:true}));
  else grid.append(el('img',{src:url.href,alt:'Скриншот воспоминания',loading:'lazy'}))
 }return grid
}
export async function openModeration(){
 if(!state.admin||!state.db){toast('Доступ только администратору','error');return}
 const {body}=dialog('Запросы · модерация');let type='nick';
 const content=el('div',{class:'stack'}),tabs=el('div',{class:'row'});let renderVersion=0;
 const render=async()=>{const requestVersion=++renderVersion,viewType=type;
  tabs.replaceChildren(...[['nick','Ники'],['post','Посты'],['verification','Галочки']].map(([k,label])=>btn(label,()=>{type=k;render()},k===type?'primary':'secondary',true)));
  content.replaceChildren(notice('Загрузка…'));
  try{
   const table={nick:'nick_requests',post:'posts',verification:'verification_requests'}[type];
   const {data:rows}=await query(state.db.from(table).select('*').eq('status','pending').order('created_at').limit(100));
   const profiles=await getProfiles(rows.map(r=>r.author_id));
   if(requestVersion!==renderVersion)return;content.replaceChildren();
   if(!rows.length){content.append(empty('Новых запросов нет'));return}
   for(const r of rows){
    const reason=field('Причина отказа (необязательно)','input',{maxlength:1000,placeholder:'Комментарий модератора'});
    const card=el('div',{class:'queue-card'},el('div',{class:'row spread'},profileLabel(profiles[r.author_id]),el('span',{class:'muted smalltext'},dateText(r.created_at))),el('div',{class:'queue-title'},viewType==='nick'?r.nickname:viewType==='post'?r.title:'Подтверждение '+(profiles[r.author_id]?.nickname||'')),el('div',{class:'item-text'},viewType==='nick'?r.note:viewType==='post'?r.body:r.evidence));
    if(viewType==='post'&&r.media_paths?.length)card.append(await mediaGrid(r.media_paths));
    let x,y;
    if(viewType==='nick'){
     x=field('X на карте (необязательно)','input',{type:'number',step:'any',placeholder:'Автоматически'});y=field('Y на карте','input',{type:'number',step:'any',placeholder:'Автоматически'});card.append(x.row,y.row)
    }
    const act=async(yes,b)=>working(b,async()=>{
      const args={p_id:r.id,p_approve:yes,p_reason:reason.input.value};
      if(viewType==='nick'){args.p_x=x.input.value===''?null:Number(x.input.value);args.p_y=y.input.value===''?null:Number(y.input.value)}
      await rpc({nick:'review_nick',post:'review_post',verification:'review_verification'}[viewType],args);toast(yes?'Запрос принят':'Запрос отклонён');window.dispatchEvent(new CustomEvent('sandpex:moderated'));await render()
    });
    const accept=btn('Принять',()=>act(true,accept),'primary',true),reject=btn('Отказать',()=>act(false,reject),'danger',true);
    card.append(reason.row,el('div',{class:'row'},accept,reject));if(requestVersion!==renderVersion)return;content.append(card)
   }
  }catch(e){content.replaceChildren(notice(safeError(e),'error'))}
 };
 body.append(notice('Решения проверяются сервером. Галочки и публикации не могут быть изменены через код страницы.'),tabs,content);render()
}
export function installHeader(){
 const account=$('account'),requests=$('requests');
 if(account)account.addEventListener('click',()=>{if(state.user){if(location.pathname.endsWith('/history.html')&&new URLSearchParams(location.search).get('me')==='1')openAccount();else location.href='history.html?me=1'}else openAccount()});
 if(requests)requests.addEventListener('click',openModeration);
 const update=()=>{
 if(account){account.replaceChildren(el('span',{class:'account-icon','aria-hidden':'true'}),el('span',{class:'account-name'},state.profile?.nickname||(state.user?'Профиль':'Войти')));account.title=state.user?'Мой профиль':'Войти'}
 if(requests)requests.hidden=!state.admin;
 };
 subscribe(update);update();
}
export async function copyLink(url){try{await navigator.clipboard.writeText(url);toast('Ссылка скопирована')}catch{const {body}=dialog('Ссылка');body.append(el('input',{class:'search',readonly:true,value:url}))}}
