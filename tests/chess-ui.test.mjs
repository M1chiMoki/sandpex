import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as engine from '../assets/chess/engine.js';
import * as premoves from '../assets/chess/premove.js';
import * as clocks from '../assets/chess/clock.js';
const source=fs.readFileSync(new URL('../assets/chess/chess-page.js',import.meta.url),'utf8').replace(/^import .*\n/gm,'');
class NodeMock{
 constructor(tag,attrs={},children=[]){this.tag=tag;this.attrs=attrs||{};this.children=[];this.style={};this.handlers={};this.namespaceURI='http://www.w3.org/2000/svg';this.classes=new Set((this.attrs.class||'').split(' '));this.classList={toggle:(c,on)=>on?this.classes.add(c):this.classes.delete(c)};this.append(...children)}
 set className(v){this.classes=new Set(v.split(' '))}get className(){return [...this.classes].join(' ')}
 setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]}
 append(...x){for(const c of x.flat(Infinity).filter(x=>x!=null&&x!==false)){if(c instanceof NodeMock)c.parent=this;this.children.push(c)}}
 replaceChildren(...x){this.children=[];this.append(...x)}get childElementCount(){return this.children.filter(c=>c instanceof NodeMock).length}get firstElementChild(){return this.children.find(c=>c instanceof NodeMock)}
 get textContent(){return this.children.map(c=>c instanceof NodeMock?c.textContent:String(c)).join('')}set textContent(v){this.children=[String(v)]}
 addEventListener(k,f){this.handlers[k]=f}getBoundingClientRect(){return {left:0,top:0,width:800,height:800}}setPointerCapture(){}remove(){if(this.parent){this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null}}
 animate(){return {cancel(){}}}getAnimations(){return []}
}
const el=(tag,attrs,...children)=>new NodeMock(tag,attrs,children);
const uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',fid='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',other='cccccccc-cccc-cccc-cccc-cccccccccccc',gid='11111111-1111-1111-1111-111111111111',gid2='22222222-2222-2222-2222-222222222222',inviteId='33333333-3333-3333-3333-333333333333';
const main=el('main'),body=el('body');let lastDialog,currentUrl='https://m1chimoki.github.io/sandpex/chess.html',calls=[],messages=[],current,games=[],invites=[],botMoves=[],queueMode=null,queueCounts={blitz:3,standard:2,long:1},matchOnSearch=false;
const mkGame=(mode='training',history=[],extra={})=>({id:gid,mode,level:1,white_id:uid,black_id:mode==='ranked'?fid:null,history,color:'w',revision:history.length,status:'active',draw_by:null,...extra});
function line(s){const c=new engine.Chess();return s.split(' ').filter(Boolean).map(san=>{const m=c.move(san);assert(m,san);return m})}
const clone=o=>JSON.parse(JSON.stringify(o));
const dummy={label:'best',score:40,best:'e2e4',loss:0,expectedLoss:0,depth:4,method:'expected-v3',bonus:0};
class WorkerMock{
 postMessage(job){setTimeout(()=>this.onmessage?.({data:{key:job.key,analysis:{...dummy}}}),20)}
 terminate(){this.onmessage=null}
}
const state={ready:true,confirmed:true,terms:true,profile:{id:uid,nickname:'Test'},user:{id:uid},db:{functions:{invoke:async(n,{body:b})=>{
 calls.push(b);let data;
 if(b.action==='player_stats')data={rating:330,games:4,wins:2,losses:1,draws:1,analyzed_moves:18,brilliant:2,accuracy:83.7};
 else if(b.action==='lobby')data={progress:{cleared:3,rating:300,wins:0,losses:0,draws:0},leaderboard:[{place:1,id:fid,nickname:'Friend',rating:330}],friends:[{id:fid,nickname:'Friend',cleared:3,rating:330},{id:other,nickname:'Other',cleared:3,rating:310}],invites,games,queue_counts:queueCounts,searching:queueMode};
 else if(b.action==='get')data=b.known_revision===current.revision?{unchanged:true,revision:current.revision,server_now:Date.now()}:{...current,server_now:Date.now()};
 else if(b.action==='move'){
  const c=engine.replay(current.history),history=[...current.history,engine.record(c,b.move)];if(current.mode==='training'){const san=botMoves.shift();if(san){const m=c.move(san);assert(m,san);history.push({...m,analysis:{...dummy,label:'great'}})}} // malicious/legacy bot annotation must never show
  await new Promise(r=>setTimeout(r,65));current={...current,history,revision:current.revision+1};data=current;
 }else if(b.action==='search'){
  if(matchOnSearch){queueMode=null;current=mkGame('ranked',[],{id:gid2,time_control:b.time_control,clock_w_ms:clocks.TIME_CONTROLS[b.time_control].base,clock_b_ms:clocks.TIME_CONTROLS[b.time_control].base,clock_turn:'w',turn_started_at:null,ready_mask:1});games=[current];data={game_id:gid2,queue_counts:queueCounts}}
  else{if(!queueMode)queueCounts={...queueCounts,[b.time_control]:queueCounts[b.time_control]+1};queueMode=b.time_control;data={searching:queueMode,queue_counts:queueCounts}}
 }else if(b.action==='cancel_search'){if(queueMode)queueCounts={...queueCounts,[queueMode]:queueCounts[queueMode]-1};queueMode=null;data={searching:null,queue_counts:queueCounts}}
 else if(b.action==='abort'){current={...current,status:'finished',winner:'draw',reason:'Партия отменена до начала',delta:0,bonus:0,revision:current.revision+1};data=current}
 else if(b.action==='rematch'){invites=[{id:inviteId,sender_id:uid,recipient_id:fid,nickname:'Friend',rematch_game_id:b.game,time_control:current.time_control}];data={ok:true}}
 else if(b.action==='invite'){invites=[{id:inviteId,sender_id:uid,recipient_id:b.target,nickname:'Friend'}];data={ok:true}}
 else if(b.action==='accept'){current=mkGame('ranked',[],{id:gid2});games=[current];invites=[];data={game_id:gid2}}
 else if(b.action==='cancel'||b.action==='decline'){invites=[];data={ok:true}}
 else throw Error('Unsupported '+b.action);
 return {data:clone(data)};
}}}};
const context={...engine,...premoves,...clocks,
 avatar:p=>el('div',{class:'avatar'},p.nickname?.slice(0,2)),
 profileLabel:p=>el('span',{class:'profile-label'},el('a',{href:'saddit.html?profile='+p.id},p.nickname),p.verified?el('span',{},'✓'):null,p.role==='admin'?el('span',{},'ADMIN'):null),
 getProfiles:async ids=>Object.fromEntries(ids.map(id=>[id,{id,nickname:'RandomOpponent',verified:true,role:'admin',show_online:false,appearance:{nick_color:'#123456'}}])),
 attachMentionPreview:(n,k,id,options)=>{n.preview={k,id,options};return n},dateText:v=>String(v),el,btn:(label,fn,style)=>el('button',{onclick:fn,class:style},label),dialog:()=>{const node=el('div');lastDialog=node;return {body:node,close(){}}},notice:t=>el('div',{},t),empty:t=>el('div',{},t),toast:t=>messages.push(t),working:async(b,f)=>f(),state,subscribe:()=>{},installHeader:()=>{},openAccount:()=>{},init:()=>Promise.resolve(state),document:{body,hidden:false,getElementById:()=>main,createElementNS:(ns,tag)=>new NodeMock(tag),addEventListener(){}},location:{get href(){return currentUrl},get search(){return new URL(currentUrl).search}},history:{replaceState(a,b,u){currentUrl=String(u)}},window:{addEventListener(){}},setTimeout,clearTimeout,matchMedia:()=>({matches:false}),URL,URLSearchParams,console,setInterval(){},Date,Worker:WorkerMock,localStorage:{data:new Map(),getItem(k){return this.data.get(k)||null},setItem(k,v){this.data.set(k,v)}}};
vm.createContext(context);
vm.runInContext(source+'\nthis.test={openGame,backLobby,performMove,tap,setReview,poll,beginSearch,cancelSearch,searchTick,updateClocks,canPlay,postgameAction,openChessSettings,clearPremove,renderAnnotation,get game(){return game},get chess(){return chess},get premove(){return premove},get annotationLayer(){return annotationLayer},get assessment(){return assessment},get actionArea(){return actionArea},get moveList(){return moveList},get board(){return board},get clockNodes(){return clockNodes},get searchingMode(){return searchingMode},resetPoll(){lastGamePoll=lastLobbyPoll=lastSearchPoll=0}};',context);
const t=context.test,wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const tree=(n,pred)=>n instanceof NodeMock?(pred(n)?n:n.children.map(c=>tree(c,pred)).find(Boolean)):null;
await wait(15);
assert.match(main.textContent,/Шах & Мат/);assert.match(main.textContent,/Игра с ботом/);assert(!main.textContent.includes('Испытания'));assert(main.children.at(-1).classes.has('chess-bot-section'),'bot training must be the final lobby section, including mobile');
for(const elo of [100,300,500,750,1000,2000])assert(main.textContent.includes('≈ '+elo+' ELO'));
const rankButton=tree(main,n=>n.tag==='button'&&n.attrs['aria-label']==='Шахматный профиль Friend');assert(rankButton);await rankButton.attrs.onclick();
assert.match(lastDialog.textContent,/50%/);assert.match(lastDialog.textContent,/84%/);assert.match(lastDialog.textContent,/Блестящие ходы/);
assert(tree(lastDialog,n=>n.tag==='a'&&n.attrs.href==='saddit.html?profile='+fid&&n.attrs.target==='_blank'));
assert.match(main.textContent,/Настройки/);assert.match(main.textContent,/Найти игру/);
assert.match(main.textContent,/1\+1/);assert.match(main.textContent,/30\+30/);assert.match(main.textContent,/Сейчас в очереди:/);
const mode=tree(main,n=>n.tag==='button'&&n.textContent.includes('1+1'));assert(mode);mode.attrs.onclick();
await t.beginSearch();assert.equal(t.searchingMode,'blitz');assert.match(main.textContent,/Сейчас в очереди: 4/);
assert(calls.some(c=>c.action==='search'&&c.time_control==='blitz'));await t.cancelSearch();assert.equal(t.searchingMode,null);assert.match(main.textContent,/Сейчас в очереди: 3/);
t.openChessSettings();assert.match(lastDialog.textContent,/Предходы/);
current=mkGame('training',line('e4 d5'));games=[current];botMoves=['Qxd5','Nc6'];
await t.openGame(gid);
const move=t.performMove({from:'e4',to:'d5'});await wait(30);
assert.match(t.assessment.textContent,/Твой ход · exd5/);
assert(t.annotationLayer.children.length,'own marker before bot capture');
await move;
assert.equal(t.chess.get('d5').color,'b');
assert.equal(t.annotationLayer.children.length,0,'no own rating above capturing opponent piece');
assert.match(t.assessment.textContent,/Твой ход · exd5/);
assert(!t.moveList.children.some(n=>n instanceof NodeMock&&n.textContent.includes('Qxd5!')));
// Premoves work while bot request is pending.
const move2=t.performMove({from:'g1',to:'f3'});await wait(5);
t.tap('b1');t.tap('c3');assert.equal(t.premove.from,'b1');
await move2;await wait(240);
assert(calls.some(c=>c.action==='move'&&c.move.from==='b1'&&c.move.to==='c3'),'queued move executed');
assert(calls.filter(c=>c.action==='move').every(c=>c.local_analysis===true),'training feedback is local');
t.setReview(4);assert.match(t.assessment.textContent,/Ход бота не оценивается/);assert.equal(t.annotationLayer.children.length,0);
// Mate effect independent of analysis, including bot win.
current=mkGame('training',line('f3 e5 g4 Qh4#'),{id:gid2,status:'finished',winner:'b',reason:'Мат'});games=[current];
await t.openGame(gid2);assert.match(t.annotationLayer.textContent,/Мат!/);
t.setReview(2);assert(!t.annotationLayer.textContent.includes('Мат!'));
// Ranked game has no analysis, supports premove with authoritative polling.
current=mkGame('ranked',line('e4'));games=[current];await t.openGame(gid);
t.tap('g1');t.tap('f3');assert.equal(t.premove.to,'f3');assert.equal(t.assessment.textContent,'');
current={...current,history:line('e4 e5'),revision:2};t.resetPoll();await t.poll();await wait(90);
assert(calls.some(c=>c.action==='move'&&c.move.from==='g1'&&c.move.to==='f3'&&!c.local_analysis));
current=mkGame('ranked',line('e4 e5'),{status:'finished',winner:'w',reason:'Сдался игрок',delta:30,bonus:0});games=[current];await t.openGame(gid);
assert.match(t.actionArea.textContent,/Реванш/);assert.match(t.actionArea.textContent,/Найти новую игру/);
await t.postgameAction('rematch');assert.match(t.actionArea.textContent,/Реванш отправлен/);
await t.postgameAction('cancel',inviteId);assert.match(t.actionArea.textContent,/Реванш/);
await t.beginSearch(gid);assert.equal(t.searchingMode,'blitz');
assert(calls.some(c=>c.action==='search'&&c.game===gid));matchOnSearch=true;await t.searchTick();
assert.equal(t.game.id,gid2);assert.equal(t.game.time_control,'blitz');assert(!t.canPlay());assert.match(t.actionArea.textContent,/Отменить ожидание/);assert.equal(t.clockNodes.w.textContent,'1:00');
await wait(5);
const opponentAnchor=tree(main,n=>n.tag==='a'&&n.attrs.href==='saddit.html?profile='+fid&&n.attrs.target==='_blank');assert(opponentAnchor);assert.equal(opponentAnchor.preview.options.allowUnverified,true);
assert.match(main.textContent,/RandomOpponent/);assert.match(main.textContent,/ADMIN/);assert.match(main.textContent,/Статус скрыт/);
current={...current,revision:current.revision+1,ready_mask:3,turn_started_at:new Date(Date.now()-2000).toISOString()};
t.resetPoll();await t.poll();assert(t.canPlay());assert.equal(t.clockNodes.b.textContent,'1:00');assert.match(t.clockNodes.w.textContent,/0:58/);
assert(!t.actionArea.textContent.includes('Отменить ожидание'));
console.log('PASS own-only analysis, premoves, mate marker, mode picker, real queue flow and counter, readiness, clocks, new-tab profile and hover, rematch');
