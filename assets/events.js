import {CONFIG} from './config.js';
const definitions={
 birthday:{name:'День рождения SandPex!',icon:'🎂',decor:['🎁','🎆','🎉','🕯️','🎂','🎈'],message:'С днём рождения, SandPex! Спасибо каждому, кто когда-то заходил на сервер, строил, дружил, смеялся и оставлял здесь частичку себя. Пусть наши воспоминания живут ещё очень долго. ❤️'},
 halloween:{name:'Счастливого Хэллоуина!',icon:'🎃',decor:['🕸️','🎃','💀','🦴','🧙','🕷️'],message:'Сегодня на SandPex немного страшно, но очень уютно. Береги себя, собирай сладости и вспоминай любимые приключения! 👻'},
 newyear:{name:'С Новым годом, SandPex!',icon:'🎄',decor:['🎁','🧦','🎄','❄️','🔔','✨'],message:'Пусть новый год принесёт мир, здоровье, тепло и много счастливых моментов рядом с близкими. Спасибо, что всё ещё помнишь SandPex! ❤️'},
 easter:{name:'Светлых пасхальных дней!',icon:'🐣',decor:['🐇','🥚','🌸','🐣','🪺','🧁'],message:'Пусть в эти весенние дни в доме будет тепло, радость и мир. Хорошего настроения, светлых воспоминаний и здоровья тебе и твоим близким! 💛'}
};
export function eventAt(ms){const d=new Date(ms),y=d.getUTCFullYear(),m=d.getUTCMonth()+1,day=d.getUTCDate();if(m===12&&day===3)return {id:'birthday',year:y};if(m===10&&day===31)return {id:'halloween',year:y};if(m===12&&day===31||m===1&&day===1)return {id:'newyear',year:m===1?y-1:y};if(m===4&&day>=20||m===5&&day===1)return {id:'easter',year:y};return null}
const read=k=>{try{return localStorage.getItem(k)}catch{return null}},write=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
let serverAnchor=null,clockAt=0,activeKey='',preview='auto',allowedPreview=false,syncing=false,initialized=false,fetchClock=null;
function nowUtc(){return serverAnchor===null?null:serverAnchor+performance.now()-clockAt}
function node(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n}
function removeEvent(){document.querySelectorAll('.event-decoration,.event-banner,.event-news,.event-santa').forEach(x=>x.remove());delete document.documentElement.dataset.season}
function newsCard(event){const side=document.getElementById('news-sidebar');if(!side||side.querySelector('.event-news'))return;const n=node('div','event-news');n.append(node('strong','',event.icon+' '+event.name),node('p','',event.message));side.prepend(n)}
function draw(){const time=nowUtc(),chosen=allowedPreview&&preview!=='auto'&&definitions[preview]?{id:preview,year:'preview'}:time===null?null:eventAt(time);const key=chosen?chosen.id+':'+chosen.year:'';if(key===activeKey){if(chosen)newsCard(definitions[chosen.id]);return}activeKey=key;removeEvent();if(!chosen)return;const event=definitions[chosen.id];document.documentElement.dataset.season=chosen.id;
 if(document.documentElement.dataset.performance!=='low'){const dec=node('div','event-decoration');dec.setAttribute('aria-hidden','true');for(let i=0;i<8;i++){const n=node('span','event-ornament',event.decor[i%event.decor.length]);n.style.setProperty('--item',String(i));dec.append(n)}document.body.append(dec);}
 if(chosen.id==='newyear'){const sleigh=node('button','event-santa','🎅 🛷');sleigh.type='button';sleigh.title='Поймай Санту';sleigh.setAttribute('aria-label','Поймай Санту');sleigh.onclick=()=>{if(sleigh.dataset.fallen)return;sleigh.dataset.fallen='true';const santa=node('span','event-santa-fall','🎅');sleigh.textContent='🛷';sleigh.append(santa);setTimeout(()=>santa.remove(),1000)};document.body.append(sleigh)}
 if(read('sandpex-event-closed:'+key)!=='1'){const banner=node('aside','event-banner'),copy=node('div','event-banner-copy');copy.append(node('strong','',event.icon+' '+event.name),node('p','',event.message));const x=node('button','event-close','×');x.type='button';x.setAttribute('aria-label','Закрыть поздравление');x.onclick=()=>{write('sandpex-event-closed:'+key,'1');banner.remove()};banner.append(copy,x);document.body.append(banner)}
 newsCard(event);
}
async function sync(){if(syncing||!fetchClock)return;syncing=true;try{const start=performance.now(),data=await fetchClock();const stamp=Date.parse(data);if(!Number.isFinite(stamp))throw Error('clock');serverAnchor=stamp+(performance.now()-start)/2;clockAt=performance.now();draw()}catch{if(serverAnchor!==null)draw()}finally{syncing=false}}
export function setEventAdmin(isAdmin){allowedPreview=!!isAdmin;preview=allowedPreview?(read('sandpex-event-preview')||'auto'):'auto';draw()}
export function setEventPreview(value){if(!allowedPreview)return;preview=definitions[value]?value:'auto';write('sandpex-event-preview',preview);draw()}
export function getEventPreview(){return allowedPreview?preview:'auto'}
export function refreshEventNews(){draw()}
export function initEvents(clock){if(initialized)return;initialized=true;fetchClock=clock|| (async()=>{const r=await fetch(CONFIG.supabaseUrl+'/rest/v1/rpc/site_clock',{method:'POST',headers:{apikey:CONFIG.supabasePublicKey,'Content-Type':'application/json'},body:'{}',cache:'no-store'});if(!r.ok)throw Error('clock');return r.json()});sync();setInterval(()=>{if(!document.hidden)draw()},15000);setInterval(()=>{if(!document.hidden)sync()},300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){draw();sync()}});window.addEventListener('online',sync)}
if(document.body?.dataset.arcadeEvent==='true')initEvents();
