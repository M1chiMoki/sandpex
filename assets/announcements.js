import {yearlySeason} from './yearly-content.js?v=107';
import {el,btn,dialog,field,notice,empty,toast,working,state,query,requireProfile,dateText,resolveSignedMedia,glyph} from './common.js?v=78';

const ACTIONS={compose:['Создать пост','saddit.html?compose=1'],profile:['Мой профиль','saddit.html?me=1'],map:['Карта игроков','index.html'],saddit:['Воспоминания','saddit.html'],connections:['Созвездие','connections.html'],messages:['Сообщения','messages.html'],settings:['Настройки','settings.html'],achievements:['Достижения','achievements.html'],videos:['Видеоархив','videos.html'],bookmarks:['Мои закладки','saddit.html?me=1&bookmarks=1'],moderation:['Модерация','moderation.html'],yearly:['Мои итоги года','settings.html?section=yearly']};
const ICONS={none:'',news:'📣',heart:'💖',party:'🎉',star:'✨',info:'ℹ️',warning:'⚠️',gift:'🎁'};
const BUCKET='announcement-images',LIMIT=5*1024*1024;
const FORMATS={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
const PATH=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(jpg|png|webp|gif)$/;
const defaults={accent:'#ea407d',variant:'soft',icon:'none',align:'center',text_size:'normal',title_size:'normal',title_weight:'bold',title_color:'normal',button_align:'center',button_position:'below',button_style:'solid',button_label:'',image_position:'top'};
const choices={variant:['soft','gradient','minimal'],icon:Object.keys(ICONS),align:['left','center','right'],text_size:['small','normal','large'],title_size:['small','normal','large'],title_weight:['normal','bold'],title_color:['normal','accent'],button_align:['left','center','right','full'],button_position:['above','below'],button_style:['solid','outline'],image_position:['top','bottom','left','right']};
function appearance(value){
 const v=value&&typeof value==='object'?value:{},a={...defaults};
 for(const [k,allowed] of Object.entries(choices))if(allowed.includes(v[k]))a[k]=v[k];
 if(typeof v.accent==='string'&&/^#[a-f0-9]{6}$/i.test(v.accent))a.accent=v.accent;
 if(typeof v.button_label==='string')a.button_label=v.button_label.trim().slice(0,60);
 return a;
}
function actionOf(key){return Object.hasOwn(ACTIONS,key)?ACTIONS[key]:null}
function validPath(path){return typeof path==='string'&&PATH.test(path)}
function formatted(value){
 const source=String(value||''),out=[];
 const markers=/\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|\*([^*\n]+)\*/g;
 let at=0;
 for(const m of source.matchAll(markers)){
  if(m.index>at)out.push(source.slice(at,m.index));
  const i=m.slice(1).findIndex(x=>x!==undefined);
  out.push(el(['strong','u','s','em'][i],{},m[i+1]));
  at=m.index+m[0].length;
 }
 if(at<source.length)out.push(source.slice(at));
 return out;
}
function card(record,{preview=false,imageUrl='',onDismiss}={}){
 const a=appearance(record.appearance),entry=actionOf(record.action);
 const root=el('aside',{class:'next-announcement announcement-card'+(preview?' announcement-preview-card':''),role:preview?null:'status','aria-label':'Объявление SandPex'});
 for(const key of ['variant','align','text_size','title_size','title_weight','title_color','button_align','button_style','image_position'])root.dataset[key]=a[key];
 root.style.setProperty('--ann-accent',a.accent);
 const rgb=[1,3,5].map(i=>parseInt(a.accent.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 root.style.setProperty('--ann-button-ink',.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?'#151923':'#ffffff');
 const close=el('button',{class:'announcement-close',type:'button','aria-label':'Закрыть объявление',title:preview?'Закрытие доступно посетителям':'Закрыть',onclick:preview?undefined:onDismiss},'×');
 if(preview)close.disabled=true;
 const heading=el('div',{class:'announcement-heading'},a.icon==='none'?null:el('span',{class:'announcement-icon','aria-hidden':'true'},ICONS[a.icon]),el('strong',{class:'announcement-title'},formatted(record.title)));
 const message=el('p',{class:'announcement-message'},formatted(record.body));
 const cta=entry?el('div',{class:'announcement-cta'},el(preview?'button':'a',{class:'btn announcement-action',type:preview?'button':null,href:preview?null:entry[1],tabindex:preview?'-1':null,'aria-disabled':preview?'true':null},a.button_label||entry[0],el('span',{'aria-hidden':'true'},'→'))):null;
 const copy=el('div',{class:'announcement-copy'},heading,a.button_position==='above'?cta:null,message,a.button_position==='below'?cta:null);
 const layout=el('div',{class:'announcement-layout'},copy);
 if(imageUrl||validPath(record.image_path)){
  const img=el('img',{class:'announcement-image',alt:'',decoding:'async'});
  const media=el('div',{class:'announcement-media',hidden:!imageUrl},img);
  layout.append(media);
  img.onerror=()=>{media.hidden=true;root.classList.remove('has-image')};
  function show(url){if(!url)return;img.src=url;media.hidden=false;root.classList.add('has-image')}
  if(imageUrl)show(imageUrl);
  else if(!preview)resolveSignedMedia(BUCKET,record.image_path).then(show).catch(()=>{});
 }
 root.append(layout,close);return root;
}
export function installCommunityHeader(){
 const nav=document.querySelector('.nav');if(!nav||nav.dataset.nextReady)return;nav.dataset.nextReady='1';
 let busy=false,pending=false,currentSignature='',box=null,seasonBox=null,seasonKey='';
 function place(){
  const top=Math.max(12,Math.ceil(nav.getBoundingClientRect().bottom+9));
  if(seasonBox?.isConnected)seasonBox.style.setProperty('--ann-top',top+'px');
  if(box?.isConnected)box.style.setProperty('--ann-top',(top+(seasonBox?.isConnected?seasonBox.getBoundingClientRect().height+8:0))+'px');
 }
 const hiddenAnnouncements=new Set();
 function dismissed(id){const key='dismiss-announcement:'+id;if(hiddenAnnouncements.has(key))return true;try{if(localStorage.getItem(key)==='1')return true}catch{}try{if(sessionStorage.getItem(key)==='1'){hideAnnouncement(id);return true}}catch{}return false}
 function hideAnnouncement(id){const key='dismiss-announcement:'+id;hiddenAnnouncements.add(key);try{localStorage.setItem(key,'1')}catch{}try{sessionStorage.setItem(key,'1')}catch{}}
 function refreshSeason(){
  const year=yearlySeason(),p=state.profile,settings=new URLSearchParams(location.search).get('section')==='yearly';
  const id=year&&p&&state.terms&&state.confirmed&&!p.restricted&&!settings?'yearly:'+year+':'+p.id:'';
  if(id===seasonKey&&((seasonBox?.isConnected&&!dismissed(id))||!id||(!seasonBox?.isConnected&&dismissed(id))))return;
  seasonBox?.remove();seasonBox=null;seasonKey=id;
  if(id&&!dismissed(id)){
   seasonBox=card({title:'Ваш '+year+' год в SandPex ✦',body:'Вспомните этот год и поделитесь своими итогами.',action:'yearly',appearance:{variant:'gradient',accent:'#c265b8',text_size:'small',button_label:'Посмотреть итоги'}},{onDismiss:()=>{hideAnnouncement(id);seasonBox?.remove();place()}});
   seasonBox.classList.add('yearly-invite');document.body.append(seasonBox);
  }place()
 }
 async function refresh(){
  if(!state.ready||!state.db)return;refreshSeason();if(busy){pending=true;return}busy=true;
  try{
   const t=new Date().toISOString();
   const {data}=await query(state.db.from('site_announcements').select('*').eq('active',true).lte('starts_at',t).or('ends_at.is.null,ends_at.gt.'+t).order('starts_at',{ascending:false}).limit(1));
   const record=data?.[0],signature=record?JSON.stringify(record):'';
   if(signature===currentSignature&&(!record||Boolean(box?.isConnected)!==dismissed(record.id)))return;
   box?.remove();box=null;currentSignature=signature;
   if(!record||dismissed(record.id))return;
   box=card(record,{onDismiss:()=>{hideAnnouncement(record.id);box?.remove()}});
   document.body.append(box);place();
  }catch{}finally{busy=false;if(pending){pending=false;refresh()}}
 }
 window.addEventListener('storage',e=>{if(e.key?.startsWith('dismiss-announcement:')&&e.newValue==='1')refresh()});
 document.addEventListener('sandpex:next-auth',refresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 window.addEventListener('resize',place,{passive:true});
 if(typeof ResizeObserver==='function')new ResizeObserver(place).observe(nav);
 refresh();setInterval(()=>{if(!document.hidden)refresh()},60000);
}
const localDate=iso=>{if(!iso)return '';const d=new Date(iso);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
const select=(label,items)=>field(label,'select',{});
function options(control,entries){control.input.append(...entries.map(([value,label])=>el('option',{value},label)));return control}
const notifyChange=()=>document.dispatchEvent(new Event('sandpex:next-auth'));
async function cleanup(path){
 if(!validPath(path))return true;
 try{await query(state.db.storage.from(BUCKET).remove([path]));return true}catch{return false}
}
export async function announcementManager(target=null){
 if(!state.admin)return;
 const modal=target?null:dialog('Объявления'),body=target||modal.body;
 const title=field('Заголовок','input',{maxlength:120,placeholder:'Например, С днём рождения, SandPex!'});
 const content=field('Текст объявления','textarea',{maxlength:1500,rows:5,placeholder:'Напишите объявление…'});
 const end=field('Действует до (необязательно)','input',{type:'datetime-local'});
 const action=options(select('Куда ведёт кнопка'),[['','Без кнопки'],...Object.entries(ACTIONS).map(([k,v])=>[k,v[0]])]);
 // Use the site's text field helper and keep all appearance options independent.
 const definitions={
  variant:['Стиль плашки',[['soft','Мягкий'],['gradient','Градиент'],['minimal','Минимализм']]],
  icon:['Символ',[['none','Без символа'],...Object.entries(ICONS).filter(([k])=>k!=='none').map(([k,v])=>[k,v])]],
  align:['Выравнивание текста',[['left','Слева'],['center','По центру'],['right','Справа']]],
  title_size:['Размер заголовка',[['small','Маленький'],['normal','Обычный'],['large','Большой']]],
  title_weight:['Начертание заголовка',[['normal','Обычное'],['bold','Жирное']]],
  title_color:['Цвет заголовка',[['normal','Цвет темы'],['accent','Акцентный']]],
  text_size:['Размер текста',[['small','Маленький'],['normal','Обычный'],['large','Большой']]],
  button_align:['Выравнивание кнопки',[['left','Слева'],['center','По центру'],['right','Справа'],['full','На всю ширину']]],
  button_position:['Расположение кнопки',[['above','Под заголовком'],['below','После текста']]],
  button_style:['Вид кнопки',[['solid','Заливка'],['outline','Контур']]],
  image_position:['Расположение изображения',[['top','Сверху'],['bottom','Снизу'],['left','Слева'],['right','Справа']]]};
 const c={};
 for(const [k,[label,items]] of Object.entries(definitions))c[k]=options(select(label),items);
 c.accent=field('Акцентный цвет','input',{type:'color',value:defaults.accent});
 c.button_label=field('Текст кнопки','input',{maxlength:60,placeholder:'Название по умолчанию'});
 const actionSettings=el('div',{class:'announcement-control-grid'},c.button_label.row,c.button_align.row,c.button_position.row,c.button_style.row);
 const imageInput=el('input',{type:'file',accept:Object.keys(FORMATS).join(','),'aria-label':'Выбрать изображение'});
 const imageHint=el('small',{class:'muted'},'JPG, PNG, GIF или WebP · до 5 МБ');
 const imageStatus=el('small',{class:'announcement-image-status',role:'status'});
 const removeImage=btn('Убрать изображение',()=>{clearImage();imagePath=null;draw()},'secondary',true);
 const stage=el('div',{class:'announcement-preview-stage'}),previewFrame=el('div',{class:'announcement-preview-frame'});
 const previewNav=el('div',{class:'announcement-preview-nav'},el('span',{},'SandPex'),el('span',{},'•••'));
 previewFrame.append(previewNav,stage);
 const viewport=options(select('Экран'),[['desktop','Компьютер'],['mobile','Телефон']]);
 const theme=options(select('Тема'),[['current','Тема сайта'],['light','Светлая'],['dark','Тёмная']]);
 const heading=el('h3',{},'Новое объявление'),status=el('small',{class:'muted'},'');
 const list=el('div',{class:'announcement-history'}),more=btn('Показать ещё',()=>working(more,()=>load(false)),'secondary');
 let editing=null,imagePath=null,imageFile=null,localUrl='',signedUrl='',imageGeneration=0,offset=0,locked=false,destroyed=false;
 function clearImage(){imageGeneration++;if(localUrl)URL.revokeObjectURL(localUrl);localUrl='';signedUrl='';imageFile=null;imageInput.value=''}
 function currentAppearance(){return appearance(Object.fromEntries(Object.entries(c).map(([key,f])=>[key,f.input.value])))}
 function draft(){return {title:title.input.value.trim()||'Заголовок объявления',body:content.input.value.trim()||'Здесь появится текст вашего объявления.',action:action.input.value||null,appearance:currentAppearance(),image_path:null}}
 function draw(){
  if(destroyed)return;
  actionSettings.hidden=!actionOf(action.input.value);
  const hasImage=!!(imagePath||imageFile);removeImage.hidden=!hasImage;c.image_position.row.hidden=!hasImage;
  imageStatus.textContent=imageFile?imageFile.name:imagePath?(signedUrl?'Изображение сохранено':'Загрузка изображения…'):'';
  previewFrame.dataset.viewport=viewport.input.value;previewFrame.dataset.theme=theme.input.value;
  stage.replaceChildren(card(draft(),{preview:true,imageUrl:localUrl||signedUrl}));
 }
 function loadSavedImage(path){
  if(!validPath(path))return;
  const generation=++imageGeneration;
  resolveSignedMedia(BUCKET,path).then(url=>{if(generation===imageGeneration&&!destroyed){signedUrl=url||'';draw();if(!url)imageStatus.textContent='Не удалось загрузить изображение'}}).catch(()=>{if(generation===imageGeneration)imageStatus.textContent='Не удалось загрузить изображение'});
 }
 function reset(record=null){
  if(locked)return;clearImage();editing=record;imagePath=validPath(record?.image_path)?record.image_path:null;
  title.input.value=record?.title||'';content.input.value=record?.body||'';end.input.value=localDate(record?.ends_at);action.input.value=actionOf(record?.action)?record.action:'';
  const a=appearance(record?.appearance);for(const [k,f] of Object.entries(c))f.input.value=a[k];
  heading.textContent=record?'Редактирование объявления':'Новое объявление';status.textContent=record?'Изменения затронут существующее объявление.':'Можно настроить внешний вид перед публикацией.';
  save.textContent=record?'Сохранить изменения':'Опубликовать';cancel.hidden=!record;draw();
  if(imagePath)loadSavedImage(imagePath);
 }
 function format(marker){
  const input=content.input,start=input.selectionStart,end=input.selectionEnd,text=input.value.slice(start,end)||'текст';
  if(input.value.length-(end-start)+text.length+marker.length*2>1500)return;
  input.setRangeText(marker+text+marker,start,end,'end');input.focus();input.setSelectionRange(start+marker.length,start+marker.length+text.length);draw();
 }
 const toolbar=el('div',{class:'announcement-toolbar','aria-label':'Форматирование текста'},...[['**','B','Жирный'],['*','I','Курсив'],['__','U','Подчёркнутый'],['~~','S','Зачёркнутый']].map(([mark,label,hint])=>{
  const b=btn(label,()=>format(mark),'ghost',true);b.title=hint;b.setAttribute('aria-label',hint);b.dataset.mark=label;b.onpointerdown=e=>e.preventDefault();return b
 }),el('small',{class:'muted'},'Выделите часть текста'));
 imageInput.addEventListener('change',()=>{
  const file=imageInput.files?.[0];if(!file)return;
  if(!Object.hasOwn(FORMATS,file.type)||file.size>LIMIT||file.size===0){toast('Выберите JPG, PNG, WebP или GIF до 5 МБ','error');imageInput.value='';return}
  clearImage();imagePath=null;imageFile=file;localUrl=URL.createObjectURL(file);draw();
 });
 const cancel=btn('Отменить редактирование',()=>reset(),'ghost',true);
 const save=btn('Опубликовать',()=>working(save,async()=>{
  if(locked||!state.admin||!requireProfile())return;
  const t=title.input.value.trim(),message=content.input.value.trim();
  if(!t||!message)throw Error('Введите заголовок и текст');
  const endDate=end.input.value?new Date(end.input.value):null;
  if(endDate&&(!Number.isFinite(+endDate)||(!editing||end.input.value!==localDate(editing.ends_at))&&+endDate<=Date.now()))throw Error('Дата окончания должна быть в будущем');
  const original=editing,oldPath=original?.image_path||null,record={title:t,body:message,ends_at:endDate?.toISOString()||null,action:actionOf(action.input.value)?action.input.value:null,appearance:currentAppearance(),image_path:imagePath};
  locked=true;fieldset.disabled=true;
  let uploaded=null;
  try{
   if(imageFile){
    const path=state.user.id+'/'+crypto.randomUUID()+'.'+FORMATS[imageFile.type];
    await query(state.db.storage.from(BUCKET).upload(path,imageFile,{contentType:imageFile.type,upsert:false,cacheControl:'1800'}));
    uploaded=path;record.image_path=path;
   }
   try{
    if(original)await query(state.db.from('site_announcements').update(record).eq('id',original.id).select('id').single());
    else await query(state.db.from('site_announcements').insert(record).select('id').single());
   }catch(error){if(uploaded)await cleanup(uploaded);throw error}
   const cleaned=oldPath&&oldPath!==record.image_path?await cleanup(oldPath):true;
   locked=false;reset();notifyChange();toast(original?'Изменения сохранены':'Объявление опубликовано');
   if(!cleaned)toast('Объявление сохранено, но старый файл не удалось удалить','error');
   await refreshList();
  }finally{locked=false;fieldset.disabled=false}
 }),'primary');
 const swatches=el('div',{class:'announcement-swatches'},...['#ea407d','#a879ee','#508cf5','#29a8ad','#d89b37','#ef6a62'].map(color=>{
  const b=el('button',{class:'announcement-swatch',type:'button',title:color,'aria-label':'Выбрать цвет '+color,onclick:()=>{c.accent.input.value=color;draw()}});b.style.setProperty('--swatch',color);return b
 }));
 const section=(name,...children)=>el('section',{class:'announcement-editor-section'},el('h4',{},name),...children);
 const grid=(...children)=>el('div',{class:'announcement-control-grid'},...children);
 const fieldset=el('fieldset',{class:'announcement-fields'},section('Содержание',title.row,toolbar,content.row,end.row),section('Оформление',grid(c.variant.row,c.icon.row,c.align.row,c.title_size.row,c.title_weight.row,c.title_color.row,c.text_size.row,c.accent.row),swatches),section('Кнопка действия',action.row,actionSettings),section('Изображение',imageInput,imageHint,imageStatus,c.image_position.row,removeImage),el('div',{class:'announcement-editor-actions'},save,cancel));
 const editor=el('div',{class:'announcement-editor'},heading,status,fieldset);
 const preview=el('section',{class:'announcement-preview'},el('div',{class:'announcement-preview-heading'},el('h3',{},'Живой предпросмотр'),el('span',{class:'announcement-preview-tag'},'ВИД ПОСЕТИТЕЛЯ')),grid(viewport.row,theme.row),previewFrame,el('small',{class:'muted'},'Та же плашка, что появится на сайте. Кнопки в предпросмотре не открывают страницы.'));
 const dashboard=el('div',{class:'announcement-dashboard'},editor,preview);
 body.append(dashboard,el('div',{class:'announcement-history-heading'},el('h3',{},'Все объявления'),btn('+ Новое',()=>{reset();editor.scrollIntoView({behavior:document.documentElement.dataset.performance==='low'?'instant':'smooth',block:'start'})},'secondary',true)),list,more);
 fieldset.addEventListener('input',draw);fieldset.addEventListener('change',draw);viewport.input.onchange=theme.input.onchange=draw;
 reset();more.hidden=true;
 if(modal)modal.dialog.addEventListener('close',()=>{destroyed=true;clearImage()},{once:true});
 window.addEventListener('pagehide',()=>{if(localUrl)URL.revokeObjectURL(localUrl)},{once:true});
 function row(record){
  const expired=record.ends_at&&+new Date(record.ends_at)<=Date.now(),future=+new Date(record.starts_at)>Date.now();
  const live=record.active&&!expired&&!future;
  const badge=el('span',{class:'announcement-status'+(live?' live':'')},expired?'Завершено':future&&record.active?'Запланировано':live?'Показывается':'Скрыто');
  const change=btn('Редактировать',()=>{if(locked)return;reset(record);editor.scrollIntoView({behavior:document.documentElement.dataset.performance==='low'?'instant':'smooth',block:'start'})},'secondary',true);
  const toggle=btn(record.active?'Скрыть':'Показать',()=>working(toggle,async()=>{
   if(!state.admin||!requireProfile())return;
   if(!record.active&&expired)throw Error('Сначала продлите срок объявления в редакторе');
   await query(state.db.from('site_announcements').update({active:!record.active}).eq('id',record.id).select('id').single());notifyChange();await refreshList();
  }),'secondary',true);
  const del=btn('Удалить',()=>{if(locked||!state.admin||!requireProfile())return;const confirmDialog=dialog('Удалить объявление?');
   const yes=btn('Удалить навсегда',()=>working(yes,async()=>{
    if(!state.admin||!requireProfile())return;
    if(locked)throw Error('Дождитесь сохранения');
    const {data:removed}=await query(state.db.from('site_announcements').delete().eq('id',record.id).select('id,image_path').single());
    if(editing?.id===record.id)reset();confirmDialog.close();notifyChange();
    const cleaned=await cleanup(removed.image_path);toast(cleaned?'Объявление удалено':'Объявление удалено, но файл изображения не удалось очистить',cleaned?'':'error');await refreshList();
   }),'danger');
   confirmDialog.body.append(el('p',{},'«'+record.title+'» будет удалено навсегда. Восстановить его после этого нельзя.'),el('div',{class:'row'},btn('Отмена',confirmDialog.close,'secondary'),yes));
  },'danger',true);
  const a=appearance(record.appearance),mark=el('span',{class:'announcement-history-icon'},ICONS[a.icon]||'📣');mark.style.setProperty('--ann-accent',a.accent);
  return el('article',{class:'announcement-history-row'},el('div',{class:'announcement-history-main'},mark,el('div',{class:'announcement-history-copy'},el('div',{class:'announcement-history-title'},el('strong',{},record.title),badge),el('p',{},record.body),el('small',{class:'muted'},dateText(record.starts_at)+(record.ends_at?' · до '+dateText(record.ends_at):' · без ограничения срока')))),el('div',{class:'announcement-history-actions'},change,toggle,del));
 }
 async function load(resetList=true){
  if(resetList)offset=0;
  const {data}=await query(state.db.from('site_announcements').select('*').order('starts_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+29));
  if(resetList)list.replaceChildren();if(!data.length&&!offset)list.append(empty('Объявлений пока нет'));
  for(const record of data)list.append(row(record));offset+=data.length;more.hidden=data.length<30;
 }
 async function refreshList(){try{await load()}catch(e){list.replaceChildren(notice(e.message,'error'))}}
 await refreshList();
}
