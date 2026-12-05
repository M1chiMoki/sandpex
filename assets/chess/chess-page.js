import {el,btn,dialog,notice,empty,toast,working,state,init,subscribe,installHeader,openAccount} from '../common.js?v=64';
import {Chess,replay,labels,LEVELS} from './engine.js?v=64';
const main=document.getElementById('chess-main'),params=new URLSearchParams(location.search);
const files='abcdefgh',pieces={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const pieceNames={k:'король',q:'ферзь',r:'ладья',b:'слон',n:'конь',p:'пешка'};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let lobby=null,game=null,chess=null,review=-1,selected=null,flipped=false,arrows=[],marks=new Set(),draft=null,arrowMode=false,boardWrap,board,svg,boardStatus,moveList,assessment,actionArea,topPlayer,bottomPlayer,mouse=null,ghost=null,pending=false,loading=false,userId=null,lastLobbyKey='',polling=false,loadGeneration=0,lastLobbyPoll=0;
function errorText(e){return String(e?.message||e||'Не удалось выполнить действие')}
async function api(action,extra={}){
 if(!state.db||!state.user)throw Error('Войдите в аккаунт SandPex');
 const {data,error}=await state.db.functions.invoke('sandpex-chess',{body:{action,...extra}});
 if(error){let message;try{message=(await error.context?.json())?.error}catch{}throw Error(message||error.message||'Нет связи с шахматным сервером')}
 if(data?.error)throw Error(data.error);return data;
}
const signed=n=>n>0?'+'+n:String(n??0);
const onAccount=()=>openAccount();
function displayError(e){toast(errorText(e),'error')}
function link(label,href){return el('a',{class:'btn ghost',href},label)}
function showWelcome(){main.replaceChildren(el('section',{class:'chess-hero'},el('div',{},el('div',{class:'chess-kicker'},'SandPex · Chess Club'),el('h1',{},'Три испытания'),el('p',{},'Открой шахматный клуб, победив трёх соперников. Затем сыграй с друзьями в рейтинговых партиях.')),el('div',{class:'chess-emblem','aria-hidden':'true'},'♞')),el('section',{class:'chess-card'},el('h2',{},'Войди, чтобы играть'),el('p',{},'Победы и рейтинг сохраняются в твоём профиле.'),btn('Войти',onAccount,'primary'),link('На карту','index.html')))}
function describeGame(g){if(g.mode==='training')return LEVELS[g.level-1].name+' · бот '+LEVELS[g.level-1].elo;return (g.white_id===userId?g.black_nick:g.white_nick)||'Друг'}
function lobbyView(){
 if(!lobby||game)return;const p=lobby.progress,training=lobby.games.find(g=>g.status==='active'&&g.mode==='training'),ratingGame=lobby.games.find(g=>g.status==='active'&&g.mode==='ranked');
 const hero=el('section',{class:'chess-hero'},el('div',{},el('div',{class:'chess-kicker'},'SandPex · Шахматный клуб'),el('h1',{},p.cleared===3?'Добро пожаловать в клуб':'Три шахматных испытания'),el('p',{},p.cleared===3?'Приглашай друзей, улучшай рейтинг и играй в своём темпе.':'Победи ботов по очереди, чтобы открыть рейтинговые партии с друзьями.')),p.cleared===3?el('div',{class:'chess-rating'},'♜ ',p.rating,el('small',{},'ELO')):el('div',{class:'chess-emblem','aria-hidden':'true'},'♞'));
 const levels=el('section',{class:'chess-lobby-grid'});
 LEVELS.forEach((v,i)=>{const level=i+1,done=p.cleared>=level,locked=level>p.cleared+1,b=btn(training?.level===level?'Продолжить':done?'Сыграть снова':locked?'Закрыто':'Начать партию',()=>working(b,async()=>{if(training?.level===level)return openGame(training.id);const r=await api('start',{level});await openGame(r.game_id)}),done?'secondary':'primary');b.disabled=locked||!!training&&training.level!==level;levels.append(el('div',{class:'chess-card chess-level'},el('div',{class:'chess-level-mark'},['♟','♞','♜'][i]),el('span',{class:'tag '+(done?'green':'')},done?'✓ Пройдено':locked?'Закрыто':'Испытание '+level),el('h2',{},v.name),el('small',{},'Примерная сила: '+v.elo+' ELO'),b))});
 const children=[hero,el('h2',{},'Испытания · '+p.cleared+'/3'),levels];
 if(p.cleared===3){
  const friends=el('div',{class:'chess-list'}),invites=el('div',{class:'chess-list'}),history=el('div',{class:'chess-list'});
  for(const f of lobby.friends){const b=btn('Пригласить',()=>working(b,async()=>{await api('invite',{target:f.id});toast('Приглашение отправлено');await refreshLobby(true)}),'primary',true);b.disabled=f.cleared<3||!!ratingGame||lobby.invites.some(i=>i.sender_id===f.id||i.recipient_id===f.id);friends.append(el('div',{class:'chess-person'},el('div',{},el('b',{},f.nickname),el('small',{},f.cleared===3?f.rating+' ELO':'Не прошёл три уровня ('+f.cleared+'/3)')),b))}
  if(!lobby.friends.length)friends.append(empty('Добавь друзей в SandPex, чтобы пригласить их.'));
  for(const i of lobby.invites){const incoming=i.recipient_id===userId;const accept=btn('Принять',()=>working(accept,async()=>{const r=await api('accept',{target:i.id});await openGame(r.game_id)}),'primary',true);accept.disabled=!!ratingGame;const decline=btn(incoming?'Отклонить':'Отменить',()=>working(decline,async()=>{await api(incoming?'decline':'cancel',{target:i.id});await refreshLobby(true)}),'ghost',true);invites.append(el('div',{class:'chess-person'},el('div',{},el('b',{},i.nickname),el('small',{},incoming?'Входящее приглашение':'Ожидает ответа')),el('div',{class:'row'},incoming?accept:null,decline)))}
  if(!lobby.invites.length)invites.append(empty('Нет приглашений'));
  if(ratingGame){const b=btn('Открыть партию',()=>openGame(ratingGame.id).catch(displayError),'primary');children.push(el('section',{class:'chess-card'},el('h2',{},'Активная партия'),el('p',{},'Соперник: '+describeGame(ratingGame)),b))}
  for(const g of lobby.games.filter(g=>g.mode==='ranked'&&g.status==='finished')){const color=g.white_id===userId?'w':'b',delta=color==='w'?g.delta_w:g.delta_b;history.append(el('div',{class:'chess-game-row'},el('div',{},el('b',{},describeGame(g)),el('small',{},(g.winner==='draw'?'Ничья':g.winner===color?'Победа':'Поражение')+' · '+signed(delta)+' ELO')),btn('Партия',()=>openGame(g.id).catch(displayError),'ghost',true)))}
  children.push(el('div',{class:'chess-lobby-columns'},el('section',{class:'chess-card'},el('h2',{},'Друзья'),friends),el('section',{class:'chess-card'},el('h2',{},'Приглашения'),invites)),el('div',{class:'chess-lobby-columns'},el('section',{class:'chess-card'},el('h2',{},'Мой рейтинг'),el('p',{},p.wins+' побед · '+p.losses+' поражений · '+p.draws+' ничьих'),el('p',{class:'chess-help'},'До 1000: +30 / −30. 1000–1999: +20 / −40. От 2000: +10 / −50. Бонусы: прекрасный +5, бриллиантовый +10. Ничья: 0 за результат. Бонусы начисляются после завершения партии.')),el('section',{class:'chess-card'},el('h2',{},'История партий'),history.childElementCount?history:empty('Рейтинговых партий ещё нет'))))
 }else children.push(el('section',{class:'chess-card'},el('h2',{},'Рейтинговые партии пока закрыты'),el('p',{},'Стартовый рейтинг 300 ELO. Победи на всех трёх уровнях, чтобы играть с друзьями.')));
 if(!p.cleared||p.cleared<3)children.push(el('p',{class:'chess-help'},'Оценка силы ботов ориентировочная. Во время тренировок доступны разбор собственных ходов и просмотр истории.'));
 main.replaceChildren(...children)
}
async function refreshLobby(force=false){
 if(!state.profile||loading)return;loading=true;const id=state.profile.id,gen=loadGeneration;
 try{const data=await api('lobby');if(gen!==loadGeneration||id!==state.profile?.id)return;lobby=data;const key=JSON.stringify(data);if(force||key!==lastLobbyKey){lastLobbyKey=key;lobbyView()}}
 finally{loading=false}
}
function setUrl(id){const u=new URL(location.href);u.searchParams.delete('training');id?u.searchParams.set('game',id):u.searchParams.delete('game');history.replaceState(null,'',u)}
async function openGame(id){if(!uuid.test(id))return;const gen=loadGeneration;const g=await api('get',{game:id});if(gen!==loadGeneration)return;await refreshLobby();if(gen!==loadGeneration)return;game=g;review=-1;selected=null;arrows=[];marks.clear();draft=null;flipped=game.color==='b';setUrl(id);buildGame();updateGame()}
async function backLobby(){game=null;chess=null;setUrl(null);lastLobbyKey='';await refreshLobby(true)}
function playerNode(){const n=el('div',{class:'chess-player'});return n}
function buildGame(){
 topPlayer=playerNode();bottomPlayer=playerNode();boardStatus=el('div',{class:'chess-state',role:'status'});moveList=el('div',{class:'chess-move-list'});assessment=el('div');actionArea=el('div',{class:'chess-actions'});
 board=el('div',{class:'chess-board',role:'group','aria-label':'Шахматная доска'});svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','chess-arrows');svg.setAttribute('viewBox','0 0 8 8');svg.setAttribute('aria-hidden','true');
 boardWrap=el('div',{class:'chess-board-wrap'},board,svg);boardWrap.addEventListener('contextmenu',e=>e.preventDefault());boardWrap.addEventListener('pointerdown',pointerDown);boardWrap.addEventListener('pointermove',pointerMove);boardWrap.addEventListener('pointerup',pointerUp);boardWrap.addEventListener('pointercancel',cancelPointer);boardWrap.addEventListener('lostpointercapture',cancelPointer);window.addEventListener('blur',cancelPointer,{once:true});
 const flip=btn('↕ Перевернуть',()=>{flipped=!flipped;renderBoard();renderPlayers()},'ghost',true);
 const arrow=btn('↗ Стрелки',()=>{arrowMode=!arrowMode;arrow.setAttribute('aria-pressed',String(arrowMode));arrow.classList.toggle('active',arrowMode)},'ghost',true);arrow.setAttribute('aria-pressed','false');
 const clear=btn('Очистить стрелки',()=>{arrows=[];marks.clear();draft=null;renderArrows()},'ghost',true);
 const nav=el('div',{class:'chess-review-nav'},btn('⏮',()=>setReview(0),'ghost',true),btn('‹',()=>setReview(Math.max(0,atPly()-1)),'ghost',true),btn('›',()=>setReview(Math.min(game.history.length,atPly()+1)),'ghost',true),btn('⏭',()=>setReview(game.history.length),'ghost',true));
 const head=el('div',{class:'row'},btn('‹ К клубу',()=>backLobby().catch(displayError),'ghost',true),el('strong',{},game.mode==='training'?LEVELS[game.level-1].name+' · бот '+LEVELS[game.level-1].elo:'Рейтинговая партия'));
 main.replaceChildren(head,el('div',{class:'chess-play'},el('section',{class:'chess-board-area'},topPlayer,boardWrap,bottomPlayer,el('div',{class:'chess-mobile-tools'},flip,arrow,clear),el('p',{class:'chess-help'},'ПКМ: проведи от клетки к клетке для стрелки, нажми на клетку для отметки. На телефоне включи «Стрелки».')),el('aside',{class:'chess-panel'},el('section',{class:'chess-card'},boardStatus,actionArea),el('section',{class:'chess-card'},el('h3',{},'Ходы'),moveList,nav,assessment))))
}
const atPly=()=>review===-1?game.history.length:review;
function setReview(ply){if(!game)return;review=ply===game.history.length?-1:ply;selected=null;updateGame()}
function gameResult(){return game.winner==='draw'?'Ничья':game.winner===game.color?'Победа!':'Поражение'}
function renderPlayers(){
 const info=lobby?.games.find(x=>x.id===game.id);const make=(node,c)=>{
  const mine=c===game.color,nick=mine?state.profile?.nickname||'Ты':game.mode==='training'?'Бот · '+LEVELS[game.level-1].elo:(c==='w'?info?.white_nick:info?.black_nick)||'Соперник';
  node.classList.toggle('active',game.status==='active'&&chess.turn()===c);
  node.replaceChildren(el('div',{class:'chess-player-name'},el('span',{class:'chess-player-piece'},c==='w'?'♔':'♚'),el('div',{},el('b',{},nick),el('div',{class:'muted smalltext'},c==='w'?'Белые':'Чёрные'))),mine?el('small',{},'Вы'):null)
 };make(topPlayer,flipped?'w':'b');make(bottomPlayer,flipped?'b':'w')
}
function coords(s){let x=files.indexOf(s[0]),y=8-Number(s[1]);return flipped?[7-x,7-y]:[x,y]}
function squareAt(e){const r=boardWrap.getBoundingClientRect();const x=Math.floor((e.clientX-r.left)/r.width*8),y=Math.floor((e.clientY-r.top)/r.height*8);if(x<0||x>7||y<0||y>7)return null;return files[flipped?7-x:x]+(flipped?y+1:8-y)}
function renderBoard(){
 if(!game)return;const g=chess,check=g.in_check(),last=game.history[atPly()-1],legal=selected&&canPlay()?g.moves({square:selected,verbose:true}).map(m=>m.to):[],rows=[];
 for(let y=0;y<8;y++)for(let x=0;x<8;x++){const f=flipped?7-x:x,r=flipped?y+1:8-y,s=files[f]+r,p=g.get(s);
  const c='chess-square'+((x+y)%2?' dark':'')+(last&&(last.from===s||last.to===s)?' last':'')+(selected===s?' selected':'')+(legal.includes(s)?' legal':'')+(p?' occupied':'')+(p?.type==='k'&&p.color===g.turn()&&check?' check':'');
  const b=el('button',{type:'button',class:c,'data-square':s,'aria-label':s+(p?' '+(p.color==='w'?'белый ':'чёрный ')+pieceNames[p.type]:''),onkeydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();tap(s)}},onclick:e=>{if(e.detail===0)tap(s)}},p?el('span',{class:'chess-piece '+(p.color==='b'?'black':'')},pieces[p.type]):null,x===0?el('span',{class:'chess-coordinate rank'},r):null,y===7?el('span',{class:'chess-coordinate file'},files[f]):null);rows.push(b)
 }board.replaceChildren(...rows);renderArrows()
}
function svgEl(tag,attrs){const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n}
function renderArrows(){if(!svg)return;svg.replaceChildren();for(const m of marks){const [x,y]=coords(m);svg.append(svgEl('rect',{x,y,width:1,height:1,fill:'#ee6c63',opacity:.43}))}
 for(const a of [...arrows,...(draft&&draft.from!==draft.to?[draft]:[])]){const [x,y]=coords(a.from),[xx,yy]=coords(a.to),dx=xx-x,dy=yy-y,d=Math.hypot(dx,dy);if(!d)continue;const ux=dx/d,uy=dy/d,ex=xx+.5,ey=yy+.5,sx=x+.5,sy=y+.5,bx=ex-.39*ux,by=ey-.39*uy;
  svg.append(svgEl('line',{x1:sx,y1:sy,x2:bx,y2:by,stroke:'#e9a23c','stroke-width':.18,'stroke-linecap':'round',opacity:.86}),svgEl('polygon',{points:[ex+ux*.09+','+(ey+uy*.09),bx-uy*.25+','+(by+ux*.25),bx+uy*.25+','+(by-ux*.25)].join(' '),fill:'#e9a23c',opacity:.92}))
 }}
function canPlay(){return game?.status==='active'&&review===-1&&!pending&&chess.turn()===game.color}
function pointerDown(e){
 if(!game||mouse||!(e.button===0||e.button===2))return;const s=squareAt(e);if(!s)return;e.preventDefault();boardWrap.setPointerCapture(e.pointerId);const annotate=e.button===2||arrowMode;mouse={id:e.pointerId,from:s,annotate,x:e.clientX,y:e.clientY,moved:false};if(annotate){draft={from:s,to:s};return}
 const p=chess.get(s);if(canPlay()&&p?.color===game.color){mouse.piece=p}
}
function pointerMove(e){if(!mouse||e.pointerId!==mouse.id)return;const s=squareAt(e);if(mouse.annotate){if(s){draft={from:mouse.from,to:s};renderArrows()}return}if(Math.hypot(e.clientX-mouse.x,e.clientY-mouse.y)>7)mouse.moved=true;if(mouse.piece&&mouse.moved){if(!ghost){ghost=el('span',{class:'chess-piece chess-drag-ghost '+(mouse.piece.color==='b'?'black':'')},pieces[mouse.piece.type]);document.body.append(ghost)}ghost.style.left=e.clientX+'px';ghost.style.top=e.clientY+'px'}}
function cancelPointer(){mouse=null;draft=null;ghost?.remove();ghost=null;if(svg)renderArrows()}
function pointerUp(e){if(!mouse||e.pointerId!==mouse.id)return;const m=mouse,s=squareAt(e);cancelPointer();if(!s)return;if(m.annotate){if(m.from===s){marks.has(s)?marks.delete(s):marks.add(s)}else{const idx=arrows.findIndex(a=>a.from===m.from&&a.to===s);if(idx>=0)arrows.splice(idx,1);else arrows.push({from:m.from,to:s})}renderArrows();return}if(m.moved&&m.piece&&m.from!==s){selected=m.from;tap(s)}else tap(s)}
function tap(s){if(!canPlay())return;const p=chess.get(s);if(selected===s){selected=null;renderBoard();return}
 if(selected){const valid=chess.moves({square:selected,verbose:true}).filter(m=>m.to===s);if(valid.length){const from=selected;if(valid.some(m=>m.promotion)){const {body,close}=dialog('Превращение пешки');const row=el('div',{class:'chess-promotion'});for(const m of valid){row.append(btn(pieces[m.promotion],()=>{close();performMove({from,to:s,promotion:m.promotion})},'ghost'))}body.append(row);return}performMove({from,to:s});return}}
 selected=p?.color===game.color?s:null;renderBoard()
}
async function performMove(move){if(!canPlay())return;selected=null;arrows=[];marks.clear();await mutate('move',{move})}
async function mutate(action,extra={}){if(pending||!game)return;pending=true;const id=game.id,gen=loadGeneration;updateGame();try{const g=await api(action,{game:id,revision:game.revision,...extra});if(game?.id!==id||gen!==loadGeneration)return;game=g;review=-1;updateGame();if(game.status==='finished'){await refreshLobby(true);toast(gameResult()+(game.mode==='ranked'?' · '+signed(game.delta)+' ELO':''))}}catch(e){displayError(e);try{const g=await api('get',{game:id});if(game?.id===id&&gen===loadGeneration){game=g;review=-1}}catch{}}finally{pending=false;if(game?.id===id&&gen===loadGeneration)updateGame()}}
function renderHistory(){
 const nodes=[];for(let i=0;i<game.history.length;i+=2){nodes.push(el('small',{},(i/2+1)+'.'));for(let j=i;j<Math.min(i+2,game.history.length);j++){const m=game.history[j],b=el('button',{type:'button',class:atPly()===j+1?'current':'',onclick:()=>setReview(j+1)},m.san,game.mode==='training'&&m.analysis?el('span',{class:'chess-annotation-badge',title:labels[m.analysis.label]?.[1]},labels[m.analysis.label]?.[0]):null);nodes.push(b)}if(i+1===game.history.length)nodes.push(el('span'))}
 moveList.replaceChildren(...nodes);if(atPly()===game.history.length)moveList.scrollTop=moveList.scrollHeight;
 assessment.replaceChildren();if(game.mode==='training'){const last=game.history[atPly()-1];const m=review===-1?(last?.color===game.color?last:game.history[atPly()-2]):last;if(m?.analysis){const a=m.analysis,lab=labels[a.label]||labels.good;assessment.append(el('div',{class:'chess-assessment','data-label':a.label},el('strong',{},lab[0]+' '+lab[1]),el('div',{class:'smalltext'},m.san+' · '+(Math.abs(a.score)>=9999?'Матовая оценка':signed(Math.round(a.score)/100))),el('div',{class:'chess-help'},'Лучший найденный ход: '+a.best+' · Оценка SandPex (приближённая)')))}else assessment.append(el('p',{class:'chess-help'},'После твоего хода появится оценка.'))}
}
function renderControls(){
 boardStatus.textContent=game.status==='finished'?gameResult()+' · '+game.reason:pending?'Обработка хода…':review!==-1?'Просмотр позиции · '+review+'/'+game.history.length:chess.turn()===game.color?(chess.in_check()?'Твой ход · шах':'Твой ход'):(game.mode==='training'?'Ход бота':'Ход соперника');
 actionArea.replaceChildren();if(game.status==='finished'){if(game.mode==='ranked')actionArea.append(el('div',{class:'chess-result'},el('strong',{},signed(game.delta)+' ELO'),el('div',{class:'smalltext'},'Бонусы за сильные ходы: +'+game.bonus)));else if(game.winner==='w')actionArea.append(el('div',{class:'chess-result'},'Уровень пройден!'));actionArea.append(btn('К клубу',()=>backLobby().catch(displayError),'primary'));return}
 const resign=btn('Сдаться',()=>{const {body,close}=dialog('Сдаться?');body.append(el('p',{},'Партия завершится поражением.'),btn('Сдаться',()=>{close();mutate('resign')},'danger'),btn('Отмена',close,'ghost'))},'danger',true);resign.disabled=pending;actionArea.append(resign);
 if(game.mode==='ranked'){if(!game.draw_by){const b=btn('Предложить ничью',()=>mutate('offer_draw'),'ghost',true);b.disabled=pending;actionArea.append(b)}else if(game.draw_by===userId)actionArea.append(el('p',{class:'chess-help'},'Предложение ничьей отправлено'));else{const a=btn('Принять ничью',()=>mutate('accept_draw'),'primary',true),b=btn('Отклонить',()=>mutate('decline_draw'),'ghost',true);a.disabled=b.disabled=pending;actionArea.append(a,b)}}
}
function updateGame(){if(!game)return;chess=replay(game.history.slice(0,atPly()));renderBoard();renderPlayers();renderControls();renderHistory()}
async function poll(){if(polling||pending||loading||document.hidden||!state.profile)return;polling=true;try{if(game&&game.status==='active'&&game.mode==='ranked'){const id=game.id,gen=loadGeneration;const g=await api('get',{game:id});if(game?.id===id&&gen===loadGeneration&&!pending&&g.revision!==game.revision){game=g;selected=null;updateGame();if(game.status==='finished')await refreshLobby(true)}}else if(!game&&Date.now()-lastLobbyPoll>=6500){lastLobbyPoll=Date.now();await refreshLobby()}}catch(e){console.warn('Chess refresh:',errorText(e))}finally{polling=false}}
async function onAuth(){
 if(!state.ready)return;const id=state.profile?.id||null;if(id===userId&&(lobby||loading))return;
 if(id!==userId){userId=id;loadGeneration++;lobby=null;game=null;chess=null;lastLobbyKey='';pending=false;loading=false}
 if(!id||!state.confirmed||!state.terms||state.profile?.restricted){showWelcome();return}
 try{await refreshLobby(true);const requested=new URL(location.href).searchParams.get('game');if(requested&&uuid.test(requested)&&!game)await openGame(requested)}catch(e){main.replaceChildren(el('section',{class:'chess-card'},el('h2',{},'Шахматы недоступны'),notice(errorText(e),'error'),btn('Повторить',()=>onAuth(),'primary'),link('На карту','index.html')))}
}
installHeader();subscribe(()=>onAuth());init().then(onAuth);setInterval(poll,2600);window.addEventListener('focus',poll);document.addEventListener('visibilitychange',poll);
