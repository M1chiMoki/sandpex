import {el,btn,dialog,field,notice,empty,toast,working,state,query,requireProfile} from './common.js?v=78';
const DAY=86400000, beginning='2018-01-01', now=new Date(),end=now.toISOString().slice(0,10),lower=s=>s.toLowerCase(),days=s=>Math.round(Date.parse(s+'T00:00:00Z')/DAY),iso=n=>new Date(Number(n)*DAY).toISOString().slice(0,10);
export function createModes({getPlayers,redraw,fit,editing}){
 let mode='normal',date=end,unknown=false;
 const root=document.getElementById('mode-panel'),button=document.getElementById('map-mode'),label=el('span',{class:'mode-status'}),slider=el('input',{type:'range',min:days(beginning),max:days(end),value:days(end),'aria-label':'Эпоха игроков'}),calendar=el('input',{type:'date',min:beginning,max:end,value:end,'aria-label':'Выбрать дату'}),check=el('input',{type:'checkbox'});
 function showDate(){calendar.value=date;slider.value=days(date);label.textContent='Игроков к этой дате: '+getPlayers().filter(p=>!p.hidden&&p.name!=='SANDPEX'&&filter(p)).length;redraw()}
 function filter(p){if(mode!=='epochs')return true;if(lower(p.name)==='mrsnowpaw')return true;if(date<'2019-01-01')return false;if(!p.first_seen)return unknown;return p.first_seen.length===4?p.first_seen<=date.slice(0,4):p.first_seen<=date}
 slider.oninput=()=>{date=iso(slider.value);showDate()};calendar.onchange=()=>{if(calendar.value>=beginning&&calendar.value<=end){date=calendar.value;showDate()}else calendar.value=date};check.onchange=()=>{unknown=check.checked;showDate()};
 function set(next){if(editing()&&next!=='normal'){toast('Сначала завершите редактирование');return}if(next==='links'){location.href='connections.html';return}mode=next;button.textContent=next==='normal'?'Режим':'Режим · Эпохи';root.hidden=next==='normal';root.replaceChildren();if(next==='epochs'){root.append(el('div',{class:'row spread'},el('strong',{},'Эпохи'),calendar),slider,el('div',{class:'row spread muted smalltext'},el('span',{},'2018'),el('span',{},end.slice(0,4))),label,el('label',{class:'row smalltext'},check,'Включить без точной даты'),notice('Даты основаны на первых известных снимках и архивных записях.'));showDate();fit()}redraw()}
 button.onclick=()=>{const {body,close}=dialog('Режим карты');for(const [key,title,description,icon] of [['normal','Обычная карта','Все игроки','▣'],['epochs','Эпохи','Путешествие по датам архива','◷'],['links','Связи игроков','Отдельное трёхмерное пространство','✦']])body.append(el('button',{class:'mode-choice'+(mode===key?' active':''),type:'button',onclick:()=>{close();set(key)}},el('span',{class:'mode-choice-symbol'},icon),el('span',{},el('strong',{},title),el('small',{},description)),el('span',{class:'mode-choice-arrow'},'›')))};
 return {filter,select:()=>false,draw:()=>{},set,get mode(){return mode},refresh:()=>{if(mode==='epochs')showDate()}};
}
// Archive links are restricted to the public VK photo/post format.
function archiveSourceLink(url,label){
 if(typeof url!=='string'||!/^https:\/\/vk\.(?:ru|com)\/(?:photo|wall)-?\d+_\d+$/.test(url))return null;
 return el('a',{class:'btn',href:url,target:'_blank',rel:'noopener noreferrer'},label);
}
export function discoveryField(p){
 const value=p.first_seen||'',display=value.length===4?value+' г.':value?new Date(value+'T12:00:00Z').toLocaleDateString('ru-RU',{year:'numeric',month:'long',day:'numeric'}):'дата неизвестна';
 const b=el('button',{class:'archive-date',type:'button'},'Впервые был замечен: '+display);
 b.onclick=()=>{
  const {body}=dialog('Первое обнаружение');
  body.append(el('p',{},'Информация о первом появлении может быть неточной из-за малого количества доступных скриншотов и архивных публикаций. Это самое раннее известное упоминание, а не дата регистрации игрока.'),
   ...(p.first_seen_source?[el('p',{class:'muted smalltext'},'Источник: '+p.first_seen_source)]:[]));
  const sources=[
   archiveSourceLink(p.first_seen_url,typeof p.first_seen_url==='string'&&p.first_seen_url.includes('/photo')?'Открыть изображение в ВК':'Открыть публикацию в ВК'),
   archiveSourceLink(p.first_seen_post_url,'Публикация с источником'),
   archiveSourceLink(p.photo_evidence_url,'Дополнительный скриншот')
  ].filter(Boolean);
  if(sources.length)body.append(el('div',{class:'row',style:'flex-wrap:wrap;gap:8px'},sources));
  body.append(el('p',{},'Есть скриншоты с этим игроком раньше? Напишите нам об этом!'),el('a',{class:'btn primary',href:'saddit.html?compose=1&nickname='+encodeURIComponent(p.name)},'Создать пост'));
 };return b
}
// A single stored relationship is projected from both directions. The original
// ownership/RLS rules remain intact; no second, potentially divergent row is needed.
const aliasPattern=value=>value.replace(/[\\%_]/g,'\\$&');
export function canEditAliasOwner(nickname){
 return !!state.staff||!!(state.profile?.verified&&!state.profile.restricted&&lower(state.profile.nickname)===lower(nickname));
}
export function groupAliasRows(nickname,records,lookupName=()=>null){
 const key=lower(nickname),groups=new Map();
 for(const r of records){
  const owner=lower(r.nickname),aliasKey=lower(r.alias);
  if(owner!==key&&aliasKey!==key)continue;
  const other=owner===key?aliasKey:owner;if(other===key)continue;
  let item=groups.get(other);
  if(!item){item={key:other,name:lookupName(other)||(owner===key?r.alias:r.nickname),records:[]};groups.set(other,item)}
  if(owner===key&&!lookupName(other))item.name=r.alias;
  if(!item.records.some(x=>x.nickname===r.nickname&&x.alias===r.alias))item.records.push(r);
 }
 return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'ru',{sensitivity:'base'}));
}
export async function readAliases(nickname,lookupName=()=>null){
 const key=lower(nickname),[direct,reverse]=await Promise.all([
  query(state.db.from('map_aliases').select('nickname,alias').eq('nickname',key).order('alias')),
  query(state.db.from('map_aliases').select('nickname,alias').ilike('alias',aliasPattern(nickname)))
 ]);
 return groupAliasRows(nickname,[...(direct.data||[]),...(reverse.data||[])],lookupName);
}
export async function addMapAlias(nickname,value,lookupName=()=>null){
 const key=lower(nickname),alias=value.trim();
 if(!alias||alias.length>100)throw Error('Введите никнейм (до 100 символов)');
 if(lower(alias)===key)throw Error('Это тот же никнейм');
 if(!canEditAliasOwner(key))throw Error('Нет прав на редактирование этого ника');
 const current=await readAliases(nickname,lookupName);
 if(current.some(r=>r.key===lower(alias)))throw Error('Этот ник уже указан в других аккаунтах');
 await query(state.db.from('map_aliases').insert({nickname:key,alias:lookupName(lower(alias))||alias}));
}
export async function removeMapAlias(item){
 const editable=item.records.filter(r=>canEditAliasOwner(r.nickname));
 if(!editable.length)throw Error('Удалить эту связь может её автор или модератор');
 for(const r of editable)await query(state.db.from('map_aliases').delete().eq('nickname',r.nickname).eq('alias',r.alias));
}
export async function installAliases(p,title,body,lookupName=()=>null){
 if(!state.db)return;
 const nick=lower(p.name),canEdit=canEditAliasOwner(nick);let rows=[];
 const label=el('button',{type:'button',class:'aka-label'},'AKA'),edit=btn('Другие аккаунты',()=>open(),'ghost',true);
 async function refresh(){rows=await readAliases(p.name,lookupName);label.remove();if(rows.length&&title.isConnected)title.append(label)}
 async function open(){
  const {body:b}=dialog('Другие аккаунты: '+p.name),list=el('div',{class:'stack'},notice('Загрузка…'));b.append(list);
  function render(){
   list.replaceChildren();
   for(const r of rows){
    const remove=r.records.some(x=>canEditAliasOwner(x.nickname))?btn('Удалить',()=>working(remove,async()=>{await removeMapAlias(r);await refresh();render()}),'ghost',true):null;
    list.append(el('div',{class:'row spread'},el('strong',{},r.name),remove));
   }
   if(!rows.length)list.append(empty('Другие аккаунты не указаны.'));
  }
  try{await refresh();render()}catch(e){list.replaceChildren(notice(e.message,'error'))}
  if(canEdit){const f=field('Никнейм','input',{maxlength:100});const add=btn('Добавить',()=>working(add,async()=>{await addMapAlias(p.name,f.input.value,lookupName);f.input.value='';await refresh();render()}),'primary');b.append(f.row,add)}
 }
 label.onclick=open;try{await refresh();if(canEdit&&body.isConnected)body.append(edit)}catch(e){console.warn('AKA unavailable',e.message)}
}
