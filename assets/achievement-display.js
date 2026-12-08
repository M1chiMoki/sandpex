import {el,dialog,notice,empty,state,rpc,query,dateText,refreshAchievementsOnce} from './common.js?v=78';

const nf=new Intl.NumberFormat('ru-RU'),format=n=>nf.format(Number(n)||0);
const groups=[
 {key:'easy',title:'Начало пути',description:'Первые шаги в SandPex',symbol:'Ⅰ'},
 {key:'medium',title:'Погружение',description:'Знакомства, исследования и открытия',symbol:'Ⅱ'},
 {key:'hard',title:'Редкие свершения',description:'Вклад в сообщество и его историю',symbol:'Ⅲ'},
 {key:'epic',title:'След в истории',description:'След, который нельзя не заметить',symbol:'Ⅳ'},
 {key:'legendary',title:'Вершины славы',description:'Вершины, доступные немногим',symbol:'Ⅴ'},
 {key:'mythic',title:'За гранью возможного',description:'За пределами известного. Их условия скрыты до получения.',symbol:'✦'}
];
const groupOf=a=>groups.find(g=>g.key===a.tier)||groups[0];
// Explicit numeric difficulty, independent of display names and RPC row order.
const difficultyOrder=['first_post','tag','birthday','halloween','newyear','spring','photographer','friend','researcher','cosmos_5','writer','gallery','veteran','cosmos_15','archivist','heart','cosmos_30','cosmos_50','posts_100','likes_500','cosmos_100','cosmos_200','cosmos_300','cosmos_500','archive_1000','likes_2500','posts_500','grandmaster','mythic_archive','mythic_chronicle','mythic_heart','cosmos_1000'];
const difficulty=(a)=>{const rank=Number(a.sort_order);return Number.isFinite(rank)&&rank>0?rank:difficultyOrder.includes(a.code)?(groups.findIndex(g=>g.key===a.tier)+1)*100+difficultyOrder.indexOf(a.code)+1:999};
const byDifficulty=(a,b)=>groups.indexOf(groupOf(a))-groups.indexOf(groupOf(b))||difficulty(a)-difficulty(b)||String(a.code).localeCompare(String(b.code),'ru',{numeric:true});

const themeOf=a=>['standard','void','nebula','archive','heart'].includes(a.theme)?a.theme:'standard';
const percentOf=a=>a.population?Math.min(100,Math.max(0,Number(a.total)/Number(a.population)*100)):0;
function percentText(a){const p=percentOf(a);return p>0&&p<.1?'<0,1%':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(p)+'%'}
function ring(a,size='large'){const percent=percentOf(a),pie=el('div',{class:'achievement-ring '+size,role:'img','aria-label':percentText(a)+' пользователей получили'},el('span',{},percentText(a)));pie.style.setProperty('--progress',percent+'%');return pie}
function stat(label,value,note=''){return el('div',{class:'achievement-stat'},el('span',{},label),el('strong',{},value),note?el('small',{},note):null)}
const glyphs=new Map();
function centeredGlyph(icon){
 if(glyphs.has(icon))return glyphs.get(icon);
 try{const c=document.createElement('canvas');c.width=c.height=160;const g=c.getContext('2d',{willReadFrequently:true});g.font='94px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(icon,80,80);const px=g.getImageData(0,0,160,160).data;let l=160,r=-1,t=160,b=-1;
 for(let y=0;y<160;y++)for(let x=0;x<160;x++)if(px[(y*160+x)*4+3]>16){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
 if(r<l||b<t)throw Error('empty glyph');const w=r-l+1,h=b-t+1,scale=104/Math.max(w,h),out=document.createElement('canvas');out.width=out.height=112;out.getContext('2d').drawImage(c,l,t,w,h,(112-w*scale)/2,(112-h*scale)/2,w*scale,h*scale);const url=out.toDataURL();glyphs.set(icon,url);return url}catch{return null}
}
// Paint native emoji immediately; normalize alignment only for visible glyphs.
// At most two small canvases are processed in an idle/frame callback, never in the
// synchronous render of the whole achievement catalog.
const pendingGlyphs=new Map();let glyphJob=0;
function flushGlyphs(deadline){glyphJob=0;if(document.hidden||document.documentElement.dataset.performance==='low'){pendingGlyphs.clear();return}let count=0;for(const [node,icon] of pendingGlyphs){pendingGlyphs.delete(node);if(!node.isConnected)continue;const url=centeredGlyph(icon);if(url)node.replaceChildren(el('img',{src:url,alt:'',class:'achievement-glyph',draggable:'false'}));if(++count>=2||deadline?.timeRemaining?.()<2)break}if(pendingGlyphs.size)queueGlyphJob()}
function queueGlyphJob(){if(glyphJob||document.hidden)return;glyphJob=typeof requestIdleCallback==='function'?requestIdleCallback(flushGlyphs,{timeout:250}):requestAnimationFrame(()=>flushGlyphs())}
const glyphObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.target.isConnected){glyphObserver.unobserve(entry.target);continue}if(!entry.isIntersecting)continue;glyphObserver.unobserve(entry.target);if(document.documentElement.dataset.performance==='low')continue;pendingGlyphs.set(entry.target,entry.target.textContent);queueGlyphJob()}},{rootMargin:'60px'}):null;
function symbol(a,secret=false){
 if(secret)return el('span',{class:'achievement-symbol mythic-question','aria-hidden':'true'},'?');
 if(a.code==='cosmos_1000')return el('span',{class:'achievement-symbol void-symbol','aria-hidden':'true'},el('img',{src:'assets/openmoji-E20D.svg',alt:'',class:'achievement-glyph void-glyph',draggable:'false'}));
 const url=glyphs.get(a.icon),node=el('span',{class:'achievement-symbol','aria-hidden':'true'},url?el('img',{src:url,alt:'',class:'achievement-glyph',draggable:'false'}):a.icon);
 if(!url&&document.documentElement.dataset.performance!=='low')glyphObserver?.observe(node);
 return node
}
// Static rare styling at rest. Short local effects are driven by interaction
// in CSS, so the collection has zero continuously animated layers.
function fx(node,a,secret=false){const tier=groupOf(a).key;if(tier==='legendary'||tier==='mythic')node.classList.add('achievement-fx','fx-'+tier,'fx-theme-'+(secret?'standard':themeOf(a)));return node}
function achievementDetails(a){
 const secret=a.hidden&&!state.admin;if(secret){const {body}=dialog('Неизвестное достижение');body.append(el('div',{class:'mythic-locked-detail'},symbol(a,true),el('h3',{},'???'),el('p',{},'Никто не узнает настоящее условие, пока достижение не будет получено.')));return}
 const {body,dialog:d}=dialog(a.title);d.classList.add('achievement-detail-dialog');const group=groupOf(a),earned=!!a.earned_at;
 body.append(fx(el('div',{class:'achievement-detail-hero '+group.key+(earned?'':' locked')},el('div',{class:'achievement-large-icon'},symbol(a)),el('div',{class:'achievement-detail-info'},el('span',{class:'achievement-tier'},group.title),el('h2',{},a.title),el('p',{},a.description),el('span',{class:'achievement-status '+(earned?'earned':'')},earned?'✓ Получено':'Ещё не получено'))),a),el('section',{class:'achievement-rate'},ring(a),el('div',{},el('div',{class:'eyebrow'},'Редкость достижения'),el('h3',{},format(a.total)+' из '+format(a.population)),el('p',{class:'muted'},'игроков получили эту награду'))),el('div',{class:'achievement-stat-grid'},stat('Всего получили',format(a.total),'За всё время'),stat('В этом месяце',format(a.month_total)),state.profile?stat('У твоих друзей',format(a.friends_total)):null,stat('Статус',earned?'Получено':'Не получено',earned?dateText(a.earned_at):'')));
 if(a.code==='cosmos_1000')body.append(el('small',{class:'muted achievement-icon-credit'},'Значок: ',el('a',{href:'https://openmoji.org/library/emoji-E20D/',target:'_blank',rel:'noopener'},'OpenMoji'), ' · ',el('a',{href:'https://creativecommons.org/licenses/by-sa/4.0/',target:'_blank',rel:'noopener'},'CC BY-SA 4.0')));
}
function badge(a,{compact=false}={}){
 const group=groupOf(a),b=fx(el('button',{class:'achievement-emblem '+group.key+(compact?' compact':''),type:'button','aria-label':a.title+': '+a.description,title:a.title+' — '+a.description,onclick:()=>achievementDetails(a)},symbol(a)),a);
 if(compact)b.append(el('span',{class:'achievement-tip',role:'tooltip'},el('strong',{},a.title),el('small',{},a.description)));return b
}
const reads=new Map();
async function readAchievements(id,own=false){
 if(own&&state.terms)await refreshAchievementsOnce();
 const key=[state.profile?.id||'anon',state.admin,id].join(':'),old=reads.get(key);
 if(old&&Date.now()-old.at<30000)return old.promise;
 const promise=rpc('achievement_catalog_page',{target:id}).catch(err=>{reads.delete(key);throw err});
 reads.set(key,{at:Date.now(),promise});if(reads.size>40)reads.delete(reads.keys().next().value);return promise;
}
export async function renderAchievements(p,own){
 const tray=el('span',{class:'achievement-tray'});
 try{const rows=await readAchievements(p.id,own),earned=rows.filter(a=>a.earned_at).sort((a,b)=>percentOf(a)-percentOf(b)||Number(a.total)-Number(b.total)||byDifficulty(b,a));
 tray.append(...earned.slice(0,5).map(a=>badge(a,{compact:true})));
 if(earned.length>5)tray.append(el('button',{class:'achievement-more',type:'button',title:'Ещё '+(earned.length-5)+' достижений','aria-label':'Ещё '+(earned.length-5)+' достижений',onclick:()=>{const {body}=dialog('Достижения · '+p.nickname);body.append(el('div',{class:'achievement-expanded'},...earned.map(a=>el('div',{class:'achievement-expanded-item'},badge(a),el('div',{},el('strong',{},a.title),el('small',{class:'muted'},a.description))))))}},'+'+(earned.length-5)));
 tray.append(el('a',{class:'achievement-all',href:'achievements.html?profile='+p.id,title:'Все достижения','aria-label':'Все достижения'},symbol({icon:'🏆'})));return tray
 }catch(e){console.warn('achievements unavailable',e.message);return null}
}
function card(a,revealed=false){
 const group=groupOf(a),secret=a.hidden&&!revealed,earned=!!a.earned_at;
 const label=secret?'Неизвестное достижение':a.title+' — '+a.description;
 const status=secret?(state.admin?'Нажмите, чтобы раскрыть':'Засекречено'):earned?'✓ Получено':'Закрыто';
 const entry=fx(el('button',{type:'button',class:'achievement-card '+group.key+' '+(earned?'obtained':'locked')+(secret?' mythic-secret':''),'aria-label':label},el('span',{class:'achievement-emblem '+group.key},symbol(a,secret)),el('div',{class:'achievement-card-copy'},el('strong',{},secret?'???':a.title),el('p',{},secret?'Условие неизвестно':a.description),secret?el('small',{class:'muted'},'Откроется после получения'):el('small',{class:'muted'},'Получили: '+format(a.total)+' · За месяц: '+format(a.month_total)+(state.profile?' · У друзей: '+format(a.friends_total):''))),el('div',{class:'achievement-card-end'},secret?el('span',{class:'mythic-lock-symbol','aria-hidden':'true'},'✦'):ring(a,'small'),el('small',{class:'achievement-status '+(earned?'earned':'')},status))),a,secret);
 entry.onclick=()=>{if(secret&&state.admin){const next=card(a,true);entry.replaceWith(next);next.classList.add('mythic-revealed');next.focus({preventScroll:true});return}achievementDetails(a)};
 return entry;
}
export async function achievementsPage(){
 const target=document.getElementById('achievement-main');if(!target)return;const id=new URLSearchParams(location.search).get('profile')||state.profile?.id;
 if(!id){target.replaceChildren(empty('Откройте достижения из своего профиля.'));return}
 target.replaceChildren(el('div',{class:'achievement-page-loading'},el('h2',{},'Достижения'),el('p',{class:'muted'},'Собираем коллекцию…'),el('div',{class:'achievement-skeleton'})));
 try{
 const [rows,{data:profile}]=await Promise.all([readAchievements(id,id===state.profile?.id),query(state.db.from('profiles').select('nickname').eq('id',id).maybeSingle())]);
 if(!rows.length){target.replaceChildren(empty('Достижения профиля недоступны'));return}
 const obtained=rows.filter(a=>a.earned_at).length,progress=Math.round(obtained/rows.length*100),bar=el('div',{class:'achievement-progress'},el('span',{style:'width:'+progress+'%'}));
 const hero=el('section',{class:'achievement-hero'},el('div',{class:'achievement-hero-copy'},el('a',{class:'achievement-back',href:'saddit.html?profile='+id},'← Профиль'),el('div',{class:'eyebrow'},'SANDPEX · КОЛЛЕКЦИЯ'),el('h1',{},'Достижения'),el('p',{},profile?.nickname||'Игрок SandPex'),el('div',{class:'achievement-progress-label'},el('strong',{},obtained+' / '+rows.length),el('span',{},progress+'% коллекции')),bar),el('div',{class:'achievement-hero-trophy','aria-hidden':'true'},'🏆'));
 target.replaceChildren(hero,el('div',{class:'achievement-page-heading'},el('h2',{},'Все достижения'),el('small',{class:'muted'},'От первых шагов к невозможному')));
 for(const g of groups){const groupRows=rows.filter(a=>a.tier===g.key).sort(byDifficulty);if(!groupRows.length)continue;
 const heading=el('div',{class:'achievement-group-head'},el('div',{class:'achievement-group-name'},el('span',{class:'achievement-tier-symbol','aria-hidden':'true'},g.symbol),el('div',{},el('h2',{},g.title),el('p',{class:'muted'},g.description))),el('span',{class:'achievement-group-count'},groupRows.filter(a=>a.earned_at).length+' / '+groupRows.length));
 const section=el('section',{class:'achievement-group '+g.key},heading,el('div',{class:'achievement-cards'},...groupRows.map(a=>card(a))));target.append(section)
 }
 }catch(e){target.replaceChildren(notice(e.message,'error'))}
}
