import {Chess} from './rules.js?v=65';
export {Chess};
export const LEVELS=[{name:'Лёгкий',elo:'100',noise:850,random:.58},{name:'Средний',elo:'300',noise:380,random:.24},{name:'Сложный',elo:'750+',noise:95,random:.04}];
export const labels={book:['📖','Книжный ход'],forced:['↪','Вынужденный ход'],brilliant:['!!','Блестящий ход'],great:['!','Прекрасный ход'],best:['★','Лучший ход'],excellent:['✓','Отличный ход'],good:['✓','Хороший ход'],inaccuracy:['?!','Неточность'],mistake:['?','Ошибка'],blunder:['??','Зевок'],miss:['×','Упущенная возможность']};
const val={p:100,n:320,b:335,r:500,q:950,k:0};
const sign=c=>c==='w'?1:-1;
export const opposite=c=>c==='w'?'b':'w';
const same=(a,b)=>a.from===b.from&&a.to===b.to&&(a.promotion||'')===(b.promotion||'');
export const positionKey=g=>g.fen().split(' ').slice(0,4).join(' ');
export function replay(history=[],priorPositions=null){const g=new Chess();for(const m of history){if(priorPositions)priorPositions.add(positionKey(g));if(!g.move({from:m.from,to:m.to,promotion:m.promotion||'q'}))throw Error('Некорректная история партии')}return g}
export function outcome(g){if(g.in_checkmate())return {winner:opposite(g.turn()),reason:'Мат'};if(g.in_stalemate())return {winner:'draw',reason:'Пат'};if(g.insufficient_material())return {winner:'draw',reason:'Недостаточно материала'};if(g.in_threefold_repetition())return {winner:'draw',reason:'Троекратное повторение позиции'};if(Number(g.fen().split(' ')[4])>=100)return {winner:'draw',reason:'Правило 50 ходов'};return null}
function evaluate(g){let score=0;const b=g.board();let heavy=0;for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=b[r][f];if(p&&p.type!=='k'&&p.type!=='p')heavy+=val[p.type]}
 for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=b[r][f];if(!p)continue;const advance=p.color==='w'?6-r:r-1,center=7-Math.abs(3.5-f)-Math.abs(3.5-r);let bonus=0;if(p.type==='p')bonus=advance*8+center*3;if(p.type==='n')bonus=center*12;if(p.type==='b')bonus=center*7;if(p.type==='r')bonus=advance*1.5;if(p.type==='q')bonus=center*2;if(p.type==='k')bonus=heavy<1800?center*8:-center*7+((f===6||f===2)?22:0);score+=sign(p.color)*(val[p.type]+bonus)}
 return score;
}
function search(g,depth,alpha,beta,ply){if(depth===0)return g.fastHasMove()?sign(g.turn())*evaluate(g):g.in_check()?-100000+ply:0;
 const moves=g.fastMoves();if(!moves.length)return g.in_check()?-100000+ply:0;
 moves.sort((a,b)=>(val[b.captured]||0)-(val[a.captured]||0));
 let best=-Infinity;
 for(const m of moves){g.fastPlay(m);let v=-search(g,depth-1,-beta,-alpha,ply+1);g.fastUndo();if(v>best)best=v;if(v>alpha)alpha=v;if(alpha>=beta)break}return best;
}
export function rank(g,depth=2){const arr=[];for(const m of g.fastMoves()){const coord=g.fastCoordinates(m);g.fastPlay(m);const score=-search(g,depth-1,-Infinity,Infinity,1);g.fastUndo();arr.push({...coord,score})}return arr.sort((a,b)=>b.score-a.score)}
export function chooseBot(g,level,random=Math.random){const cfg=LEVELS[level-1];const r=rank(g,level===3?3:2);if(!r.length)return null;if(random()<cfg.random)return r[Math.floor(random()*r.length)];const pool=r.slice(0,Math.min(8,r.length));return pool.map(m=>({...m,weight:m.score+random()*cfg.noise})).sort((a,b)=>b.weight-a.weight)[0]}
const opening=new Set(['e2e4','d2d4','c2c4','g1f3','e7e5','c7c5','d7d5','e7e6','g8f6','b8c6','b1c3','d7d6','c1f4','f1c4','f1b5','f8c5','f8b4','g7g6','c7c6','c2c3','d2d3','f1e2','e1g1','e8g8']);
export function analyze(g,move,ply){let arr=rank(g,3),entry=arr.find(x=>same(x,move));if(!entry)throw Error('Нелегальный ход');const best=arr[0],loss=Math.max(0,best.score-entry.score),gap=arr.length>1?best.score-arr[1].score:0;let label;
 const m=g.move(move);if(!m)throw Error('Нелегальный ход');const mate=g.in_checkmate(),enemyCaptures=g.moves({verbose:true}).filter(x=>x.to===m.to&&x.captured);
 // Only a genuinely offered non-pawn piece, with compensation and a strong continuation,
 // may earn a sacrifice annotation. This is SandPex's own heuristic, not Chess.com scoring.
 const sacrifice=val[m.piece]>=320&&m.piece!=='k'&&enemyCaptures.some(x=>val[x.piece]<val[m.piece])&&(!m.captured||val[m.piece]-(val[m.captured]||0)>=180);
 const materialBefore=sign(m.color)*evaluate(g);
 let compensation=false;
 if(sacrifice&&loss<=25&&best.score>-120){
   const cap=enemyCaptures.sort((a,b)=>val[a.piece]-val[b.piece])[0];g.move(cap);
   const response=rank(g,2)[0];g.undo();compensation=!!response&&response.score>=Math.max(-80,materialBefore-80);
 }
 g.undo();
 if(arr.length===1)label='forced';else if(mate)label='great';else if(compensation)label='brilliant';else if(loss<=18&&gap>=150&&ply>=6)label='great';else if(ply<8&&loss<=85&&opening.has(move.from+move.to))label='book';else if(loss<=12)label='best';else if(loss<=45)label='excellent';else if(loss<=90)label='good';else if(best.score>=200&&entry.score<60&&loss>=150)label='miss';else if(loss<=170)label='inaccuracy';else if(loss<=330)label='mistake';else label='blunder';
 return {label,score:Math.max(-9999,Math.min(9999,entry.score)),loss:Math.min(loss,9999),best:best.from+best.to+(best.promotion||''),bonus:label==='brilliant'?10:label==='great'?5:0};
}
export function record(g,move,analysis){const m=g.move(move);if(!m)throw Error('Нелегальный ход');return {from:m.from,to:m.to,...(m.promotion?{promotion:m.promotion}:{}),san:m.san,color:m.color,...(analysis?{analysis}:{})}}
