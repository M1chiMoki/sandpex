// Geometrical input validation: opponent pieces may vacate squares before our
// turn. The actual legal move is always checked on the resulting position.
export function premoveDestinations(g,from,color){
 const p=g.get(from);if(p?.color!==color)return [];
 const f='abcdefgh',x=f.indexOf(from[0]),y=Number(from[1])-1,arr=[];
 const add=(a,b)=>{if(a>=0&&a<8&&b>=0&&b<8&&g.get(f[a]+(b+1))?.color!==color)arr.push(f[a]+(b+1))};
 const ray=(dx,dy)=>{for(let a=x+dx,b=y+dy;a>=0&&a<8&&b>=0&&b<8;a+=dx,b+=dy){const square=f[a]+(b+1);if(g.get(square)?.color===color)break;arr.push(square)}};
 if(p.type==='p'){const d=color==='w'?1:-1;add(x,y+d);add(x-1,y+d);add(x+1,y+d);if(y===(color==='w'?1:6)&&g.get(f[x]+(y+d+1))?.color!==color)add(x,y+2*d)}
 else if(p.type==='n'){for(const [a,b] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]])add(x+a,y+b)}
 else if(p.type==='k'){for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)if(a||b)add(x+a,y+b);if(x===4&&y===(color==='w'?0:7)){add(2,y);add(6,y)}}
 else{if(p.type==='b'||p.type==='q')for(const [a,b] of [[1,1],[-1,1],[1,-1],[-1,-1]])ray(a,b);if(p.type==='r'||p.type==='q')for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]])ray(a,b)}
 return arr;
}
export function legalPremove(g,move,color){
 if(!move||g.turn()!==color)return null;
 return g.moves({square:move.from,verbose:true}).find(m=>m.to===move.to&&(m.promotion||'')===(move.promotion||''))||null;
}
