import assert from 'node:assert/strict';
import {Chess,rank,analyze,chooseBot,record,replay,outcome,LEVELS} from '../assets/chess/engine.js';
function perft(g,d){if(!d)return 1;let n=0;for(const m of g.fastMoves()){g.fastPlay(m);n+=perft(g,d-1);g.fastUndo()}return n}
let g=new Chess();assert.equal(perft(g,1),20);assert.equal(perft(g,2),400);assert.equal(perft(g,3),8902);
const starting=g.fen();const a=analyze(g,{from:'e2',to:'e4'},0);assert.equal(a.label,'book');assert.equal(g.fen(),starting);assert.equal(g.move({from:'e2',to:'e5'}),null);
const h=[];for(const m of ['f3','e5','g4','Qh4#']){const mv=g.move(m);assert(mv);h.push({from:mv.from,to:mv.to,promotion:mv.promotion})}assert.deepEqual(outcome(g),{winner:'b',reason:'Мат'});assert.equal(replay(h).fen(),g.fen());
g=new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');assert(g.move('O-O'));assert.equal(g.get('g1').type,'k');assert.equal(g.get('f1').type,'r');
g=new Chess('r3k2r/8/8/8/8/5r2/8/R3K2R w KQkq - 0 1');assert(!g.moves().includes('O-O'));
g=new Chess();for(const m of ['e4','a6','e5','d5','exd6'])assert(g.move(m));assert.equal(g.get('d5'),null);assert.equal(g.get('d6').type,'p');
g=new Chess('7k/P7/8/8/8/8/8/7K w - - 0 1');for(const p of ['q','r','b','n']){assert(g.move({from:'a7',to:'a8',promotion:p}));assert.equal(g.get('a8').type,p);g.undo()}
g=new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');assert.equal(outcome(g).reason,'Пат');
g=new Chess('7k/8/8/8/8/8/8/K7 w - - 0 1');assert.equal(outcome(g).reason,'Недостаточно материала');
g=new Chess();for(const m of ['Nf3','Nf6','Ng1','Ng8','Nf3','Nf6','Ng1','Ng8'])assert(g.move(m));assert.equal(outcome(g).reason,'Троекратное повторение позиции');
g=new Chess('7k/8/8/8/8/8/R7/K7 w - - 100 51');assert.equal(outcome(g).reason,'Правило 50 ходов');
for(let level=1;level<=3;level++){g=new Chess();let hist=[];for(let i=0;i<10&&!outcome(g);i++){const m=chooseBot(g,level,()=>.5);assert(m);hist.push(record(g,m));assert.equal(replay(hist).fen(),g.fen())}}
console.log('PASS rules, legal moves, perft 8902, mate, castling, en passant, four promotions, stalemate, material, repetition, 50-move, bot moves, analysis and history');
