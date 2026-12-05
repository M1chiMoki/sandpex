import {rankPosition} from './vendor/garbo.js?v=69';
import {Chess} from './rules.js?v=69';
export {Chess};
// IDs 1–3 are the original unlock challenges; do not reorder them.
export const LEVELS=[
 {name:'Лёгкий',elo:'100',noise:850,random:.58,depth:2},
 {name:'Средний',elo:'300',noise:380,random:.24,depth:2},
 {name:'Сложный',elo:'750',noise:95,random:.04,depth:3},
 {name:'Любитель',elo:'500',noise:190,random:.12,depth:2},
 {name:'Опытный',elo:'1000',noise:48,random:.015,depth:4,budgetMs:180,maxNodes:100000},
 {name:'Мастер',elo:'2000',noise:0,random:0,depth:7,budgetMs:650,maxNodes:420000}
];
export const BOT_ORDER=[1,2,4,3,5,6];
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
export function chooseBot(g,level,random=Math.random){
 const cfg=LEVELS[level-1];if(!cfg)throw Error('Неизвестный уровень');
 let r=cfg.budgetMs?rankPosition(g.fen(),{maxDepth:cfg.depth,budgetMs:cfg.budgetMs,maxNodes:cfg.maxNodes}).moves.map(m=>({...fromUci(m.uci),score:m.score})):rank(g,cfg.depth);
 if(!r.length)r=rank(g,2);if(!r.length)return null;
 if(random()<cfg.random)return r[Math.floor(random()*r.length)];
 const pool=r.slice(0,Math.min(8,r.length));return pool.map(m=>({...m,weight:m.score+random()*cfg.noise})).sort((a,b)=>b.weight-a.weight)[0]
}
// Opening membership is keyed by the exact board and side to move, not by
// coordinates that might happen to recur in a completely different position.
const bookLines=["e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6", "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6", "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+", "e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 O-O d6 c3 O-O", "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6", "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4 Nxc6 bxc6", "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3", "e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7", "e4 e5 Bc4 Nf6 d3 Nc6 Nf3 Bc5", "e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4", "e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5", "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7", "e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7", "e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6", "e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bc4 e6", "e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3", "e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5", "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6", "e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6", "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6", "e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5", "e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6", "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6", "e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6", "e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 O-O", "e4 g6 d4 Bg7 Nc3 d6 Nf3 Nf6", "e4 Nf6 e5 Nd5 d4 d6 Nf3 dxe5 Nxe5", "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3", "d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O", "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5", "d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3", "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5", "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7", "d4 Nf6 c4 e6 Nf3 b6 g3 Ba6 Qa4 Bb7", "d4 Nf6 Nf3 g6 Bf4 Bg7 e3 O-O Be2 d6", "d4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3 Nc6", "d4 d5 Nc3 Nf6 Bg5 e6 e4 dxe4 Nxe4", "c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2", "c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3", "Nf3 d5 g3 Nf6 Bg2 g6 O-O Bg7 d3 O-O", "Nf3 Nf6 c4 g6 g3 Bg7 Bg2 O-O O-O d6"];
let openingBook;
function bookMove(g,move,ply){
 if(ply>=16)return false;
 if(!openingBook){
  openingBook=new Map();
  for(const line of bookLines){
   const b=new Chess();
   for(const san of line.split(' ')){
    const pos=positionKey(b),m=b.move(san);if(!m)throw Error('Invalid opening line: '+line+' / '+san);
    if(!openingBook.has(pos))openingBook.set(pos,new Set());
    openingBook.get(pos).add(m.from+m.to+(m.promotion||''));
   }
  }
 }
 return openingBook.get(positionKey(g))?.has(move.from+move.to+(move.promotion||''))===true;
}
// Expected score (win + half the draw probability), using a smooth centipawn
// model. This is intentionally not a replica of a proprietary rating model.
export const expectedScore=cp=>cp>=90000?1:cp<=-90000?0:1/(1+Math.exp(-cp/215));
const uci=m=>m.from+m.to+(m.promotion||'');
const cpDisplay=cp=>Math.max(-9999,Math.min(9999,Math.round(cp)));
const material=(g,color)=>g.board().flat().reduce((s,p)=>s+(p?(p.color===color?1:-1)*val[p.type]:0),0);
const fromUci=s=>({from:s.slice(0,2),to:s.slice(2,4),...(s.length>4?{promotion:s[4]}:{})});
export function analyze(g,move,ply,options={}){
 const beforeFen=g.fen(),color=g.turn(),beforeMaterial=material(g,color);
 const legal=g.moves({verbose:true}),played=legal.find(x=>same(x,move));
 if(!played)throw Error('Нелегальный ход');
 const theoretical=bookMove(g,played,ply);
 const key=uci(played), result=rankPosition(beforeFen,options);
 let ranked=result.moves.map(x=>({...fromUci(x.uci),score:x.score})), depth=result.depth;
 // A rare engine timeout must not prevent a legal move, or award a bonus.
 if(!ranked.length||!ranked.some(x=>same(x,played))){ranked=rank(g,2);depth=0}
 const entry=ranked.find(x=>same(x,played));
 if(!entry)throw Error('Нелегальный ход');
 const m=g.move(played);
 if(!m)throw Error('Нелегальный ход');
 let label,score=entry.score,best,loss,expectedLoss;
 try{
   const finished=outcome(g);
   if(finished)score=finished.winner==='draw'?0:finished.winner===color?100000:-100000;
   entry.score=score;
   ranked.sort((a,b)=>b.score-a.score);best=ranked[0];
   loss=Math.max(0,best.score-score);
   const pBest=expectedScore(best.score),pPlayed=expectedScore(score);
   expectedLoss=Math.max(0,pBest-pPlayed);
   const prevActual=result.previous.find(x=>x.uci===key),prevBest=result.previous[0];
   const prevLoss=prevActual&&prevBest?Math.max(0,expectedScore(prevBest.score)-expectedScore(prevActual.score)):null;
   const nearBest=expectedLoss<=.012&&loss<=35;
   const second=ranked[1],secondExpected=second?expectedScore(second.score):pBest;
   const prevSecond=result.previous[1];
   // A check, capture or mate on its own is never a special annotation.
   // Great = uniquely critical choice, supported by consecutive iterations.
   const critical=!!second&&depth>=3&&nearBest&&pBest>=.55&&pBest-secondExpected>=.145&&best.score-second.score>=135&&
     ((pBest>=.55&&secondExpected<.47)||(pBest>=.72&&secondExpected<.59))&&
     !!prevSecond&&expectedScore(prevBest.score)-expectedScore(prevSecond.score)>=.08&&
     prevBest.uci===key&&ply>=6;
   // Brilliant = a real non-pawn sacrifice with a sound continuation.
   // Check the opponent accepting the offer, and rule out ordinary trades.
   let brilliant=false;
   if(depth>=3&&nearBest&&pPlayed>=.46&&secondExpected<.94&&ply>=6&&val[m.piece]>=320&&m.piece!=='k'&&!m.promotion&&!finished){
     const captures=g.moves({verbose:true}).filter(x=>x.to===m.to&&x.captured===m.piece)
       .sort((a,b)=>val[a.piece]-val[b.piece]);
     if(captures.length&&val[m.piece]-(val[m.captured]||0)>=180){
       const accepted=g.move(captures[0]);
       try{
         if(accepted&&beforeMaterial-material(g,color)>=180){
           const reply=rankPosition(g.fen(),{maxDepth:4,budgetMs:95,maxNodes:45000});
           const strongest=reply.moves[0];
           if(reply.depth>=3&&strongest&&expectedScore(strongest.score)>=Math.max(.43,pBest-.07)){
             const response=g.move(fromUci(strongest.uci));
             if(response){try{brilliant=g.in_checkmate()||beforeMaterial-material(g,color)>=180}finally{g.undo()}}
           }
         }
       }finally{if(accepted)g.undo()}
     }
   }
   if(legal.length===1)label='forced';
   else if(depth<2)label=expectedLoss<=.05?'good':'inaccuracy';
   else if(finished?.winner===color)label='best';
   else if(brilliant)label='brilliant';
   else if(critical)label='great';
   else if(theoretical&&expectedLoss<=.055)label='book';
   else if(loss<=12||uci(best)===key)label='best';
   else if(expectedLoss<=.02)label='excellent';
   else if(expectedLoss<=.05)label='good';
   else if(expectedLoss<=.10)label='inaccuracy';
   else if(expectedLoss<=.20||depth<3||(depth<4&&prevLoss!==null&&prevLoss<.10))label='mistake';
   else if(pBest>=.85&&pPlayed>=.35&&pPlayed<=.65&&prevLoss!==null&&prevLoss>=.12)label='miss';
   else label='blunder';
   return {label,score:cpDisplay(score),loss:Math.min(9999,Math.round(loss)),best:uci(best),expectedLoss:Math.round(expectedLoss*1000)/1000,depth,method:'expected-v3',bonus:label==='brilliant'?10:label==='great'?5:0};
 }finally{g.undo()}
}
export function record(g,move,analysis){const m=g.move(move);if(!m)throw Error('Нелегальный ход');return {from:m.from,to:m.to,...(m.promotion?{promotion:m.promotion}:{}),san:m.san,color:m.color,...(analysis?{analysis}:{})}}
