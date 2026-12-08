import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../file1.html',import.meta.url),'utf8');
const source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
let now=0,seq=0;const tasks=new Map(),trace=[];
const schedule=(fn,delay,repeat=0)=>{const id=++seq;tasks.set(id,{fn,at:now+delay,repeat});return id};
function advance(ms){const end=now+ms;let guard=0;while(true){const next=[...tasks.entries()].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!next)break;if(++guard>50000)throw Error('timer runaway');const [id,t]=next;now=t.at;if(t.repeat)t.at+=t.repeat;else tasks.delete(id);t.fn()}now=end}
class Elem{
 constructor(tag,id=''){this.tag=tag;this.id=id;this.style={setProperty(k,v){this[k]=v}};this.children=[];this.handlers={};this.attrs={};this.classes=new Set();this.classList={add:(...c)=>c.forEach(v=>this.classes.add(v)),remove:(...c)=>c.forEach(v=>this.classes.delete(v)),contains:c=>this.classes.has(c)};this.textContent='';this.value='';this.offsetWidth=120;this.offsetHeight=35}
 set className(v){this.classes=new Set(String(v).split(/\s+/).filter(Boolean))}get className(){return [...this.classes].join(' ')}
 set innerHTML(v){for(const c of this.children)c.parent=null;this.children=[]}
 appendChild(n){this.children.push(n);n.parent=this;trace.push(n.className);return n}append(...ns){ns.forEach(n=>this.appendChild(n))}
 remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null}}
 querySelectorAll(s){const c=s.split(',').map(x=>x.slice(1));return this.children.filter(n=>c.some(x=>n.classes.has(x)))}
 getContext(){return {clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}}}
 addEventListener(k,f){(this.handlers[k]??=[]).push(f)}click(){for(const f of this.handlers.click||[])f({target:this})}
 setAttribute(k,v){this.attrs[k]=String(v)}focus(){}select(){}
 getBoundingClientRect(){return {left:0,top:0,width:900,height:600}}
}
const ids=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Elem('div',m[1])]));
const stage=ids.get('game-stage'),body=new Elem('body');
const doc={body,getElementById(id){return ids.get(id)||ids.get('screen-overlay').children.find(e=>e.id===id)||null},createElement:t=>new Elem(t)};
const storage=new Map(),winHandlers={};
const ctx={document:doc,console,window:{addEventListener(k,f){winHandlers[k]=f}},addEventListener(){},innerWidth:1000,innerHeight:800,
 performance:{now:()=>now},Date:class extends Date{static now(){return now}},
 setTimeout:(fn,ms)=>schedule(fn,ms),clearTimeout:id=>tasks.delete(id),setInterval:(fn,ms)=>schedule(fn,ms,ms),clearInterval:id=>tasks.delete(id),
 requestAnimationFrame:fn=>schedule(()=>fn(now),16),cancelAnimationFrame:id=>tasks.delete(id),
 localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
 fetch:async()=>({ok:true,json:async()=>[{name:'Legend',layer:2},{name:'Player',layer:1}]})};
vm.createContext(ctx);
vm.runInContext(source+`
this.test={get state(){return {playerScore,botScore,attackHits,damage:damageCount(),hp:bossHealth.attrs['aria-valuenow'],gameActive,inPause,consoleOpen,roundPending,isFinalSequence,godModeActive,isBotFrozen,cracks:canvasCracks.length,bossName}},goal:()=>handleGoal(true),catchAttack(){if(!attackButton)spawnAttackButton();attackButton.x=playerX;attackButton.y=535;attackButton.speedX=attackButton.speedY=0;ballX=100;ballY=300;},reset:triggerFullReset};
`,ctx);
const t=ctx.test,code=v=>{ids.get('settings-btn').click();assert(t.state.consoleOpen);ids.get('cheat-input').value=v;ids.get('submit-arrow-btn').click()};
assert(t.state.gameActive&&t.state.roundPending,'console accessible immediately during countdown');
code(' 250ЧЕУЫЕ ');assert.equal(t.state.playerScore,250);assert.equal(t.state.hp,'10');assert(!t.state.inPause);assert(stage.classes.has('boss-mode'));assert.equal(ids.get('boss-hud').hidden,false);
code('wrong');assert(t.state.consoleOpen);assert.match(ids.get('code-feedback').textContent,/Неизвестный/);ids.get('cheat-input').value='godtest';ids.get('submit-arrow-btn').click();assert(t.state.godModeActive);
code('freezebot');assert(t.state.isBotFrozen);code('unfreezebot');assert(!t.state.isBotFrozen);
const boss=t.state.bossName;
for(let i=1;i<=5;i++){t.goal();assert.equal(t.state.playerScore,250+i);assert.equal(t.state.hp,String(10-i));assert(t.state.cracks>0);advance(i===1?1010:1000);assert.equal(t.state.bossName,boss)}
assert.equal(t.state.playerScore,255);assert.equal(t.state.hp,'5');
for(let i=1;i<=5;i++){t.catchAttack();advance(40);assert.equal(t.state.attackHits,i);assert.equal(t.state.hp,String(5-i))}
assert(t.state.isFinalSequence);assert(stage.classes.has('boss-final'));assert.equal(t.state.gameActive,false);
assert(stage.classList.contains('boss-final'));assert(ids.get('bot').classes.has('bot-heavy-shake-1'));
advance(4300);assert(trace.includes('final-projectile'),'white shot appears');assert(trace.includes('boss-fragment'),'boss shatters');
advance(3500);assert.equal(t.state.playerScore,256);assert.equal(ids.get('overlay-title').textContent,'Победа!');assert(JSON.parse(storage.get('user_permissions')).includes('pingpongwin'));assert.equal(doc.getElementById('next-challenge'),null);assert(!ids.get('screen-overlay').children.some(e=>e.href==='gd.html'));
t.reset();assert.equal(t.state.playerScore,0);assert(!t.state.isFinalSequence);assert(!stage.classes.has('boss-final'));assert.equal(ids.get('bot').style.display,'flex');
for(const n of [25,50,100,200,249,250,255]){code(n+'xtest');assert.equal(t.state.playerScore,n);assert(!t.state.consoleOpen)}
console.log('PASS ping-pong: codes during countdown, wrong-code feedback, Cyrillic layout, all boss phases, five caught attacks, final projectile, shattering, victory and restart');
