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
for(let level=1;level<=6;level++){g=new Chess();let hist=[];for(let i=0;i<(level===6?3:6)&&!outcome(g);i++){const m=chooseBot(g,level,()=>.5);assert(m);hist.push(record(g,m));assert.equal(replay(hist).fen(),g.fen())}}
console.log('PASS rules, legal moves, perft 8902, mate, castling, en passant, four promotions, stalemate, material, repetition, 50-move, bot moves, analysis and history');

// Regression checks for server-side analysis (same implementation as the client).
const server=await import('../supabase/functions/sandpex-chess/engine.js');
const {rankPosition}=await import('../supabase/functions/sandpex-chess/vendor/garbo.js');
function checkAnalysis(fen,move,allowed){
 const position=new server.Chess(fen),before=position.fen();
 const a=server.analyze(position,move,12);
 assert(allowed.includes(a.label),JSON.stringify({move,a,allowed}));
 assert.equal(position.fen(),before,'analysis must not alter the position');
 assert.equal(a.method,'expected-v3');assert(a.depth>=2);
 assert(a.expectedLoss>=0&&a.expectedLoss<=1);
 assert.equal(a.bonus,a.label==='brilliant'?10:a.label==='great'?5:0);
 return a;
}
const criticalFen='6k1/8/8/8/8/8/4q3/4R1K1 w - - 0 1';
checkAnalysis(criticalFen,{from:'e1',to:'e2'},['great']);
checkAnalysis(criticalFen,{from:'e1',to:'f1'},['blunder']);
// The celebrated queen sacrifice in Morphy's 1858 Opera Game.
const opera='4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16';
checkAnalysis(opera,{from:'b3',to:'b8'},['brilliant']);
const queenCheck=new Chess();for(const m of ['e4','e5','Qh5','Nc6'])assert(queenCheck.move(m));
checkAnalysis(queenCheck.fen(),{from:'h5',to:'e5'},['blunder']);
const ordinary=new Chess();for(const m of ['e4','d5'])assert(ordinary.move(m));
checkAnalysis(ordinary.fen(),{from:'e4',to:'d5'},['best','excellent','good','book','inaccuracy']);
const scholar=new Chess();for(const m of ['e4','e5','Qh5','Nc6','Bc4','Nf6'])assert(scholar.move(m));
checkAnalysis(scholar.fen(),{from:'h5',to:'f7'},['best']);
assert(server.expectedScore(1300)-server.expectedScore(700)<.05,'large material advantage is not lost winning chances');
for(const fen of ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1','7k/P7/8/8/8/8/8/7K w - - 0 1','rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3']){
 const p=new Chess(fen);
 const legal=p.moves({verbose:true}).map(m=>m.from+m.to+(m.promotion||'')).sort();
 const rated=rankPosition(fen,{maxDepth:2}).moves.map(m=>m.uci).sort();
 assert.deepEqual(rated,legal);
}
console.log('PASS expected-score regressions, true blunder, unique critical move, brilliant queen sacrifice, routine capture, checkmate, castling/promotion/en passant parity');

// Regression from the user's comparison position: Bb5 is the uniquely strong
// move; different positions must not get an opening annotation by coordinates.
const bb5=new server.Chess('r2qkb1r/p1p1pp1p/1pn2np1/4p3/3P2b1/2N2N2/PPP2PPP/R1BQKB1R w KQkq - 0 10');
assert.equal(server.analyze(bb5,{from:'f1',to:'b5'},18,{maxDepth:4,budgetMs:1200,maxNodes:300000}).label,'great');
const offBook=new server.Chess();for(const m of ['e4','h5','Nf3','a5'])assert(offBook.move(m));
assert.notEqual(server.analyze(offBook,{from:'b1',to:'c3'},4).label,'book');
const theory=new server.Chess();for(const m of ['e4','e5','Nf3','Nc6','Bb5','a6','Ba4','Nf6'])assert(theory.move(m));
assert.equal(server.analyze(theory,{from:'e1',to:'g1'},8).label,'book');
const {premoveDestinations,legalPremove}=await import('../assets/chess/premove.js');
const waiting=new Chess();waiting.move('e4');assert(premoveDestinations(waiting,'g1','w').includes('f3'));assert.equal(legalPremove(waiting,{from:'g1',to:'f3'},'w'),null);waiting.move('e5');assert(legalPremove(waiting,{from:'g1',to:'f3'},'w'));
const captured=new Chess();for(const move of ['e4','d5','exd5','Qxd5'])assert(captured.move(move));assert.equal(legalPremove(captured,{from:'d5',to:'d6'},'w'),null);
console.log('PASS screenshot regression, exact opening positions, premove validation');
const clocks=await import('../assets/chess/clock.js');
const {flagWinnerForPosition}=await import('../supabase/functions/sandpex-chess/timeout.js');
assert.deepEqual(Object.values(clocks.TIME_CONTROLS).map(x=>[x.base,x.increment]),[[60000,60000],[600000,0],[1800000,1800000]]);
const serverClocks=await import('../supabase/functions/sandpex-chess/clock.js');assert.deepEqual(clocks.TIME_CONTROLS,serverClocks.TIME_CONTROLS);
const anchor=Date.now();const timed={mode:'ranked',time_control:'blitz',status:'active',clock_w_ms:60000,clock_b_ms:60000,clock_turn:'w',turn_started_at:new Date(anchor).toISOString()};
assert.equal(clocks.clockRemaining(timed,'w',anchor+3500),56500);
assert.equal(clocks.clockRemaining(timed,'b',anchor+3500),60000);
assert.equal(clocks.clockRemaining(timed,'w',anchor+61000),0);
assert.equal(clocks.clockRemaining({...timed,status:'finished'},'w',anchor+61000),60000);
assert.equal(clocks.formatClock(60000),'1:00');assert.equal(clocks.formatClock(9500),'0:09.5');assert.equal(clocks.formatClock(1800000),'30:00');
assert.equal(flagWinnerForPosition(new Chess('7k/8/8/8/8/8/R7/K7 w - - 0 1'),'w'),'draw');
assert.equal(flagWinnerForPosition(new Chess('7k/8/8/8/8/8/R7/K7 b - - 0 1'),'b'),'w');
console.log('PASS clock display, controls and timeout material');

assert.deepEqual(LEVELS.map(x=>Number(x.elo)).sort((a,b)=>a-b),[100,300,500,750,1000,2000]);
for(let level=1;level<=6;level++){const board=new server.Chess(),fen=board.fen(),m=server.chooseBot(board,level,()=>.5);assert(m);assert.equal(board.fen(),fen);assert(board.move(m));}
console.log('PASS all six bot strengths in client and server');
