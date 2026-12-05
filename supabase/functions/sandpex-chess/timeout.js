import {replay,opposite} from './engine.js';
export function flagWinner(history,clockTurn){
 return flagWinnerForPosition(replay(history),clockTurn);
}
export function flagWinnerForPosition(position,clockTurn){
 const winner=opposite(clockTurn),mine=[],theirs=[];
 const board=position.board();
 for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=board[r][f];if(p&&p.type!=='k')(p.color===winner?mine:theirs).push({type:p.type,shade:(r+f)%2})}
 // A bare king cannot give mate. Against a bare king, one minor piece
 // (or bishops all on the same square color) also cannot give mate.
 if(!mine.length)return 'draw';
 if(mine.some(p=>['p','r','q'].includes(p.type)))return winner;
 if(position.insufficient_material())return 'draw';
 if(!theirs.length&&(mine.length===1||mine.every(p=>p.type==='b'&&p.shade===mine[0].shade)))return 'draw';
 return winner;
}
