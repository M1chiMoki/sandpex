import {el,btn,dialog,notice,empty,toast,working,state,init,subscribe,installHeader,openAccount,avatar,profileLabel,getProfiles,dateText} from '../common.js?v=76';
import {Chess,replay,record,labels,LEVELS,BOT_ORDER,analyze} from './engine.js?v=69';
import {premoveDestinations,legalPremove} from './premove.js?v=69';
import {TIME_CONTROLS,validControl,modeLabel,clockRemaining,formatClock} from './clock.js?v=71';
import {attachMentionPreview} from '../mention-preview.js?v=76';
const main=document.getElementById('chess-main'),params=new URLSearchParams(location.search);
const files='abcdefgh',pieces={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const pieceNames={k:'король',q:'ферзь',r:'ладья',b:'слон',n:'конь',p:'пешка'};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let lobby=null,game=null,chess=null,review=-1,selected=null,flipped=false,arrows=[],marks=new Set(),draft=null,arrowMode=false,boardWrap,board,svg,boardStatus,moveList,assessment,actionArea,topPlayer,bottomPlayer,mouse=null,ghost=null,pending=false,loading=false,userId=null,lastLobbyKey='',polling=false,loadGeneration=0,lastLobbyPoll=0,lastGamePoll=0,provisional=null,pieceLayer,annotationLayer,cellNodes=new Map(),pieceNodes=new Map(),flashMove=null,flashTimer=0;
let premove=null,premovesEnabled=true,rematchWaiting=null,postgameBusy=false,waitingOpponent=null;
let selectedTime='standard',searchingMode=null,searchBusy=false,searchPrevious=null,lastSearchPoll=0;
let leaderProfiles={},leaderProfileAt=0,leaderProfileBusy=false,openingGame=false,authLoading=false;
let profileCache={},lastProfilePoll=0,profileLoading=false,clockNodes={},clockServer=0,clockLocal=0,moveSentAt=0;
const monotonic=()=>typeof performance!=='undefined'?performance.now():Date.now();
function syncClock(data,rtt=0){if(Number.isFinite(data?.server_now)){clockServer=data.server_now+Math.min(250,Math.max(0,rtt/2));clockLocal=monotonic()}}
const serverNow=()=>clockServer?clockServer+monotonic()-clockLocal:Date.now();
const isTimed=g=>g?.mode==='ranked'&&validControl(g.time_control);
const isWaiting=g=>isTimed(g)&&g.status==='active'&&!g.turn_started_at;
function updateClocks(){
 if(!isTimed(game))return;const now=pending&&provisional&&moveSentAt?moveSentAt:serverNow();
 for(const c of ['w','b']){
  const node=clockNodes[c];if(!node)continue;
  const ms=clockRemaining(game,c,now),value=formatClock(ms);if(node.textContent!==value)node.textContent=value;
  node.classList.toggle('running',game.status==='active'&&!!game.turn_started_at&&game.clock_turn===c);
  node.classList.toggle('urgent',ms<10000&&game.status==='active');
 }
}
function presence(p,own){if(!p||p.restricted)return '';if(p.show_online===false)return 'Статус скрыт';if(own||p.last_seen_at&&Date.now()-Date.parse(p.last_seen_at)<180000)return 'В сети';return p.last_seen_at?'Был(а) в сети '+dateText(p.last_seen_at):'Был(а) в сети давно'}
async function refreshPlayerProfiles(force=false){
 if(!game||game.mode!=='ranked'||profileLoading||!force&&Date.now()-lastProfilePoll<18000)return;
 const id=game.id,gen=loadGeneration,opponent=game.white_id===userId?game.black_id:game.white_id;
 if(!opponent)return;profileLoading=true;lastProfilePoll=Date.now();
 try{const data=await getProfiles([opponent]);if(game?.id===id&&gen===loadGeneration){const before=JSON.stringify(profileCache[opponent]);Object.assign(profileCache,data);if(before!==JSON.stringify(profileCache[opponent]))renderPlayers()}}catch{}finally{profileLoading=false}
}
let analysisCache=new Map(),analysisJobs=new Map(),analysisWorker=null,analysisFailed=new Set();
const settingKey=()=> 'sandpex-chess-settings:'+userId;
const analysisStorageKey=()=> 'sandpex-chess-analysis-v3:'+userId;
function loadChessSettings(){try{const data=JSON.parse(localStorage.getItem(settingKey())||'{}');premovesEnabled=data.premoves!==false;selectedTime=validControl(data.time_control)?data.time_control:'standard'}catch{premovesEnabled=true;selectedTime='standard'}}
function saveChessSettings(){try{localStorage.setItem(settingKey(),JSON.stringify({premoves:premovesEnabled,time_control:selectedTime}))}catch{}}
function openChessSettings(){
 const {body,close}=dialog('Настройки шахмат');
 const toggle=el('input',{type:'checkbox'});toggle.checked=premovesEnabled;
 toggle.addEventListener('change',()=>{premovesEnabled=toggle.checked;saveChessSettings();if(!premovesEnabled)clearPremove();});
 body.append(el('label',{class:'chess-setting'},el('div',{},el('b',{},'Предходы'),el('p',{class:'chess-help'},'Задай один ход заранее во время ожидания соперника. Он выполнится только если останется законным.')),toggle),btn('Готово',close,'primary'));
}
function loadAnalysisCache(){analysisCache=new Map();analysisFailed.clear();try{const data=JSON.parse(localStorage.getItem(analysisStorageKey())||'[]');if(Array.isArray(data))for(const [k,v] of data.slice(-240))if(typeof k==='string'&&v?.method==='expected-v3'&&labels[v.label])analysisCache.set(k,v)}catch{}}
function saveAnalysisCache(){while(analysisCache.size>240)analysisCache.delete(analysisCache.keys().next().value);try{localStorage.setItem(analysisStorageKey(),JSON.stringify([...analysisCache]))}catch{}}
function cancelAnalysisJobs(){analysisWorker?.terminate();analysisWorker=null;analysisJobs.clear();analysisFailed.clear()}
function analysisKey(m,i){return game.id+':'+i+':'+m.from+m.to+(m.promotion||'')}
function rawHistory(){return provisional?[...game.history,provisional]:game.history}
function getOwnAnalysis(m,i){if(game?.mode!=='training'||m?.color!==game.color)return null;return analysisCache.get(analysisKey(m,i))||m.analysis||null}
function assessedIndex(){
 if(game?.mode!=='training')return -1;const h=rawHistory(),i=atPly()-1;
 if(review!==-1)return h[i]?.color===game.color?i:-1;
 for(let j=i;j>=0;j--)if(h[j].color===game.color)return j;
 return -1;
}
function finishAnalysis(key,a){
 const job=analysisJobs.get(key);if(!job)return;analysisJobs.delete(key);
 if(job.gen!==loadGeneration)return;
 if(a&&labels[a.label]){analysisCache.set(key,a);saveAnalysisCache()}else analysisFailed.add(key);
 if(game?.id!==job.gameId||game.mode!=='training')return;
 const i=assessedIndex(),m=rawHistory()[i];
 if(a&&m&&analysisKey(m,i)===key&&job.fresh&&review===-1&&chess?.get(m.to)?.color===game.color)playFlash({...m,analysis:a});
 renderHistory();renderAnnotation();
}
function runFallback(job){
 setTimeout(()=>{if(!analysisJobs.has(job.key))return;try{finishAnalysis(job.key,analyze(replay(job.history),job.move,job.history.length,{maxDepth:5,budgetMs:230,maxNodes:150000}))}catch{finishAnalysis(job.key,null)}},0)
}
function requestCurrentAnalysis(){
 const i=assessedIndex();if(i<0)return;const h=rawHistory(),m=h[i],key=analysisKey(m,i);
 if(getOwnAnalysis(m,i)?.method==='expected-v3'||analysisJobs.has(key)||analysisFailed.has(key))return;
 const job={key,history:h.slice(0,i).map(({from,to,promotion})=>({from,to,...(promotion?{promotion}:{})})),move:{from:m.from,to:m.to,...(m.promotion?{promotion:m.promotion}:{})},gen:loadGeneration,gameId:game.id,fresh:!!provisional&&i===h.length-1};
 analysisJobs.set(key,job);
 if(typeof Worker==='undefined'){runFallback(job);return}
 try{
  if(!analysisWorker){
   analysisWorker=new Worker(new URL('assets/chess/analysis-worker.js?v=69',location.href),{type:'module'});
   analysisWorker.onmessage=({data})=>finishAnalysis(data.key,data.analysis);
   analysisWorker.onerror=()=>{analysisWorker?.terminate();analysisWorker=null;for(const j of analysisJobs.values())runFallback(j)};
  }
  analysisWorker.postMessage({key,history:job.history,move:job.move});
 }catch{runFallback(job)}
}
function errorText(e){return String(e?.message||e||'Не удалось выполнить действие')}
async function api(action,extra={}){
 if(!state.db||!state.user)throw Error('Войдите в аккаунт SandPex');
 const started=monotonic();const {data,error}=await state.db.functions.invoke('sandpex-chess',{body:{action,...extra}});
 if(error){let message;try{message=(await error.context?.json())?.error}catch{}throw Error(message||error.message||'Нет связи с шахматным сервером')}
 if(data?.error)throw Error(data.error);syncClock(data,monotonic()-started);return data;
}
const signed=n=>n>0?'+'+n:String(n??0);
const onAccount=()=>openAccount();
function displayError(e){toast(errorText(e),'error')}
function link(label,href){return el('a',{class:'btn ghost',href},label)}
function showWelcome(){main.replaceChildren(el('section',{class:'chess-hero'},el('div',{},el('div',{class:'chess-kicker'},'SandPex · Шах & Мат'),el('h1',{},'Три испытания'),el('p',{},'Открой шахматный клуб, победив трёх соперников. Затем сыграй с друзьями в рейтинговых партиях.')),el('div',{class:'chess-emblem','aria-hidden':'true'},'♞')),el('section',{class:'chess-card'},el('h2',{},'Войди, чтобы играть'),el('p',{},'Победы и рейтинг сохраняются в твоём профиле.'),btn('Войти',onAccount,'primary'),link('На карту','index.html')))}
function describeGame(g){if(g.mode==='training')return LEVELS[g.level-1].name+' · бот '+LEVELS[g.level-1].elo;return (g.white_id===userId?g.black_nick:g.white_nick)||'Друг'}
function lobbyView(){
 if(!lobby||game)return;const p=lobby.progress,training=lobby.games.find(g=>g.status==='active'&&g.mode==='training'),ratingGame=lobby.games.find(g=>g.status==='active'&&g.mode==='ranked');
 const hero=el('section',{class:'chess-hero'},el('div',{},el('div',{class:'chess-kicker'},'SandPex · Шах & Мат'),el('h1',{},p.cleared===3?'Игровой зал':'Три шахматных испытания'),el('p',{},p.cleared===3?'Выбирай контроль времени, играй с друзьями и другими участниками клуба.':'Победи ботов по очереди, чтобы открыть рейтинговые партии с друзьями.')),p.cleared===3?el('div',{class:'chess-rating'},'♜ ',p.rating,el('small',{},'ELO')):el('div',{class:'chess-emblem','aria-hidden':'true'},'♞'));
 const children=[hero,el('div',{class:'chess-lobby-title'},el('h2',{},p.cleared<3?'Испытания · '+p.cleared+'/3':'Режимы игры'),btn('⚙ Настройки',openChessSettings,'ghost',true))];
 const levels=el('section',{class:'chess-lobby-grid'});let botSection=null;
 function levelCard(level,challenge){
  const v=LEVELS[level-1],locked=challenge&&level>p.cleared+1,b=btn(training?.level===level?'Продолжить':locked?'Закрыто':'Играть',()=>working(b,async()=>{if(training?.level===level)return openGame(training.id);const r=await api('start',{level});await openGame(r.game_id)}),'primary');
  b.disabled=!!searchingMode||locked||!!training&&training.level!==level;
  return el('div',{class:'chess-card chess-level'},el('div',{class:'chess-level-mark'},level===6?'♛':level>=3?'♜':'♞'),challenge?el('span',{class:'tag'},locked?'Закрыто':'Испытание '+level):null,el('h2',{},v.name),el('small',{},'≈ '+v.elo+' ELO'),b)
 }
 if(p.cleared<3){
  for(const level of [1,2,3])if(level>p.cleared||training?.level===level)levels.append(levelCard(level,true));
  children.push(levels);
 }else{
  for(const level of BOT_ORDER)levels.append(levelCard(level,false));
  botSection=el('section',{class:'chess-card chess-bot-section'},el('h2',{},'Игра с ботом'),el('p',{class:'chess-help'},'Тренировки не меняют рейтинг. Выбери силу соперника.'),levels)
 }
 if(p.cleared===3){
  if(!ratingGame){
   const modes=el('div',{class:'chess-time-modes','aria-label':'Контроль времени'});
   for(const [key,cfg] of Object.entries(TIME_CONTROLS)){
    const b=el('button',{type:'button',class:'chess-time-choice'+(selectedTime===key?' selected':''),'aria-pressed':String(selectedTime===key),onclick:()=>{if(!searchingMode&&!searchBusy){selectedTime=key;saveChessSettings();lobbyView()}}},el('strong',{},cfg.label),el('span',{},cfg.name),el('small',{},cfg.detail));
    b.disabled=!!searchingMode||searchBusy;modes.append(b)
   }
   const find=btn(searchingMode?'Отменить поиск':'Найти игру',()=>{(searchingMode?cancelSearch():beginSearch()).catch(displayError)},searchingMode?'secondary':'primary');find.disabled=searchBusy;
   const counts=lobby.queue_counts||{},sum=['blitz','standard','long'].reduce((n,k)=>n+Number(counts[k]||0),0);
   children.push(el('section',{class:'chess-card chess-match-v174'},el('div',{class:'chess-match-heading'},el('div',{},el('h2',{},'Рейтинговая игра'),el('p',{class:'chess-help'},'Найди соперника среди участников клуба.')),searchingMode?el('span',{class:'chess-search-live'},el('span',{class:'chess-analysis-spinner'}),'Поиск…'):null),modes,find,
    el('div',{class:'chess-queue-count','aria-live':'polite'},'Сейчас в очереди: ',el('strong',{},Number(counts[selectedTime]||0)),el('small',{},' · '+TIME_CONTROLS[selectedTime].name+' · Всего: '+sum))));
  }
  const friends=el('div',{class:'chess-list'}),invites=el('div',{class:'chess-list'}),history=el('div',{class:'chess-list'});
  for(const f of lobby.friends){const b=btn('Пригласить',()=>working(b,async()=>{await api('invite',{target:f.id,time_control:selectedTime});waitingOpponent=f.id;toast('Приглашение отправлено · '+modeLabel(selectedTime));await refreshLobby(true)}),'primary',true);b.disabled=!!searchingMode||searchBusy||f.cleared<3||!!ratingGame||lobby.invites.some(i=>i.sender_id===f.id||i.recipient_id===f.id);friends.append(el('div',{class:'chess-person'},el('div',{},el('b',{},f.nickname),el('small',{},f.cleared===3?f.rating+' ELO':'Не прошёл три уровня ('+f.cleared+'/3)')),b))}
  if(!lobby.friends.length)friends.append(empty('Добавь друзей в SandPex, чтобы пригласить их.'));
  for(const i of lobby.invites){const incoming=i.recipient_id===userId;const accept=btn('Принять',()=>working(accept,async()=>{const r=await api('accept',{target:i.id});await openGame(r.game_id)}),'primary',true);accept.disabled=!!ratingGame||!!searchingMode||searchBusy;const decline=btn(incoming?'Отклонить':'Отменить',()=>working(decline,async()=>{await api(incoming?'decline':'cancel',{target:i.id});await refreshLobby(true)}),'ghost',true);invites.append(el('div',{class:'chess-person'},el('div',{},el('b',{},i.nickname),el('small',{},(i.rematch_game_id?(incoming?'Предложение реванша':'Реванш · ожидает ответа'):(incoming?'Входящее приглашение':'Ожидает ответа'))+' · '+modeLabel(i.time_control))),el('div',{class:'row'},incoming?accept:null,decline)))}
  if(!lobby.invites.length)invites.append(empty('Нет приглашений'));
  if(ratingGame){const b=btn('Открыть партию',()=>openGame(ratingGame.id).catch(displayError),'primary');children.push(el('section',{class:'chess-card'},el('h2',{},'Активная партия'),el('p',{},'Соперник: '+describeGame(ratingGame)+' · '+modeLabel(ratingGame.time_control)),b))}
  for(const g of lobby.games.filter(g=>g.mode==='ranked'&&g.status==='finished')){const color=g.white_id===userId?'w':'b',delta=color==='w'?g.delta_w:g.delta_b;history.append(el('div',{class:'chess-game-row'},el('div',{},el('b',{},describeGame(g)),el('small',{},(g.reason==='Партия отменена до начала'?'Отменена':g.winner==='draw'?'Ничья':g.winner===color?'Победа':'Поражение')+' · '+signed(delta)+' ELO · '+modeLabel(g.time_control))),btn('Партия',()=>openGame(g.id).catch(displayError),'ghost',true)))}
  children.push(el('div',{class:'chess-lobby-columns'},el('section',{class:'chess-card'},el('h2',{},'Друзья'),friends),el('section',{class:'chess-card'},el('h2',{},'Приглашения'),invites)),el('div',{class:'chess-lobby-columns'},el('section',{class:'chess-card'},el('h2',{},'Мой рейтинг'),el('p',{},p.wins+' побед · '+p.losses+' поражений · '+p.draws+' ничьих'),el('p',{class:'chess-help'},'До 1000: +30 / −30. 1000–1999: +20 / −40. От 2000: +10 / −50. Бонусы: прекрасный +5, блестящий +10. Ничья: 0 ELO каждому, без бонусов. Бонусы начисляются после завершения остальных партий.')),el('section',{class:'chess-card'},el('h2',{},'История партий'),history.childElementCount?history:empty('Рейтинговых партий ещё нет'))))
 }else children.push(el('section',{class:'chess-card'},el('h2',{},'Рейтинговые партии пока закрыты'),el('p',{},'Стартовый рейтинг 300 ELO. Победи на всех трёх уровнях, чтобы играть с друзьями.')));
 if(p.cleared<3)children.push(el('p',{class:'chess-help'},'Оценка силы ботов ориентировочная. Во время тренировок доступны разбор собственных ходов и просмотр истории.'));
 const ranks=el('div',{class:'chess-ranking-list'});
 for(const p of lobby.leaderboard||[]){const place=Number(p.place),profile=leaderProfiles[p.id]||{id:p.id,nickname:p.nickname};ranks.append(el('button',{type:'button',class:'chess-rank-row'+(p.id===userId?' own':''),onclick:()=>openRankProfile(p),'aria-label':'Шахматный профиль '+p.nickname},el('span',{class:'chess-rank-num'+(place<=3?' podium-'+place:'')},place<=3?['🥇','🥈','🥉'][place-1]:place),avatar(profile),el('span',{class:'chess-rank-name'},el('strong',{},profile.nickname),p.id===userId?el('small',{},'Вы'):null),el('span',{class:'chess-rank-rating'},p.rating,el('small',{},'ELO'))))}
 if(!ranks.childElementCount)ranks.append(empty('Пока нет игроков, открывших рейтинг.'));
 const leader=el('aside',{class:'chess-card chess-leaderboard'},el('div',{class:'chess-leaderboard-head'},el('span',{class:'chess-leader-icon'},'♜'),el('div',{},el('h2',{},'Топ игроков'),el('div',{class:'chess-help'},'Рейтинг клуба · топ 20'))),ranks);
 main.replaceChildren(hero,el('div',{class:'chess-lobby-shell'},el('section',{class:'chess-lobby-content'},...children.slice(1)),leader),...(botSection?[botSection]:[]))
}
async function refreshLeaderboardProfiles(){
 if(leaderProfileBusy||!lobby||game)return;
 const ids=(lobby.leaderboard||[]).map(p=>p.id),now=Date.now();if(!ids.length||now-leaderProfileAt<60000&&ids.every(id=>Object.hasOwn(leaderProfiles,id)))return;
 const gen=loadGeneration;leaderProfileBusy=true;leaderProfileAt=now;
 try{const data=await getProfiles(ids);if(gen===loadGeneration){const old=JSON.stringify(leaderProfiles);leaderProfiles={...leaderProfiles,...Object.fromEntries(ids.map(id=>[id,data[id]||null]))};if(old!==JSON.stringify(leaderProfiles)&&!game)lobbyView()}}catch{}finally{leaderProfileBusy=false}
}
async function openRankProfile(row){
 const {body}=dialog('Шахматный профиль'),profile=leaderProfiles[row.id]||{id:row.id,nickname:row.nickname};
 const head=el('div',{class:'chess-profile-header'},avatar(profile),el('div',{},profileLabel(profile,{links:false}),el('p',{class:'chess-help'},'Место #'+row.place+' · '+row.rating+' ELO')));
 const stats=el('div',{class:'chess-profile-metrics'},notice('Загрузка статистики…'));
 const external=el('a',{class:'btn secondary',href:'saddit.html?profile='+encodeURIComponent(row.id),target:'_blank',rel:'noopener noreferrer'},'Профиль Saddit ↗');
 body.append(head,stats,external);
 try{
  const [data,profiles]=await Promise.all([api('player_stats',{target:row.id}),getProfiles([row.id]).catch(()=>({}))]);
  const p=profiles[row.id]||profile;if(p.restricted){external.remove();throw Error('Профиль недоступен')}
  head.replaceChildren(avatar(p),el('div',{},profileLabel(p,{links:false}),el('p',{class:'chess-help'},data.rating+' ELO')));
  const tile=(label,value)=>el('div',{class:'chess-profile-stat'},el('strong',{},value),el('small',{},label));
  stats.replaceChildren(tile('Рейтинговые партии',data.games),tile('Победы',data.games?Math.round(data.wins/data.games*100)+'%':'—'),tile('Блестящие ходы',data.analyzed_moves?data.brilliant:'—'),tile('Примерная точность',data.accuracy==null?'—':Math.round(data.accuracy)+'%'),el('p',{class:'chess-help chess-stats-note'},data.wins+' побед · '+data.losses+' поражений · '+data.draws+' ничьих. Точность и блестящие ходы учитываются по завершённым рейтинговым партиям с доступными оценками (с 1.7.5); '+data.analyzed_moves+' оценённых ходов.'))
 }catch(e){stats.replaceChildren(notice(errorText(e),'error'))}
}
function rememberAccess(){try{const key='sandpex-chess-access-v175';if(lobby?.progress?.cleared===3&&userId)sessionStorage.setItem(key,userId);else sessionStorage.removeItem(key)}catch{}}
async function refreshLobby(force=false){
 if(!state.profile||loading)return;loading=true;const id=state.profile.id,gen=loadGeneration;
 try{const data=await api('lobby');if(gen!==loadGeneration||id!==state.profile?.id)return;lobby=data;rememberAccess();const key=JSON.stringify(data);if(force||key!==lastLobbyKey){lastLobbyKey=key;lobbyView();if(game?.status==='finished'&&game.mode==='ranked')renderControls();if(game)renderPlayers()}refreshLeaderboardProfiles()}
 finally{loading=false}
}
function setQueueCounts(data){if(lobby&&data?.queue_counts)lobby={...lobby,queue_counts:data.queue_counts}}
async function beginSearch(previous=null){
 if(pending||postgameBusy||searchBusy||searchingMode)return;
 if(game&&validControl(game.time_control)){selectedTime=game.time_control;saveChessSettings()}
 searchPrevious=previous;searchingMode=selectedTime;rematchWaiting=null;waitingOpponent=null;
 try{if(game)await backLobby();else lobbyView();await searchTick()}
 catch(e){searchingMode=null;searchPrevious=null;lobbyView();throw e}
}
async function searchTick(){
 if(searchBusy||!searchingMode||game||!state.profile)return;
 const gen=loadGeneration;searchBusy=true;lastSearchPoll=Date.now();lobbyView();
 try{
  const result=await api('search',{time_control:searchingMode,...(searchPrevious?{game:searchPrevious}:{})});
  if(gen!==loadGeneration)return;
  setQueueCounts(result);
  if(result.game_id){searchingMode=null;searchPrevious=null;await openGame(result.game_id)}
  else if(validControl(result.searching))searchingMode=result.searching;
  else{searchingMode=null;searchPrevious=null}
 }catch(e){if(gen===loadGeneration){searchingMode=null;searchPrevious=null;displayError(e)}}
 finally{if(gen===loadGeneration){searchBusy=false;lobbyView()}}
}
async function cancelSearch(){
 if(searchBusy||!searchingMode)return;
 const gen=loadGeneration;searchBusy=true;lobbyView();
 try{const result=await api('cancel_search',{time_control:searchingMode});if(gen!==loadGeneration)return;setQueueCounts(result);searchingMode=null;searchPrevious=null;if(result.game_id)await openGame(result.game_id);else await refreshLobby(true)}
 catch(e){if(gen===loadGeneration)displayError(e)}
 finally{if(gen===loadGeneration){searchBusy=false;lobbyView()}}
}
async function postgameAction(action,target){
 if(!game||game.status!=='finished'||postgameBusy)return;const id=game.id,gen=loadGeneration;postgameBusy=true;renderControls();
 try{
  const r=await api(action,action==='rematch'?{game:id}:{target});
  if(gen!==loadGeneration||game?.id!==id)return;
  if(r.game_id){rematchWaiting=null;await openGame(r.game_id);return}
  rematchWaiting=action==='rematch'?id:null;
  if(action==='rematch')toast('Предложение реванша отправлено');
  await refreshLobby(true)
 }catch(e){if(gen===loadGeneration){displayError(e);await refreshLobby(true).catch(()=>{})}}
 finally{if(gen===loadGeneration){postgameBusy=false;if(game?.id===id)renderControls()}}
}
function rematchInvite(){
 if(!game)return null;const opponent=game.white_id===userId?game.black_id:game.white_id;
 return lobby?.invites.find(i=>i.rematch_game_id===game.id)||(!isTimed(game)?lobby?.invites.find(i=>!i.rematch_game_id&&((i.sender_id===userId&&i.recipient_id===opponent)||(i.recipient_id===userId&&i.sender_id===opponent))):null)
}
async function pollPostgame(){
 const id=game?.id,gen=loadGeneration;await refreshLobby();
 if(gen!==loadGeneration||game?.id!==id)return;
 const invite=rematchInvite();
 if(invite?.sender_id===userId)rematchWaiting=id;
 const active=lobby?.games.find(g=>g.mode==='ranked'&&g.status==='active'&&g.id!==id&&((g.white_id===game.white_id&&g.black_id===game.black_id)||(g.white_id===game.black_id&&g.black_id===game.white_id)));
 if(rematchWaiting===id&&active){rematchWaiting=null;await openGame(active.id)}
 else if(rematchWaiting===id&&!invite){rematchWaiting=null;renderControls()}
}
function setUrl(id){const u=new URL(location.href);u.searchParams.delete('training');id?u.searchParams.set('game',id):u.searchParams.delete('game');history.replaceState(null,'',u)}
async function openGame(id){if(!uuid.test(id)||openingGame)return;openingGame=true;const gen=loadGeneration;try{const g=await api('get',{game:id});if(gen!==loadGeneration)return;game=g;review=-1;selected=null;provisional=null;premove=null;searchingMode=null;searchPrevious=null;waitingOpponent=null;rematchWaiting=null;clockNodes={};lastProfilePoll=0;clearFlash();arrows=[];marks.clear();draft=null;flipped=game.color==='b';setUrl(id);buildGame();updateGame();refreshPlayerProfiles(true);await refreshLobby().catch(()=>{})}finally{openingGame=false}}
async function backLobby(){if(pending){toast('Подожди окончания текущего запроса');return}clearFlash();premove=null;game=null;chess=null;provisional=null;clockNodes={};setUrl(null);lastLobbyKey='';await refreshLobby(true)}
function playerNode(){const n=el('div',{class:'chess-player'});return n}
function buildGame(){
 topPlayer=playerNode();bottomPlayer=playerNode();boardStatus=el('div',{class:'chess-state',role:'status'});moveList=el('div',{class:'chess-move-list'});assessment=el('div');actionArea=el('div',{class:'chess-actions'});
 cellNodes=new Map();pieceNodes=new Map();board=el('div',{class:'chess-board',role:'group','aria-label':'Шахматная доска'});pieceLayer=el('div',{class:'chess-piece-layer','aria-hidden':'true'});annotationLayer=el('div',{class:'chess-annotation-layer','aria-hidden':'true'});svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','chess-arrows');svg.setAttribute('viewBox','0 0 8 8');svg.setAttribute('aria-hidden','true');
 boardWrap=el('div',{class:'chess-board-wrap'},board,pieceLayer,svg,annotationLayer);boardWrap.addEventListener('contextmenu',e=>e.preventDefault());boardWrap.addEventListener('pointerdown',pointerDown);boardWrap.addEventListener('pointermove',pointerMove);boardWrap.addEventListener('pointerup',pointerUp);boardWrap.addEventListener('pointercancel',cancelPointer);boardWrap.addEventListener('lostpointercapture',cancelPointer);window.addEventListener('blur',cancelPointer,{once:true});
 const flip=btn('↕ Перевернуть',()=>{flipped=!flipped;renderBoard();renderPlayers()},'ghost',true);
 const arrow=btn('↗ Стрелки',()=>{arrowMode=!arrowMode;arrow.setAttribute('aria-pressed',String(arrowMode));arrow.classList.toggle('active',arrowMode)},'ghost',true);arrow.setAttribute('aria-pressed','false');
 const clear=btn('Очистить стрелки',()=>{arrows=[];marks.clear();draft=null;renderArrows()},'ghost',true);
 const nav=el('div',{class:'chess-review-nav'},btn('⏮',()=>setReview(0),'ghost',true),btn('‹',()=>setReview(Math.max(0,atPly()-1)),'ghost',true),btn('›',()=>setReview(Math.min(visibleHistory().length,atPly()+1)),'ghost',true),btn('⏭',()=>setReview(visibleHistory().length),'ghost',true));
 const head=el('div',{class:'row'},btn('‹ К клубу',()=>backLobby().catch(displayError),'ghost',true),el('strong',{},game.mode==='training'?LEVELS[game.level-1].name+' · бот '+LEVELS[game.level-1].elo:'Рейтинговая партия · '+modeLabel(game.time_control)));
 main.replaceChildren(head,el('div',{class:'chess-play'},el('section',{class:'chess-board-area'},topPlayer,boardWrap,bottomPlayer,el('div',{class:'chess-mobile-tools'},flip,arrow,clear),el('p',{class:'chess-help'},'ПКМ: проведи от клетки к клетке для стрелки, нажми на клетку для отметки. На телефоне включи «Стрелки».')),el('aside',{class:'chess-panel'},game.mode==='training'?el('section',{class:'chess-card chess-analysis-card'},el('div',{class:'chess-card-title'},el('span',{class:'chess-analysis-symbol'},'✧'),'Анализ хода'),assessment):null,el('section',{class:'chess-card'},boardStatus,actionArea),el('section',{class:'chess-card'},el('h3',{},'Ходы'),moveList,nav))))
}
const visibleHistory=()=>rawHistory().map((m,i)=>{
 if(game.mode!=='training'||m.color!==game.color){if(!m.analysis)return m;const {analysis,...safe}=m;return safe}
 const a=getOwnAnalysis(m,i);return a&&a!==m.analysis?{...m,analysis:a}:m
});
const atPly=()=>review===-1?rawHistory().length:review;
function setReview(ply){if(!game||pending)return;review=ply===game.history.length?-1:ply;selected=null;premove=null;clearFlash();updateGame()}
function gameResult(){return game.reason==='Партия отменена до начала'?'Партия отменена':game.winner==='draw'?'Ничья':game.winner===game.color?'Победа!':'Поражение'}
function renderPlayers(){
 if(!game||!chess||!topPlayer||!bottomPlayer)return;
 const info=lobby?.games.find(x=>x.id===game.id);clockNodes={};
 const make=(node,c)=>{
  const mine=c===game.color,id=c==='w'?game.white_id:game.black_id,isBot=game.mode==='training'&&!mine;
  const name=mine?state.profile?.nickname||'Ты':isBot?'Бот · '+LEVELS[game.level-1].elo:(c==='w'?info?.white_nick:info?.black_nick)||'Соперник';
  const p=mine?state.profile:profileCache[id]||{id,nickname:name};
  const real=p&&!isBot&&!p.restricted&&uuid.test(id||''),href=real?'saddit.html?profile='+encodeURIComponent(id):null;
  const active=game.status==='active'&&!isWaiting(game)&&(isTimed(game)?game.clock_turn===c:chess.turn()===c);
  node.classList.toggle('active',active);
  let visual,nick,status;
  if(real){
   visual=attachMentionPreview(el('a',{class:'chess-player-avatar',href,target:'_blank',rel:'noopener noreferrer','aria-label':'Открыть профиль '+p.nickname},avatar(p)),'profile',id,{allowUnverified:true});
   nick=profileLabel(p);const anchor=nick.firstElementChild;
   if(anchor){anchor.setAttribute('target','_blank');anchor.setAttribute('rel','noopener noreferrer');attachMentionPreview(anchor,'profile',id,{allowUnverified:true})}
   status=mine||profileCache[id]?presence(p,mine):'';
  }else{visual=el('span',{class:'chess-player-piece'},c==='w'?'♔':'♚');nick=el('b',{},name)}
  const data=el('div',{class:'chess-player-identity'},nick,el('div',{class:'chess-player-sub'},el('span',{class:'muted smalltext'},c==='w'?'Белые':'Чёрные'),status?el('span',{class:'chess-presence'+(status==='В сети'?' online':'')},status):null));
  let timer=null;if(isTimed(game)){timer=el('div',{class:'chess-clock','aria-label':c==='w'?'Время белых':'Время чёрных'});clockNodes[c]=timer}
  node.replaceChildren(el('div',{class:'chess-player-name'},visual,data),el('div',{class:'chess-player-side'},mine?el('small',{},'Вы'):null,timer));
 };
 make(topPlayer,flipped?'w':'b');make(bottomPlayer,flipped?'b':'w');updateClocks()
}
function coords(s){let x=files.indexOf(s[0]),y=8-Number(s[1]);return flipped?[7-x,7-y]:[x,y]}
function squareAt(e){const r=board.getBoundingClientRect();const x=Math.floor((e.clientX-r.left)/r.width*8),y=Math.floor((e.clientY-r.top)/r.height*8);if(x<0||x>7||y<0||y>7)return null;return files[flipped?7-x:x]+(flipped?y+1:8-y)}
function squareTransform(s){const [x,y]=coords(s);return 'translate('+x*100+'%, '+y*100+'%)'}
function setPiecePosition(node,s,animate=false){
 const previous=node.style.transform,next=squareTransform(s);if(previous===next)return;
 node.getAnimations?.().forEach(a=>a.cancel());node.style.transform=next;
 if(animate&&previous&&typeof node.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)node.animate([{transform:previous},{transform:next}],{duration:175,easing:'cubic-bezier(.22,.8,.36,1)'});
}
function removePiece(s){const node=pieceNodes.get(s);if(node){node.remove();pieceNodes.delete(s)}}
function movePiece(from,to,animate){
 const node=pieceNodes.get(from);if(!node)return;removePiece(to);pieceNodes.delete(from);pieceNodes.set(to,node);node.style.opacity='';setPiecePosition(node,to,animate)
}
function renderBoard(motions=[],animate=true){
 if(!game)return;const g=chess,check=g.in_check(),last=visibleHistory()[atPly()-1],legal=new Set(selected?(canPlay()?g.moves({square:selected,verbose:true}).map(m=>m.to):canQueuePremove()?premoveDestinations(g,selected,game.color):[]):[]),rows=[];
 // Keep the 64 cells and the piece layer mounted; only positions and highlights are updated.
 for(const m of motions){
  movePiece(m.from,m.to,animate);
  if(/^O-O(?:-O)?[+#]?$/.test(m.san||'')){const rank=m.from[1],short=m.to[0]==='g';movePiece((short?'h':'a')+rank,(short?'f':'d')+rank,animate)}
 }
 const occupied=new Set();
 for(let y=0;y<8;y++)for(let x=0;x<8;x++){const f=flipped?7-x:x,r=flipped?y+1:8-y,s=files[f]+r,p=g.get(s);
  const c='chess-square'+((x+y)%2?' dark':'')+(last&&(last.from===s||last.to===s)?' last':'')+(selected===s?' selected':'')+(premove&&(premove.from===s||premove.to===s)?' premove':'')+(legal.has(s)?' legal':'')+(p?' occupied':'')+(p?.type==='k'&&p.color===g.turn()&&check?' check':'');
  let cell=cellNodes.get(s);
  if(!cell){const node=el('button',{type:'button','data-square':s,onkeydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();tap(s)}},onclick:e=>{if(e.detail===0)tap(s)}});const rankLabel=el('span',{class:'chess-coordinate rank'}),fileLabel=el('span',{class:'chess-coordinate file'});node.append(rankLabel,fileLabel);cell={node,rankLabel,fileLabel};cellNodes.set(s,cell)}
  cell.node.className=c;cell.node.setAttribute('aria-label',s+(p?' '+(p.color==='w'?'белый ':'чёрный ')+pieceNames[p.type]:''));cell.rankLabel.textContent=r;cell.rankLabel.hidden=x!==0;cell.fileLabel.textContent=files[f];cell.fileLabel.hidden=y!==7;rows.push(cell.node);
  if(p){occupied.add(s);let node=pieceNodes.get(s);if(!node){node=el('span',{class:'chess-piece chess-positioned-piece'});pieceNodes.set(s,node);pieceLayer.append(node)}const glyph=pieces[p.type];if(node.textContent!==glyph)node.textContent=glyph;node.className='chess-piece chess-positioned-piece '+(p.color==='b'?'black':'');setPiecePosition(node,s,false)}
 }
 for(const s of [...pieceNodes.keys()])if(!occupied.has(s))removePiece(s);
 // Reorder only on an initial render or a flip, never on a selection/turn update.
 if(board.firstElementChild!==rows[0]||board.childElementCount!==64)board.replaceChildren(...rows);
 renderArrows();renderAnnotation()
}
function assessedMove(){const i=assessedIndex();if(i<0)return null;const m=visibleHistory()[i];if(m.analysis&&m.analysis.method!=='expected-v3'){const {analysis,...fresh}=m;return fresh}return m}
function clearFlash(){clearTimeout(flashTimer);flashMove=null;flashTimer=0}
function playFlash(m){if(game?.mode!=='training'||m?.color!==game.color||!['great','brilliant'].includes(m?.analysis?.label))return;clearFlash();flashMove=m;flashTimer=setTimeout(()=>{flashMove=null;if(game)renderAnnotation()},1150)}
function renderAnnotation(){
 if(!annotationLayer)return;annotationLayer.replaceChildren();
 if(game?.status==='finished'&&game.reason==='Мат'&&atPly()===game.history.length&&game.winner!=='draw'){
  const loser=game.winner==='w'?'b':'w';
  for(let r=1;r<=8;r++)for(const f of files){const sq=f+r,p=chess.get(sq);if(p?.type==='k'&&p.color===loser){
   const [x,y]=coords(sq),ring=el('div',{class:'chess-mate-ring','aria-hidden':'true'}),tag=el('div',{class:'chess-mate-tag'},'Мат!');
   ring.style.left=x*12.5+'%';ring.style.top=y*12.5+'%';tag.style.left=Math.max(15,Math.min(85,(x+.5)*12.5))+'%';tag.style.top=Math.max(5,Math.min(88,(y+.2)*12.5))+'%';annotationLayer.append(ring,tag);return
  }}
 }
 if(game?.mode!=='training')return;
 const m=flashMove||assessedMove(),a=m?.analysis;
 // Never attach our rating to the opponent's piece, an emptied square, or an opponent ply in review.
 if(!a||m.color!==game.color||!m.to||chess.get(m.to)?.color!==game.color)return;const [x,y]=coords(m.to),lab=labels[a.label]||labels.good;
 const mark=el('div',{class:'chess-square-rating','data-label':a.label,title:lab[1]},lab[0]);
 mark.style.left=((x+1)*12.5)+'%';mark.style.top=(y*12.5)+'%';annotationLayer.append(mark);
 if(flashMove){const flash=el('div',{class:'chess-special-flash','data-label':a.label},el('span',{class:'chess-flash-icon'},lab[0]),el('strong',{},lab[1]));
  flash.style.left=Math.max(21,Math.min(79,(x+.5)*12.5))+'%';flash.style.top=Math.max(3,Math.min(86,y*12.5-2))+'%';annotationLayer.append(flash);const highlight=el('div',{class:'chess-special-highlight','data-label':a.label});highlight.style.left=x*12.5+'%';highlight.style.top=y*12.5+'%';annotationLayer.append(highlight)
 }
}
function svgEl(tag,attrs){const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n}
function renderArrows(){if(!svg)return;svg.replaceChildren();for(const m of marks){const [x,y]=coords(m);svg.append(svgEl('rect',{x,y,width:1,height:1,fill:'#ee6c63',opacity:.43}))}
 for(const a of [...arrows,...(draft&&draft.from!==draft.to?[draft]:[])]){const [x,y]=coords(a.from),[xx,yy]=coords(a.to),dx=xx-x,dy=yy-y,d=Math.hypot(dx,dy);if(!d)continue;const ux=dx/d,uy=dy/d,ex=xx+.5,ey=yy+.5,sx=x+.5,sy=y+.5,bx=ex-.39*ux,by=ey-.39*uy;
  svg.append(svgEl('line',{x1:sx,y1:sy,x2:bx,y2:by,stroke:'#e9a23c','stroke-width':.18,'stroke-linecap':'round',opacity:.86}),svgEl('polygon',{points:[ex+ux*.09+','+(ey+uy*.09),bx-uy*.25+','+(by+ux*.25),bx+uy*.25+','+(by-ux*.25)].join(' '),fill:'#e9a23c',opacity:.92}))
 }}
function canPlay(){return game?.status==='active'&&!isWaiting(game)&&review===-1&&!pending&&chess.turn()===game.color}
function canQueuePremove(){return premovesEnabled&&game?.status==='active'&&!isWaiting(game)&&review===-1&&!!chess&&((pending&&!!provisional)||(!pending&&chess.turn()!==game.color))}
function clearPremove(){premove=null;selected=null;if(game&&chess){renderBoard();renderControls()}}
function queuePremove(move){if(!canQueuePremove())return;premove=move;selected=null;renderBoard();renderControls()}
function schedulePremove(){
 if(!premove||!game)return;
 if(game.status!=='active'){clearPremove();return}
 if(!canPlay())return;
 const id=game.id;setTimeout(()=>{
  if(game?.id!==id||!premove||!canPlay())return;
  const queued=premove;const m=legalPremove(chess,queued,game.color);premove=null;selected=null;
  if(!m){renderBoard();renderControls();toast('Предход отменён: ход стал невозможен');return}
  performMove(queued)
 },0)
}
function pointerDown(e){
 if(!game||mouse||!(e.button===0||e.button===2))return;const s=squareAt(e);if(!s)return;e.preventDefault();boardWrap.setPointerCapture(e.pointerId);const annotate=e.button===2||arrowMode;mouse={id:e.pointerId,from:s,annotate,x:e.clientX,y:e.clientY,moved:false};if(annotate){draft={from:s,to:s};return}
 const p=chess.get(s);if((canPlay()||canQueuePremove())&&p?.color===game.color){mouse.piece=p}
}
function pointerMove(e){if(!mouse||e.pointerId!==mouse.id)return;const s=squareAt(e);if(mouse.annotate){if(s){draft={from:mouse.from,to:s};renderArrows()}return}if(Math.hypot(e.clientX-mouse.x,e.clientY-mouse.y)>7)mouse.moved=true;if(mouse.piece&&mouse.moved){if(!ghost){ghost=el('span',{class:'chess-piece chess-drag-ghost '+(mouse.piece.color==='b'?'black':'')},pieces[mouse.piece.type]);document.body.append(ghost);const node=pieceNodes.get(mouse.from);if(node)node.style.opacity='0';const size=boardWrap.getBoundingClientRect().width/8;ghost.style.fontSize=Math.round(size*.85)+'px'}ghost.style.left=e.clientX+'px';ghost.style.top=e.clientY+'px'}}
function cancelPointer(){const node=mouse&&pieceNodes.get(mouse.from);if(node)node.style.opacity='';mouse=null;draft=null;ghost?.remove();ghost=null;if(svg)renderArrows()}
function pointerUp(e){if(!mouse||e.pointerId!==mouse.id)return;const m=mouse,s=squareAt(e);cancelPointer();if(!s)return;if(m.annotate){if(m.from===s){marks.has(s)?marks.delete(s):marks.add(s)}else{const idx=arrows.findIndex(a=>a.from===m.from&&a.to===s);if(idx>=0)arrows.splice(idx,1);else arrows.push({from:m.from,to:s})}renderArrows();return}if(m.moved&&m.piece&&m.from!==s){selected=m.from;tap(s,true)}else tap(s)}
function tap(s,dragged=false){
 const normal=canPlay(),pre=canQueuePremove();if(!normal&&!pre)return;const p=chess.get(s);
 if(pre){
  if(selected===s){selected=null;renderBoard();return}
  if(selected&&premoveDestinations(chess,selected,game.color).includes(s)){
   const from=selected,fig=chess.get(from);
   if(fig?.type==='p'&&s[1]===(game.color==='w'?'8':'1')){
    const {body,close}=dialog('Превращение пешки · предход');const row=el('div',{class:'chess-promotion'});
    for(const promotion of ['q','r','b','n'])row.append(btn(pieces[promotion],()=>{close();if(canPlay())performMove({from,to:s,promotion});else queuePremove({from,to:s,promotion})},'ghost'));body.append(row);return
   }
   queuePremove({from,to:s});return
  }
  selected=p?.color===game.color?s:null;renderBoard();return
 }if(selected===s){selected=null;renderBoard();return}
 if(selected){const valid=chess.moves({square:selected,verbose:true}).filter(m=>m.to===s);if(valid.length){const from=selected;if(valid.some(m=>m.promotion)){const {body,close}=dialog('Превращение пешки');const row=el('div',{class:'chess-promotion'});for(const m of valid){row.append(btn(pieces[m.promotion],()=>{close();performMove({from,to:s,promotion:m.promotion},dragged)},'ghost'))}body.append(row);return}performMove({from,to:s},dragged);return}}
 selected=p?.color===game.color?s:null;renderBoard()
}
async function performMove(move,dragged=false){if(!canPlay())return;premove=null;selected=null;arrows=[];marks.clear();clearFlash();await mutate('move',{move},dragged)}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function mutate(action,extra={},dragged=false){
 if(pending||!game)return;const id=game.id,gen=loadGeneration,revision=game.revision,oldLength=game.history.length,start=Date.now();pending=true;moveSentAt=action==='move'?serverNow():0;
 try{
  if(action==='move'){
   const local=replay(game.history);provisional=record(local,extra.move);review=-1;updateGame([provisional],!dragged)
  }else updateGame();
  const g=await api(action,{game:id,revision,...extra,...(action==='move'&&game.mode==='training'?{local_analysis:true}:{})});
  // The user's piece settles before the bot's move is animated.
  if(action==='move'&&g.history.length>oldLength+1)await delay(Math.max(0,190-(Date.now()-start)));
  if(game?.id!==id||gen!==loadGeneration)return;
  const localMove=provisional,confirmed=g.history[oldLength],confirmedLocal=localMove&&confirmed&&localMove.from===confirmed.from&&localMove.to===confirmed.to&&localMove.promotion===confirmed.promotion;
  game=g;review=-1;provisional=null;pending=false;if(g.status!=='active')premove=null;
  if(action==='move'&&g.mode==='training'&&confirmed?.analysis?.method==='expected-v3')playFlash(confirmed);
  const motions=action==='move'&&confirmedLocal?g.history.slice(oldLength+1):[];
  updateGame(motions);schedulePremove();
  if(game.status==='finished'){await refreshLobby(true);toast(gameResult()+(game.mode==='ranked'?' · '+signed(game.delta)+' ELO':''))}
 }catch(e){
  if(game?.id!==id||gen!==loadGeneration)return;
  displayError(e);provisional=null;premove=null;updateGame();
  try{const g=await api('get',{game:id});if(game?.id===id&&gen===loadGeneration){game=g;review=-1}}catch{}
  if(game?.id===id&&gen===loadGeneration){pending=false;updateGame()}
 }finally{if(game?.id===id&&gen===loadGeneration&&pending){provisional=null;pending=false;updateGame()}}
}
function renderHistory(){
 const h=visibleHistory(),nodes=[];for(let i=0;i<h.length;i+=2){nodes.push(el('small',{},(i/2+1)+'.'));for(let j=i;j<Math.min(i+2,h.length);j++){const m=h[j],b=el('button',{type:'button',class:atPly()===j+1?'current':'',onclick:()=>setReview(j+1)},m.san,game.mode==='training'&&m.color===game.color&&m.analysis?el('span',{class:'chess-annotation-badge','data-label':m.analysis.label,title:labels[m.analysis.label]?.[1]},labels[m.analysis.label]?.[0]):null);nodes.push(b)}if(i+1===h.length)nodes.push(el('span'))}
 moveList.replaceChildren(...nodes);if(atPly()===h.length)moveList.scrollTop=moveList.scrollHeight;
 assessment.replaceChildren();if(game.mode!=='training')return;
 const m=assessedMove();
 if(m&&!m.analysis){requestCurrentAnalysis();const key=analysisKey(m,assessedIndex());
  if(analysisFailed.has(key))assessment.append(el('p',{class:'chess-help'},'Не удалось оценить твой ход. ',btn('Повторить',()=>{analysisFailed.delete(key);renderHistory()},'ghost',true)));
  else assessment.append(el('div',{class:'chess-analysis-wait'},el('span',{class:'chess-analysis-spinner'}),'Оцениваем твой ход ',el('strong',{},m.san),'…'));
  return
 }
 if(m?.analysis){const a=m.analysis,lab=labels[a.label]||labels.good;assessment.append(el('div',{class:'chess-assessment','data-label':a.label},el('div',{class:'chess-assessment-heading'},el('span',{class:'chess-analysis-badge'},lab[0]),el('div',{},el('strong',{},lab[1]),el('div',{class:'chess-analysis-san'},'Твой ход · '+m.san)),el('span',{class:'chess-analysis-eval'},Math.abs(a.score)>=9999?(a.score>0?'+Мат':'−Мат'):signed(Math.round(a.score)/100))),el('div',{class:'chess-analysis-details'},el('span',{},'Лучший найденный ход'),el('b',{},a.best)),typeof a.expectedLoss==='number'?el('div',{class:'chess-analysis-details'},el('span',{},'Потеря шансов (оценка)'),el('b',{},Math.round(a.expectedLoss*100)+' п. п.')):null,el('div',{class:'chess-help'},['expected-v2','expected-v3'].includes(a.method)?'Оценка SandPex · глубина '+a.depth:'Предыдущий алгоритм оценки')))}
 else assessment.append(el('p',{class:'chess-help'},review!==-1&&atPly()>0?'Ход бота не оценивается. Выбери свой ход в истории.':'После твоего хода здесь появится оценка.'))
}
function renderControls(){
 boardStatus.textContent=game.status==='finished'?gameResult()+' · '+game.reason:isWaiting(game)?'Ожидаем подключения соперника…':pending?(provisional?(game.mode==='training'?'Бот думает…':'Ход отправляется…'):'Сохранение…'):review!==-1?'Просмотр позиции · '+review+'/'+game.history.length:chess.turn()===game.color?(chess.in_check()?'Твой ход · шах':'Твой ход'):(game.mode==='training'?'Ход бота':'Ход соперника');
 actionArea.replaceChildren();
 if(game.status==='finished'){
  premove=null;
  if(game.mode==='ranked'){
   actionArea.append(el('div',{class:'chess-result'},el('strong',{},signed(game.delta)+' ELO'),el('div',{class:'smalltext'},game.reason==='Партия отменена до начала'?'Без изменения рейтинга':game.winner==='draw'?'Ничья · рейтинг не изменился':'Бонусы за сильные ходы: +'+game.bonus)));
   const invite=rematchInvite(),incoming=invite?.recipient_id===userId;
   const active=lobby?.games.find(g=>g.mode==='ranked'&&g.status==='active');
   if(active){actionArea.append(btn('Открыть новую партию',()=>openGame(active.id).catch(displayError),'primary'))}
   else{
    const rematch=btn(incoming?'Принять реванш':invite?'Реванш отправлен':'Реванш',()=>postgameAction(incoming?'accept':'rematch',invite?.id),'primary');
    rematch.disabled=postgameBusy||!!invite&&!incoming;
    actionArea.append(rematch);
    if(invite){const decline=btn(incoming?'Отклонить':'Отменить реванш',()=>postgameAction(incoming?'decline':'cancel',invite.id),'ghost',true);decline.disabled=postgameBusy;actionArea.append(decline)}
    const find=btn('Найти новую игру',()=>beginSearch(game.id).catch(displayError),'secondary');find.disabled=postgameBusy;actionArea.append(find)
   }
  }else if(game.winner==='w')actionArea.append(el('div',{class:'chess-result'},'Победа над ботом!'));
  actionArea.append(btn('К клубу',()=>backLobby().catch(displayError),'ghost'));return
 }
 if(isWaiting(game)){
  actionArea.append(el('p',{class:'chess-help'},'Часы начнут идти, когда оба игрока откроют доску.'));
  const abort=btn('Отменить ожидание',()=>mutate('abort'),'ghost',true);abort.disabled=pending;actionArea.append(abort);return
 }
 if(premove){const cancel=btn('Отменить предход',clearPremove,'ghost',true);actionArea.append(el('div',{class:'chess-premove-status'},el('span',{},'Предход: '+premove.from+' → '+premove.to),cancel))}

 const resign=btn('Сдаться',()=>{const {body,close}=dialog('Сдаться?');body.append(el('p',{},'Партия завершится поражением.'),btn('Сдаться',()=>{close();mutate('resign')},'danger'),btn('Отмена',close,'ghost'))},'danger',true);resign.disabled=pending;actionArea.append(resign);
 if(game.mode==='training'){const b=btn('Завершить вничью',()=>{const {body,close}=dialog('Ничья');body.append(el('p',{},'Уровень не будет считаться пройденным.'),btn('Ничья',()=>{close();mutate('offer_draw')},'primary'),btn('Отмена',close,'ghost'))},'ghost',true);b.disabled=pending;actionArea.append(b)}
 if(game.mode==='ranked'){if(!game.draw_by){const b=btn('Предложить ничью',()=>mutate('offer_draw'),'ghost',true);b.disabled=pending;actionArea.append(b)}else if(game.draw_by===userId)actionArea.append(el('p',{class:'chess-help'},'Предложение ничьей отправлено'));else{const a=btn('Принять ничью',()=>mutate('accept_draw'),'primary',true),b=btn('Отклонить',()=>mutate('decline_draw'),'ghost',true);a.disabled=b.disabled=pending;actionArea.append(a,b)}}
}
function updateGame(motions=[],animate=true){if(!game)return;chess=replay(visibleHistory().slice(0,atPly()));renderBoard(motions,animate);renderPlayers();renderControls();renderHistory()}
async function poll(){
 if(polling||pending||loading||openingGame||authLoading||document.hidden||!state.profile)return;polling=true;
 try{
  if(game&&game.status==='active'&&game.mode==='ranked'){
   const interval=isTimed(game)?(!game.turn_started_at?900:clockRemaining(game,game.clock_turn,serverNow())<5000?500:game.clock_turn===game.color?1600:700):chess?.turn()===game.color?3500:1100;
   if(Date.now()-lastGamePoll<interval)return;lastGamePoll=Date.now();refreshPlayerProfiles();
   const id=game.id,gen=loadGeneration,oldLength=game.history.length;
   const g=await api('get',{game:id,known_revision:game.revision});
   if(!g.unchanged&&game?.id===id&&gen===loadGeneration&&!pending&&g.revision>game.revision){
    game=g;selected=null;if(g.status!=='active')premove=null;updateGame(review===-1?g.history.slice(oldLength):[]);schedulePremove();if(game.status==='finished')await refreshLobby(true)
   }else updateClocks()
  }else if(game?.mode==='ranked'&&game.status==='finished'&&Date.now()-lastLobbyPoll>=2800){lastLobbyPoll=Date.now();await pollPostgame()}else if(!game&&searchingMode&&Date.now()-lastSearchPoll>=2500){await searchTick()}else if(!game&&!searchBusy&&!searchingMode&&Date.now()-lastLobbyPoll>=(waitingOpponent?2800:4000)){
   lastLobbyPoll=Date.now();await refreshLobby();
   if(waitingOpponent){const active=lobby?.games.find(g=>g.mode==='ranked'&&g.status==='active'&&[g.white_id,g.black_id].includes(waitingOpponent));if(active){waitingOpponent=null;await openGame(active.id)}else if(!lobby?.invites.some(i=>i.sender_id===userId&&i.recipient_id===waitingOpponent))waitingOpponent=null}
  }
 }catch(e){console.warn('Chess refresh:',errorText(e))}finally{polling=false}
}
async function onAuth(){
 if(!state.ready)return;const id=state.profile?.id||null;if(id===userId&&(lobby||loading||game||authLoading))return;
 if(id!==userId){cancelAnalysisJobs();searchingMode=null;searchBusy=false;searchPrevious=null;profileCache={};leaderProfiles={};leaderProfileAt=0;clockNodes={};clockServer=0;userId=id;loadGeneration++;lobby=null;game=null;chess=null;lastLobbyKey='';provisional=null;premove=null;waitingOpponent=null;rematchWaiting=null;postgameBusy=false;clearFlash();pending=false;loading=false;loadChessSettings();loadAnalysisCache()}
 if(!id||!state.confirmed||!state.terms||state.profile?.restricted){showWelcome();return}
 authLoading=true;try{const requested=new URL(location.href).searchParams.get('game');if(requested&&uuid.test(requested)&&!game)await openGame(requested);else{await refreshLobby(true);if(validControl(lobby?.searching)){selectedTime=lobby.searching;searchingMode=lobby.searching;lobbyView();await searchTick()}}}catch(e){main.replaceChildren(el('section',{class:'chess-card'},el('h2',{},'Шахматы недоступны'),notice(errorText(e),'error'),btn('Повторить',()=>onAuth(),'primary'),link('На карту','index.html')))}finally{authLoading=false}
}
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&premove&&game)clearPremove()});
installHeader();subscribe(()=>onAuth());init().then(onAuth);setInterval(poll,500);setInterval(updateClocks,100);window.addEventListener('focus',poll);document.addEventListener('visibilitychange',poll);
